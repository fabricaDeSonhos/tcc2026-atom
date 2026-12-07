import { isoTimestamp, requirePreviousWrite, sqlBatch, WriteConflict } from '@/db/client-db';
import { accessGuard } from '@/repositories/scoped-access-repository';
import { decodePageDocument, type DocumentNode } from '@/services/pages/page-document-codec';
import { mentionIds, parseMentionId, resolveMentionText } from '@/services/mentions/template';
import { ulid } from 'ulid';

type Person = { id: string; name: string };
type Audience = Person & { linked: number; deliveryWorkspaceId: string | null };
type ConversationRow = { id: string; kind: 'direct' | 'page'; workspace_id: string | null; page_id: string | null; direct_user_a_id: string | null; direct_user_b_id: string | null };
type Target = ConversationRow & { threadId: string; blockId: string | null };
export type ChatMessage = {
  id: string; threadId: string; blockId: string | null; authorId: string; authorName: string;
  body: string; position: number; createdAt: string;
};
export type Conversation = {
  id: string; kind: 'direct' | 'page'; pageId: string | null; title: string;
  threadId: string; lastActivityAt: string; unread: boolean;
};
export class ChatError extends Error {
  constructor(readonly status: 400 | 403 | 404 | 409, message: string) { super(message); }
}
const notFound = () => new ChatError(404, 'Conversa ou mensagem indisponível');
const forbidden = () => new ChatError(403, 'Acesso à conversa indisponível');

async function rows<T>(text: string, ...values: unknown[]): Promise<T[]> {
  const [result] = await sqlBatch<T>([[text, ...values] as SqlBatchStatement], 'query');
  return result ?? [];
}

function workspaceRead(workspaceExpression: string, userExpression: string): string {
  return accessGuard('workspace', '', '', 'read', 'view').text.replace(
    'VALUES (?, ?, ?, ?)',
    "SELECT " + workspaceExpression + ", " + userExpression + ", 'read', 'view'",
  );
}
function pageRead(pageExpression: string, userExpression: string): string {
  return accessGuard('page', '', '', 'read', 'view').text.replace(
    'VALUES (?, ?, ?, ?)',
    "SELECT " + pageExpression + ", " + userExpression + ", 'read', 'view'",
  );
}
function activeMember(workspace: string, user: string): string {
  return `EXISTS (SELECT 1 FROM workspace_members active_member
    WHERE active_member.workspace_id = ${workspace} AND active_member.user_id = ${user}
      AND active_member.deleted_at IS NULL) AND ${workspaceRead(workspace, user)}`;
}
function canReadChat(user: string) {
  return `((c.kind = 'page' AND ${pageRead('c.page_id', user)}) OR
    (c.kind = 'direct' AND ${user} IN (c.direct_user_a_id, c.direct_user_b_id)
      AND ${activeMember('c.workspace_id', 'c.direct_user_a_id')}
      AND ${activeMember('c.workspace_id', 'c.direct_user_b_id')}))`;
}

export function chatNotificationGuard(alias: string) {
  return `(${alias}.source <> 'chat' OR EXISTS (
    SELECT 1 FROM chat_conversations c
    WHERE c.id = json_extract(${alias}.payload, '$.conversationId') AND ${canReadChat(alias + '.recipient_user_id')}
  ))`;
}

const ancestorSql = `WITH RECURSIVE ancestors(id, depth, path) AS (
  SELECT p.id, 0, '/' || p.id || '/' FROM pages p WHERE p.id = ? AND p.deleted_at IS NULL
  UNION ALL
  SELECT parent.id, child.depth + 1, child.path || parent.id || '/' FROM ancestors child
  JOIN page_edges e ON e.child_id = child.id
  JOIN pages parent ON parent.id = e.parent_id AND parent.deleted_at IS NULL
  WHERE instr(child.path, '/' || parent.id || '/') = 0
)`;

