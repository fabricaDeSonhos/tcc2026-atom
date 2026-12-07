import type { NotificationDto, NotificationPageDto } from '@/controllers/types/notification-controller.types';
import type { ServiceResult } from '@/controllers/types/service-result.types';
import notificationStore, { NOTIFICATION_PAGE_SIZE, NotificationStore } from '@/repositories/notification-repository';
import type { NotificationCounts, NotificationCursor, NotificationRow } from '@/repositories/types/notification-repository.types';
import { isNotificationContent } from '@/services/notifications/notification-content';
import { isoTimestamp } from '@/db/client-db';
import { isUlid } from '@/utils/ulid';

function decodeCursor(raw: unknown): NotificationCursor {
  if (typeof raw !== 'string' || !/^[A-Za-z0-9_-]{1,120}$/.test(raw)) throw new Error('Cursor inválido');
  const cursor: unknown = JSON.parse(Buffer.from(raw, 'base64url').toString());
  if (!Array.isArray(cursor) || cursor.length !== 2) throw new Error('Cursor inválido');
  const [createdAt, id] = cursor as [unknown, unknown];
  if (typeof createdAt !== 'string' || !Number.isFinite(Date.parse(createdAt))
    || new Date(createdAt).toISOString() !== createdAt || !isUlid(id)) {
    throw new Error('Cursor inválido');
  }
  return { createdAt, id };
}

function project(row: NotificationRow): NotificationDto {
  const content = {
    category: row.category,
    source: row.source,
    type: row.type,
    resourceType: row.resource_type,
    payload: JSON.parse(row.payload) as unknown,
  };
  if (row.payload_version !== 1 || !isNotificationContent(content)) {
    throw new Error('Payload de notificação inválido');
  }
  return {
    ...content,
    id: row.id,
    workspaceId: row.workspace_id,
    resourceId: row.resource_id,
    payloadVersion: row.payload_version,
    // O banco guarda `YYYY-MM-DD HH:MM:SS` em UTC; o contrato (e o cursor) usa ISO.
    readAt: isoTimestamp(row.read_at),
    createdAt: isoTimestamp(row.created_at),
  };
}

const invalid = { ok: false, reason: 'validation', message: 'Consulta de notificações inválida' } as const;

export class NotificationController {
  public constructor(private readonly store: NotificationStore = notificationStore) {}

  public async list(
    workspaceId: string, userId: string, category: unknown, rawCursor: unknown,
  ): Promise<ServiceResult<NotificationPageDto>> {
    if (!isUlid(workspaceId) || !isUlid(userId) || (category !== 'inbox' && category !== 'alerts')) return invalid;
    let cursor;
    try { cursor = rawCursor === undefined ? undefined : decodeCursor(rawCursor); }
    catch { return invalid; }

    try {
      const rows = await this.store.list(workspaceId, userId, category, cursor);
      const items = rows.slice(0, NOTIFICATION_PAGE_SIZE).map(project);
      const last = items.at(-1);
      const nextCursor = last && rows.length > NOTIFICATION_PAGE_SIZE
        ? Buffer.from(JSON.stringify([last.createdAt, last.id])).toString('base64url')
        : null;
      return { ok: true, data: { items, nextCursor } };
    } catch (error) {
      this.log(error);
      return { ok: false, reason: 'server_error', message: 'Erro ao carregar notificações' };
    }
  }

  public async counts(workspaceId: string, userId: string): Promise<ServiceResult<NotificationCounts>> {
    if (!isUlid(workspaceId) || !isUlid(userId)) return invalid;
    try {
      return { ok: true, data: await this.store.counts(workspaceId, userId) };
    } catch (error) {
      this.log(error);
      return { ok: false, reason: 'server_error', message: 'Erro ao carregar contadores' };
    }
  }

  public async markRead(workspaceId: string, notificationId: string, userId: string): Promise<ServiceResult<null>> {
    if (!isUlid(workspaceId) || !isUlid(notificationId) || !isUlid(userId)) return invalid;
    try {
      const saved = await this.store.markRead(workspaceId, userId, notificationId);
      return saved
        ? { ok: true, data: null }
        : { ok: false, reason: 'not_found', message: 'Notificação não encontrada' };
    } catch (error) {
      this.log(error);
      return { ok: false, reason: 'server_error', message: 'Erro ao atualizar notificação' };
    }
  }

  private log(error: unknown): void {
    if (error instanceof Error) console.error(error.message);
  }
}

export default new NotificationController();
