import { createHash } from 'node:crypto';
import { ulid } from 'ulid';
import * as Y from 'yjs';

import { requirePreviousWrite, sqlBatch, WriteConflict } from '@/db/client-db';
import { accessGuard } from '@/repositories/scoped-access-repository';
import { encodePageDocument } from '@/services/pages/page-document-codec';
import { applyDocumentUpdate, collaborationEnabled, initializeCollaboration, projectCollaborativeDocument, TableChanged } from '@/services/pages/page-collaboration-document';
import type { DocumentDelta, DocumentOperation, DocumentReply } from '@/services/realtime/contracts/realtime-contract-v1';

/** collaboration_state guarda o update Yjs completo em base64. */
type StoredDocument = { exists: boolean; revision: number; content: string; collaboration_state: string | null };
type Loaded = { doc: Y.Doc; revision: number; permission: SqlStatement };
const maxStateBytes = 4 * 1024 * 1024;
const maxAttempts = 5;
const emptyDocument = '{"v":1,"b":[]}';
const pendingWrites = new Map<string, Promise<unknown>>();

function serializeLocally<T>(pageId: string, write: () => Promise<DocumentReply<T>>): Promise<DocumentReply<T>> {
  const previous = pendingWrites.get(pageId) ?? Promise.resolve();
  const queued = previous.catch(() => {}).then(write);
  pendingWrites.set(pageId, queued);
  return queued.finally(() => { if (pendingWrites.get(pageId) === queued) pendingWrites.delete(pageId); });
}

async function readDocument(pageId: string): Promise<StoredDocument | null> {
  const [rows] = await sqlBatch<{ revision: number | null; content: string | null; collaboration_state: string | null; block: string | null }>([[
    `SELECT b.id AS block, b.revision, b.content, b.collaboration_state FROM pages p
     LEFT JOIN page_blocks b ON b.page_id = p.id WHERE p.id = ? AND p.deleted_at IS NULL`, pageId,
  ]], 'query');
  const row = rows?.[0];
  if (!row) return null;
  return row.block
    ? { exists: true, revision: Number(row.revision), content: row.content ?? emptyDocument, collaboration_state: row.collaboration_state }
    : { exists: false, revision: 0, content: emptyDocument, collaboration_state: null };
}

function snapshot(doc: Y.Doc) {
  const content = JSON.stringify(encodePageDocument(projectCollaborativeDocument(doc)));
  const state = Y.encodeStateAsUpdate(doc);
  if (state.byteLength > maxStateBytes) throw new Error('Collaborative state exceeds size limit');
  return { content, state: Buffer.from(state).toString('base64') };
}

/** Grava o novo estado apenas sobre a revisão lida; a autorização é refeita no commit. */
function saveStatement(pageId: string, { content, state }: ReturnType<typeof snapshot>, expected: number, revision: number, permission: SqlStatement): SqlBatchStatement {
  return [`UPDATE page_blocks SET content = ?, collaboration_state = ?, revision = ?, updated_at = CURRENT_TIMESTAMP
    WHERE page_id = ? AND revision = ? AND collaboration_state IS NOT NULL AND ${permission.text}`,
  content, state, revision, pageId, expected, ...permission.values];
}

/**
 * Converte o documento legado para Yjs na primeira abertura colaborativa. A
 * escrita só vale se ninguém gravou o documento depois da leitura.
 */
async function initialize(pageId: string, stored: StoredDocument, doc: Y.Doc): Promise<number> {
  initializeCollaboration(doc, JSON.parse(stored.content));
  const { content, state } = snapshot(doc);
  const revision = stored.revision + 1;
  await sqlBatch([stored.exists
    ? [`UPDATE page_blocks SET content = ?, collaboration_state = ?, revision = ?, updated_at = CURRENT_TIMESTAMP
        WHERE page_id = ? AND revision = ? AND collaboration_state IS NULL`, content, state, revision, pageId, stored.revision]
    : [`INSERT INTO page_blocks (id, page_id, content, revision, collaboration_state)
        SELECT ?, id, ?, ?, ? FROM pages WHERE id = ? AND deleted_at IS NULL
        ON CONFLICT (page_id) DO NOTHING`, ulid(), content, revision, state, pageId],
  requirePreviousWrite], 'execute', { transaction: true });
  return revision;
}