const originSql = `SELECT wm.workspace_id FROM ancestors a
  JOIN workspace_members wm ON wm.page_root_id = a.id
  ORDER BY a.depth, (wm.deleted_at IS NOT NULL), wm.workspace_id LIMIT 1`;

function containsBlock(node: DocumentNode, blockId: string): boolean {
  return (node.type === 'editableBlock' && node.attrs?.id === blockId)
    || Boolean(node.content?.some(child => containsBlock(child, blockId)));
}

const messageFields = `m.id, m.thread_id AS "threadId", t.block_id AS "blockId",
  m.author_user_id AS "authorId", COALESCE(NULLIF(u.name, ''), 'Usuário') AS "authorName",
  m.body, m.position, m.created_at AS "createdAt"`;
const messageJoins = `JOIN chat_threads t ON t.id = m.thread_id JOIN users u ON u.id = m.author_user_id`;
const unreadMessages = `FROM chat_threads unread_thread JOIN chat_messages m ON m.thread_id = unread_thread.id
  LEFT JOIN chat_read_states r ON r.thread_id = unread_thread.id AND r.user_id = i.actor
  WHERE unread_thread.conversation_id = c.id AND m.author_user_id <> i.actor
    AND m.position > COALESCE(r.last_read_position, 0)`;

const toMessage = (message: ChatMessage): ChatMessage => ({ ...message, createdAt: isoTimestamp(message.createdAt) });

/** Abre a conversa e as threads de forma idempotente e devolve os IDs persistidos. */
function openStatements(conversation: SqlBatchStatement, lookup: string, lookupValues: unknown[], blockId: string | null): SqlBatchStatement[] {
  const thread = (block: string | null): SqlBatchStatement => [`INSERT INTO chat_threads (id, conversation_id, block_id)
    SELECT ?, c.id, ? FROM chat_conversations c WHERE ${lookup}
    ON CONFLICT ${block ? '(conversation_id, block_id)' : '(conversation_id) WHERE block_id IS NULL'} DO NOTHING`,
  ulid(), block, ...lookupValues];
  return [
    conversation,
    thread(null),
    ...(blockId ? [thread(blockId)] : []),
    [`SELECT c.id AS "conversationId", t.id AS "threadId" FROM chat_conversations c
      JOIN chat_threads t ON t.conversation_id = c.id AND t.block_id IS ?
      WHERE ${lookup}`, blockId, ...lookupValues],
  ];
}

async function opened(statements: SqlBatchStatement[]) {
  const results = await sqlBatch<{ conversationId: string; threadId: string }>(statements, 'request', { transaction: true });
  const row = (results.at(-1) as { conversationId: string; threadId: string }[] | undefined)?.[0];
  if (!row) throw notFound();
  return row;
}

class ChatStore {
  async members(actor: string, workspaceId: string, search: string, offset: number) {
    const result = await rows<Person>(`WITH input AS (SELECT ? AS actor, ? AS workspace_id)
      SELECT u.id, COALESCE(NULLIF(u.name, ''), 'Usuário') AS name FROM input i
      JOIN workspace_members wm ON wm.workspace_id = i.workspace_id AND wm.deleted_at IS NULL
      JOIN users u ON u.id = wm.user_id AND u.id <> i.actor
      WHERE ${activeMember('i.workspace_id', 'i.actor')} AND ${workspaceRead('i.workspace_id', 'u.id')}
        AND (? = '' OR instr(lower(COALESCE(u.name, '')), lower(?)) > 0)
      ORDER BY lower(u.name), u.id LIMIT 31 OFFSET ?`, actor, workspaceId, search, search, offset);
    return { items: result.slice(0, 30), nextCursor: result.length > 30 ? offset + 30 : null };
  }

