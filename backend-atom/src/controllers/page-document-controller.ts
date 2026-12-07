import pageDocumentStore, { CollaborativeDocumentConflict, PageDocumentStore } from '@/repositories/page-document-repository';
import { collaborationEnabled } from '@/services/pages/page-collaboration-document';
import { isJsonRecord, isUlid } from '@/services/pages/views/page-view-parsers';
import { encodePageDocument, type CompactPageDocument } from '@/services/pages/page-document-codec';

export class PageDocumentController {
  public constructor(private readonly documents: PageDocumentStore = pageDocumentStore) {}

  public async get(pageId: string) {
    if (!isUlid(pageId)) return { ok: false as const, reason: 'validation' as const, message: 'Página inválida' };
    try {
      const document = await this.documents.find(pageId);
      const mode = collaborationEnabled(pageId) ? 'collaborative' : document?.collaborative ? 'paused' : 'legacy';
      return { ok: true as const, data: document, mode };
    } catch (error) {
      if (error instanceof Error) console.error(`[${error.cause}] ${error.message}`);
      return { ok: false as const, reason: 'server_error' as const, message: 'Erro no servidor' };
    }
  }

  public async save(pageId: string, body: unknown) {
    if (!isUlid(pageId) || !isJsonRecord(body) || !isJsonRecord(body.content)) {
      return { ok: false as const, reason: 'validation' as const, message: 'Documento inválido' };
    }
    let content: CompactPageDocument;
    try { content = encodePageDocument(body.content); } catch {
      return { ok: false as const, reason: 'validation' as const, message: 'Documento inválido' };
    }
    try {
      const saved = await this.documents.save(pageId, content);
      return saved
        ? { ok: true as const, data: saved }
        : { ok: false as const, reason: 'not_found' as const, message: 'Página não encontrada' };
    } catch (error) {
      if (error instanceof CollaborativeDocumentConflict) {
        return { ok: false as const, reason: 'conflict' as const, message: 'A página agora usa edição colaborativa. Recarregue para continuar.' };
      }
      if (error instanceof Error) console.error(`[${error.cause}] ${error.message}`);
      return { ok: false as const, reason: 'server_error' as const, message: 'Erro no servidor' };
    }
  }
}

export default new PageDocumentController();