async function load(pageId: string, actorId: string, kind: 'read' | 'write'): Promise<Loaded | 'denied'> {
  const permission = accessGuard('page', pageId, actorId, kind, kind === 'read' ? 'view' : 'update');
  const [authorization] = await sqlBatch<{ allowed: number }>([[`SELECT ${permission.text} AS allowed`, ...permission.values]], 'query');
  if (!authorization?.[0]?.allowed) return 'denied';
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const stored = await readDocument(pageId);
    if (!stored) return 'denied';
    const doc = new Y.Doc();
    try {
      if (stored.collaboration_state) {
        Y.applyUpdate(doc, Buffer.from(stored.collaboration_state, 'base64'));
        return { doc, revision: stored.revision, permission };
      }
      return { doc, revision: await initialize(pageId, stored, doc), permission };
    } catch (error) {
      doc.destroy();
      if (!(error instanceof WriteConflict)) throw error;
    }
  }
  throw new WriteConflict();
}

async function withDocument<T>(pageId: string, actorId: string, kind: 'read' | 'write', run: (loaded: Loaded) => Promise<DocumentReply<T>>): Promise<DocumentReply<T>> {
  if (!collaborationEnabled(pageId)) return { ok: false, reason: 'paused' };
  for (let attempt = 0; attempt < maxAttempts; attempt += 1) {
    const loaded = await load(pageId, actorId, kind);
    if (loaded === 'denied') return { ok: false, reason: 'denied' };
    try {
      return await run(loaded);
    } catch (error) {
      // Outra escrita chegou antes: relê o estado e reaplica a operação.
      if (!(error instanceof WriteConflict)) throw error;
    } finally {
      loaded.doc.destroy();
    }
  }
  return { ok: false, reason: 'conflict' };
}

export const pageCollaborationStore = {
  sync(pageId: string, actorId: string, vector: Uint8Array): Promise<DocumentReply<DocumentDelta>> {
    return withDocument(pageId, actorId, 'read', async ({ doc, revision }) => ({ ok: true, data: {
      pageId, revision, update: Buffer.from(Y.encodeStateAsUpdate(doc, vector)).toString('base64'),
    } }));
  },

  update(actorId: string, input: DocumentOperation): Promise<DocumentReply<{ revision: number; delta?: DocumentDelta }>> {
    const { pageId, operationId, fragment, structure, tableVersion } = input;
    const fingerprint = createHash('sha256').update(JSON.stringify([input.update, fragment, structure?.expectedRevision, tableVersion])).digest('hex');
    return serializeLocally(pageId, () => withDocument(pageId, actorId, 'write', async ({ doc, revision, permission }) => {
      const [receipts] = await sqlBatch<{ actor_id: string; fingerprint: string; revision: number }>([[
        'SELECT actor_id, fingerprint, revision FROM page_document_operations WHERE page_id = ? AND operation_id = ?', pageId, operationId,
      ]], 'query');
      const receipt = receipts?.[0];
      if (receipt) return receipt.actor_id === actorId && receipt.fingerprint === fingerprint
        ? { ok: true, data: { revision: Number(receipt.revision) } }
        : { ok: false, reason: 'invalid' };
      if (structure && structure.expectedRevision !== revision) return { ok: false, reason: 'conflict' };

      const changes: Uint8Array[] = [];
      doc.on('update', (update: Uint8Array) => changes.push(update));
      let next: ReturnType<typeof snapshot> | undefined;
      try {
        doc.transact(() => applyDocumentUpdate(doc, Buffer.from(input.update, 'base64'), fragment, Boolean(structure), tableVersion));
        if (changes.length) next = snapshot(doc);
      } catch (error) {
        return { ok: false, reason: error instanceof TableChanged ? 'conflict' : 'invalid' };
      }
      const committedRevision = revision + (next ? 1 : 0);
      await sqlBatch([
        ...(next ? [saveStatement(pageId, next, revision, committedRevision, permission), requirePreviousWrite] : []),
        [`INSERT INTO page_document_operations (page_id, operation_id, actor_id, fingerprint, revision)
          VALUES (?, ?, ?, ?, ?) ON CONFLICT (page_id, operation_id) DO NOTHING`, pageId, operationId, actorId, fingerprint, committedRevision],
        requirePreviousWrite,
      ], 'execute', { transaction: true });
      return { ok: true, data: { revision: committedRevision, ...(changes.length && { delta: {
        pageId, revision: committedRevision, update: Buffer.from(Y.mergeUpdates(changes)).toString('base64'),
      } }) } };
    }));
  },
};