  async openDirect(actor: string, workspaceId: string, peer: string) {
    const [first, second] = [actor, peer].sort();
    const allowed = `WITH input AS (SELECT ? AS ws, ? AS a, ? AS b)
      SELECT 1 FROM input i WHERE ${activeMember('i.ws', 'i.a')} AND ${activeMember('i.ws', 'i.b')}`;
    if (!(await rows(allowed, workspaceId, first, second)).length) throw forbidden();
    const lookup = 'c.workspace_id = ? AND c.direct_user_a_id = ? AND c.direct_user_b_id = ?';
    return opened(openStatements([`INSERT INTO chat_conversations (id, kind, workspace_id, direct_user_a_id, direct_user_b_id)
      SELECT ?, 'direct', i.ws, i.a, i.b FROM (SELECT ? AS ws, ? AS a, ? AS b) i
      WHERE ${activeMember('i.ws', 'i.a')} AND ${activeMember('i.ws', 'i.b')}
      ON CONFLICT (workspace_id, direct_user_a_id, direct_user_b_id) DO NOTHING`, ulid(), workspaceId, first, second],
    lookup, [workspaceId, first, second], null));
  }

  async openPage(actor: string, pageId: string, blockId: string | null) {
    const guard = accessGuard('page', pageId, actor, 'read', 'view');
    const [page] = await rows<{ id: string }>(`SELECT id FROM pages WHERE id = ? AND ${guard.text}`, pageId, ...guard.values);
    if (!page) throw notFound();
    if (blockId) {
      const [existing] = await rows<{ conversationId: string; threadId: string }>(`SELECT c.id AS "conversationId", t.id AS "threadId"
        FROM chat_conversations c JOIN chat_threads t ON t.conversation_id = c.id AND t.block_id = ?
        WHERE c.page_id = ?`, blockId, pageId);
      if (existing) return existing;
      const [document] = await rows<{ content: string }>('SELECT content FROM page_blocks WHERE page_id = ?', pageId);
      if (!document || !containsBlock(decodePageDocument(JSON.parse(document.content)), blockId))
        throw new ChatError(409, 'O bloco ainda não está disponível na página salva');
    }
    return opened(openStatements([`INSERT INTO chat_conversations (id, kind, page_id)
      VALUES (?, 'page', ?) ON CONFLICT (page_id) DO NOTHING`, ulid(), pageId], 'c.page_id = ?', [pageId], blockId));
  }

  async list(actor: string, workspaceId: string, offset: number) {
    const result = await rows<Conversation>(`WITH RECURSIVE input AS (SELECT ? AS actor, ? AS workspace_id),
      workspace_pages(id) AS (
        SELECT wm.page_root_id FROM input i JOIN workspace_members wm ON wm.workspace_id = i.workspace_id
        JOIN pages p ON p.id = wm.page_root_id AND p.deleted_at IS NULL
        UNION SELECT e.child_id FROM workspace_pages parent JOIN page_edges e ON e.parent_id = parent.id
          JOIN pages p ON p.id = e.child_id AND p.deleted_at IS NULL
      )
      SELECT c.id, c.kind, c.page_id AS "pageId", t.id AS "threadId",
        COALESCE(NULLIF(p.title, ''), NULLIF(peer.name, ''), CASE WHEN c.kind = 'page' THEN 'Página sem título' ELSE 'Usuário' END) AS title,
        COALESCE(last_message.created_at, c.created_at) AS "lastActivityAt",
        EXISTS (SELECT 1 ${unreadMessages}) AS unread
      FROM input i JOIN chat_conversations c ON c.workspace_id = i.workspace_id OR c.page_id IN (SELECT id FROM workspace_pages)
      JOIN chat_threads t ON t.conversation_id = c.id AND t.block_id IS NULL
      LEFT JOIN pages p ON p.id = c.page_id
      LEFT JOIN users peer ON peer.id = CASE WHEN c.direct_user_a_id = i.actor THEN c.direct_user_b_id ELSE c.direct_user_a_id END
      LEFT JOIN chat_messages last_message ON last_message.conversation_id = c.id AND last_message.position = c.last_position
      WHERE ${workspaceRead('i.workspace_id', 'i.actor')} AND ${canReadChat('i.actor')}
      ORDER BY "lastActivityAt" DESC, c.id DESC LIMIT 31 OFFSET ?`, actor, workspaceId, offset);
    return {
      items: result.slice(0, 30).map(item => ({ ...item, lastActivityAt: isoTimestamp(item.lastActivityAt), unread: Boolean(item.unread) })),
      nextCursor: result.length > 30 ? offset + 30 : null,
    };
  }

