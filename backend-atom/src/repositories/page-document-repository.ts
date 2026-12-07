import { ulid } from 'ulid';

import db from '@models/index';
import { encodePageDocument, type CompactPageDocument } from '@/services/pages/page-document-codec';

interface RawPageDocument {
  id: string;
  page_id: string;
  content: string | Record<string, unknown>;
  revision: number;
  created_at: string;
  updated_at: string;
  collaborative?: boolean;
}

export const documentColumns = 'id, page_id, content, revision, created_at, updated_at, collaboration_state IS NOT NULL AS collaborative';
export class CollaborativeDocumentConflict extends Error {}

export interface PageDocumentRecord extends Omit<RawPageDocument, 'content'> {
  content: Record<string, unknown>;
}

function decode(row: RawPageDocument | undefined): PageDocumentRecord | null {
  if (!row) return null;
  return {
    ...row,
    content: typeof row.content === 'string'
      ? JSON.parse(row.content) as Record<string, unknown>
      : row.content,
  };
}

export class PageDocumentStore {
  public constructor(private readonly execute: typeof db.sqlRaw = db.sqlRaw) {}

  public async find(pageId: string): Promise<PageDocumentRecord | null> {
    const rows = await this.execute<RawPageDocument>({
      text: `SELECT ${documentColumns} FROM page_blocks WHERE page_id = ? LIMIT 1`,
      values: [pageId],
    }, 'query');
    return decode(rows[0]);
  }

  public async save(pageId: string, content: Record<string, unknown> | CompactPageDocument): Promise<PageDocumentRecord | null> {
    // Documentos colaborativos só mudam pelo canal Yjs: o upsert não toca neles.
    const rows = await this.execute<RawPageDocument>({
      text: `INSERT INTO page_blocks (id, page_id, content, revision)
        SELECT ?, id, json(?), 1 FROM pages WHERE id = ? AND deleted_at IS NULL
        ON CONFLICT(page_id) DO UPDATE SET
          content = excluded.content,
          revision = page_blocks.revision + 1,
          updated_at = CURRENT_TIMESTAMP
        WHERE page_blocks.collaboration_state IS NULL
        RETURNING ${documentColumns}`,
      values: [ulid(), JSON.stringify(encodePageDocument(content)), pageId],
    }, 'request');
    if (!rows[0] && await this.isCollaborative(pageId)) throw new CollaborativeDocumentConflict();
    return decode(rows[0]);
  }

  private async isCollaborative(pageId: string): Promise<boolean> {
    const existing = await this.execute<{ collaborative: number }>({
      text: `SELECT b.collaboration_state IS NOT NULL AS collaborative FROM page_blocks b
             JOIN pages p ON p.id = b.page_id WHERE b.page_id = ? AND p.deleted_at IS NULL`,
      values: [pageId],
    }, 'query');
    return Boolean(existing[0]?.collaborative);
  }
}

export default new PageDocumentStore();