  async pageUnread(actor: string, pageId: string) {
    const [result] = await rows<{ unreadCount: number }>(`WITH input AS (SELECT ? AS actor)
      SELECT (SELECT COUNT(*) ${unreadMessages}) AS "unreadCount"
      FROM input i JOIN pages p ON p.id = ?
      LEFT JOIN chat_conversations c ON c.page_id = p.id
      WHERE ${pageRead('p.id', 'i.actor')}`, actor, pageId);
    if (!result) throw notFound();
    return { unreadCount: Number(result.unreadCount) };
  }

  async commentedBlocks(actor: string, pageId: string) {
    const guard = accessGuard('page', pageId, actor, 'read', 'view');
    const result = await rows<{ blockId: string | null }>(`
      SELECT t.block_id AS "blockId"
      FROM pages p
      LEFT JOIN chat_conversations c ON c.page_id = p.id
      LEFT JOIN chat_threads t ON t.conversation_id = c.id AND t.block_id IS NOT NULL
        AND EXISTS (SELECT 1 FROM chat_messages m WHERE m.thread_id = t.id)
      WHERE p.id = ? AND ${guard.text}`, pageId, ...guard.values);
    if (!result.length) throw notFound();
    return { blockIds: result.flatMap(({ blockId }) => blockId === null ? [] : [blockId]) };
  }

  async target(actor: string, conversationId: string, threadId: string): Promise<Target> {
    const [target] = await rows<Target>(`WITH input AS (SELECT ? AS actor)
      SELECT c.*, t.id AS "threadId", t.block_id AS "blockId" FROM input i
      JOIN chat_conversations c ON c.id = ? JOIN chat_threads t ON t.conversation_id = c.id AND t.id = ?
      WHERE ${canReadChat('i.actor')}`, actor, conversationId, threadId);
    if (!target) throw notFound();
    return target;
  }

  async history(actor: string, conversationId: string, threadId: string, before: number | null) {
    const target = await this.target(actor, conversationId, threadId);
    const result = await rows<ChatMessage>(`SELECT ${messageFields} FROM chat_messages m ${messageJoins}
      WHERE m.conversation_id = ? AND (? = 1 OR m.thread_id = ?) AND (? IS NULL OR m.position < ?)
      ORDER BY m.position DESC LIMIT 31`, conversationId, target.blockId ? 0 : 1, threadId, before, before);
    const items = result.slice(0, 30).map(toMessage);
    return { items, nextCursor: result.length > 30 ? items.at(-1)!.position : null };
  }

  async people(actor: string, conversationId: string, threadId: string) {
    const target = await this.target(actor, conversationId, threadId);
    if (!target.page_id) return [];
    return (await this.audience(target, [])).filter(person => person.id !== actor)
      .map(({ id, name }) => ({ id, name }));
  }

  private audience(target: Target, mentionedIds: string[]) {
    if (!target.page_id) return rows<Audience>(`SELECT id, COALESCE(NULLIF(name, ''), 'Usuário') AS name,
      1 AS linked, ? AS "deliveryWorkspaceId" FROM users WHERE id IN (?, ?)`,
    target.workspace_id, target.direct_user_a_id, target.direct_user_b_id);
    return rows<Audience>(`${ancestorSql}, origin AS (${originSql}),
      linked(id) AS (
        SELECT p.owner_id FROM pages p JOIN ancestors a ON a.id = p.id
        UNION SELECT pc.user_id FROM page_collaborators pc JOIN ancestors a ON a.id = pc.page_id WHERE pc.deleted_at IS NULL
        UNION SELECT m.author_user_id FROM chat_messages m WHERE m.conversation_id = ?
        UNION SELECT value FROM json_each(?)
      ), candidates(id) AS (
        SELECT id FROM linked
        UNION SELECT w.created_by_user_id FROM workspaces w JOIN origin ON origin.workspace_id = w.id
        UNION SELECT wm.user_id FROM workspace_members wm JOIN origin ON origin.workspace_id = wm.workspace_id WHERE wm.deleted_at IS NULL
        UNION SELECT o.owner_id FROM organizations o JOIN workspaces w ON w.organization_id = o.id JOIN origin ON origin.workspace_id = w.id
        UNION SELECT om.user_id FROM organization_members om JOIN workspaces w ON w.organization_id = om.organization_id
          JOIN origin ON origin.workspace_id = w.id WHERE om.deleted_at IS NULL
      ), input AS (SELECT ? AS page_id)
      SELECT u.id, COALESCE(NULLIF(u.name, ''), 'Usuário') AS name,
        EXISTS (SELECT 1 FROM linked WHERE linked.id = u.id) AS linked,
        CASE WHEN origin.workspace_id IS NOT NULL AND ${workspaceRead('origin.workspace_id', 'u.id')} THEN origin.workspace_id
          ELSE (SELECT personal.id FROM workspaces personal WHERE personal.created_by_user_id = u.id AND personal.organization_id IS NULL
            ORDER BY personal.created_at, personal.id LIMIT 1) END AS "deliveryWorkspaceId"
      FROM input i CROSS JOIN candidates JOIN users u ON u.id = candidates.id LEFT JOIN origin ON TRUE
      WHERE ${pageRead('i.page_id', 'u.id')} ORDER BY lower(u.name), u.id`,
    target.page_id, target.id, JSON.stringify(mentionedIds), target.page_id);
  }

  private async existing(actor: string, clientMessageId: string, input: { threadId: string; body: string }) {
    const [existing] = await rows<{ id: string; threadId: string; body: string }>(`SELECT id, thread_id AS "threadId", body FROM chat_messages
      WHERE author_user_id = ? AND client_message_id = ?`, actor, clientMessageId);
    if (!existing) return null;
    if (existing.threadId !== input.threadId || existing.body !== input.body)
      throw new ChatError(409, 'Identificador de envio já utilizado');
    return { id: existing.id, created: false, userIds: [] as string[] };
  }

  /**
   * A posição é reservada e usada no mesmo batch transacional. A mensagem só
   * entra se o autor ainda lê a conversa; as notificações dependem
   * dela, então tudo é confirmado ou descartado junto.
   */
  async send(actor: string, input: {
    conversationId: string; threadId: string; clientMessageId: string; body: string;
  }) {
    const clientMessageId = input.clientMessageId.toLowerCase();
    const target = await this.target(actor, input.conversationId, input.threadId);
    const repeated = await this.existing(actor, clientMessageId, input);
    if (repeated) return repeated;

    const mentions = target.page_id ? mentionIds(input.body).flatMap(token => {
      const ref = parseMentionId(token);
      return ref?.kind === 'users' && ref.field === 'name' ? [ref.entityId.toUpperCase()] : [];
    }) : [];
    const audience = await this.audience(target, mentions);
    const names = Object.fromEntries(audience.map(person => ['users:' + person.id + ':name', '@' + person.name]));
    const preview = Array.from(resolveMentionText(input.body, names, '@Usuário')).slice(0, 160).join('');
    const [author] = await rows<Person>("SELECT id, COALESCE(NULLIF(name, ''), 'Usuário') AS name FROM users WHERE id = ?", actor);
    const id = ulid();
    const position = '(SELECT last_position FROM chat_conversations WHERE id = ?)';
    const notices = audience.filter(person => person.id !== actor && person.linked && person.deliveryWorkspaceId).flatMap(person => {
      const payload = JSON.stringify({
        conversationId: target.id, threadId: target.threadId, pageId: target.page_id, blockId: target.blockId,
        messageId: id, position: 0, authorName: author?.name ?? 'Usuário', preview,
      });
      const write = (category: string, type: string, key: string): SqlBatchStatement => [`INSERT INTO notifications
        (id, workspace_id, recipient_user_id, actor_user_id, category, source, type, resource_type, resource_id, payload, dedupe_key)
        VALUES (?, ?, ?, ?, ?, 'chat', ?, 'chat_message', ?, json_set(?, '$.position', ${position}), ?)
        ON CONFLICT (dedupe_key) DO UPDATE SET workspace_id = excluded.workspace_id, actor_user_id = excluded.actor_user_id,
          resource_id = excluded.resource_id, payload = excluded.payload, read_at = NULL,
          created_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP`,
      ulid(), person.deliveryWorkspaceId!, person.id, actor, category, type, id, payload, target.id, key];
      const inbox = write('inbox', 'chat_message', 'chat:inbox:' + person.id + ':' + target.threadId);
      return mentions.includes(person.id)
        ? [inbox, write('alerts', 'chat_mention', 'chat:mention:' + person.id + ':' + id)] : [inbox];
    });
    try {
      await sqlBatch([
        ['UPDATE chat_conversations SET last_position = last_position + 1 WHERE id = ?', target.id],
        [`WITH input AS (SELECT ? AS actor)
          INSERT INTO chat_messages (id, conversation_id, thread_id, author_user_id, client_message_id, position, body)
          SELECT ?, c.id, ?, i.actor, ?, c.last_position, ? FROM input i JOIN chat_conversations c ON c.id = ?
          WHERE ${canReadChat('i.actor')}
          ON CONFLICT (author_user_id, client_message_id) DO NOTHING`,
        actor, id, target.threadId, clientMessageId, input.body, target.id],
        requirePreviousWrite,
        ...notices,
      ], 'execute', { transaction: true });
    } catch (error) {
      if (!(error instanceof WriteConflict)) throw error;
      // Envio concorrente com o mesmo identificador ou acesso revogado no meio do caminho.
      const raced = await this.existing(actor, clientMessageId, input);
      if (raced) return raced;
      throw notFound();
    }
    return { id, created: true, userIds: [...new Set([actor, ...audience.map(person => person.id)])] };
  }

  async read(actor: string, conversationId: string, threadId: string, position: number) {
    await this.target(actor, conversationId, threadId);
    const [message] = await rows<{ id: string }>('SELECT id FROM chat_messages WHERE thread_id = ? AND position = ?', threadId, position);
    if (!message) throw notFound();
    const changed = await sqlBatch([
      [`INSERT INTO chat_read_states (thread_id, user_id, last_read_position) VALUES (?, ?, ?)
        ON CONFLICT (thread_id, user_id) DO UPDATE SET last_read_position = excluded.last_read_position, updated_at = CURRENT_TIMESTAMP
        WHERE chat_read_states.last_read_position < excluded.last_read_position`, threadId, actor, position],
      [`UPDATE notifications SET read_at = CURRENT_TIMESTAMP, updated_at = CURRENT_TIMESTAMP
        WHERE dedupe_key = ? AND recipient_user_id = ? AND type = 'chat_message' AND read_at IS NULL
        AND CAST(json_extract(payload, '$.position') AS INTEGER) <= ?`, 'chat:inbox:' + actor + ':' + threadId, actor, position],
    ], 'execute', { transaction: true });
    return changed.some(Boolean);
  }
}

export const chatStore = new ChatStore();
