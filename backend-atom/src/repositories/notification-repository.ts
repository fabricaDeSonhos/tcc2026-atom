import { rqlite, sqlTimestamp } from '@/db/client-db';
import { chatNotificationGuard } from '@/repositories/chat-repository';
import type { Schema } from '@/db/schemas/index';
import db from '@models/index';
import { isNotificationContent } from '@/services/notifications/notification-content';
import type {
  EmailOutboxPayload,
  EnqueueNotificationInput,
  NotificationCounts,
  NotificationCursor,
  NotificationDeliveryRow,
  NotificationRow,
  NotificationWrite,
} from '@/repositories/types/notification-repository.types';

export const NOTIFICATION_PAGE_SIZE = 30;

export function notificationInsert(input: NotificationWrite, condition?: SqlStatement): SqlBatchStatement {
  if (!isNotificationContent(input)) throw new Error('Payload de notificação inválido');

  return [
    `INSERT INTO notifications (
      id, workspace_id, recipient_user_id, actor_user_id, category, source, type,
      resource_type, resource_id, payload, dedupe_key
    ) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?
      WHERE ${condition ? condition.text : 'TRUE'}
      ON CONFLICT (dedupe_key) DO NOTHING`,
    input.id, input.workspaceId, input.recipientUserId, input.actorUserId,
    input.category, input.source, input.type, input.resourceType, input.resourceId,
    JSON.stringify(input.payload), input.dedupeKey, ...(condition?.values ?? []),
  ];
}

export function emailDeliveryInsert(
  id: string,
  dedupeKey: string,
  payload: EmailOutboxPayload,
  condition?: SqlStatement,
): SqlBatchStatement {
  return [
    `INSERT INTO notification_deliveries (id, dedupe_key, channel, status, payload)
      SELECT ?, ?, 'email', 'pending', ?
      WHERE ${condition ? condition.text : 'TRUE'}
      ON CONFLICT (dedupe_key, channel) DO NOTHING`,
    id, dedupeKey, JSON.stringify(payload), ...(condition?.values ?? []),
  ];
}

export class NotificationStore {
  public list(
    workspaceId: NonEmptyString,
    recipientUserId: NonEmptyString,
    category: Schema.NotificationCategory,
    cursor?: NotificationCursor,
  ): Promise<NotificationRow[]> {
    return db.sqlRaw<NotificationRow>({
      text: `SELECT n.* FROM notifications n
        WHERE workspace_id = ? AND recipient_user_id = ? AND category = ?
          AND ${chatNotificationGuard('n')}
          ${cursor ? 'AND (created_at, id) < (?, ?)' : ''}
        ORDER BY created_at DESC, id DESC LIMIT ?`,
      values: [workspaceId, recipientUserId, category,
        ...(cursor ? [sqlTimestamp(cursor.createdAt), cursor.id] : []), NOTIFICATION_PAGE_SIZE + 1],
    }, 'query');
  }

  public async counts(workspaceId: string, recipientUserId: string): Promise<NotificationCounts> {
    const [row] = await db.sqlRaw<NotificationCounts>({
      text: `SELECT COUNT(*) FILTER (WHERE category = 'inbox') AS inbox,
        COUNT(*) FILTER (WHERE category = 'alerts') AS alerts
        FROM notifications n WHERE workspace_id = ? AND recipient_user_id = ? AND read_at IS NULL
          AND ${chatNotificationGuard('n')}`,
      values: [workspaceId, recipientUserId],
    }, 'query');
    return row ?? { inbox: 0, alerts: 0 };
  }

  public async markRead(
    workspaceId: NonEmptyString,
    recipientUserId: NonEmptyString,
    notificationId: NonEmptyString,
  ): Promise<boolean> {
    const rows = await db.sqlWriteThenRead<{ id: string }>({
      text: `UPDATE notifications
        SET read_at = COALESCE(read_at, CURRENT_TIMESTAMP),
          updated_at = CASE WHEN read_at IS NULL THEN CURRENT_TIMESTAMP ELSE updated_at END
        WHERE id = ? AND workspace_id = ? AND recipient_user_id = ?
          AND ${chatNotificationGuard('notifications')}`,
      values: [notificationId, workspaceId, recipientUserId],
    }, { text: 'SELECT id FROM notifications WHERE id = ? AND changes() > 0', values: [notificationId] });
    return rows.length === 1;
  }

  public async enqueue(input: EnqueueNotificationInput): Promise<boolean> {
    const results = await rqlite([
      notificationInsert(input),
      emailDeliveryInsert(input.deliveryId, input.dedupeKey, input.email),
    ], 'execute', { transaction: true });
    return results.every(Boolean);
  }

  public listDueDeliveries(
    now: string,
    staleBefore: string,
    limit = 25,
  ): Promise<NotificationDeliveryRow[]> {
    const text = `SELECT * FROM notification_deliveries
      WHERE (
        status IN ('pending','failed')
        AND (next_attempt_at IS NULL OR next_attempt_at <= ?)
      ) OR (
        status = 'processing'
        AND locked_at IS NOT NULL
        AND locked_at <= ?
      )
      ORDER BY COALESCE(next_attempt_at, created_at), id
      LIMIT ?`;
    return db.sqlRaw<NotificationDeliveryRow>({
      text,
      values: [now, staleBefore, limit],
    }, 'query');
  }

  public async claimDelivery(id: NonEmptyString, now: string, staleBefore: string): Promise<boolean> {
    const rows = await db.sqlRaw<{ id: string }>({
      text: `UPDATE notification_deliveries
        SET status = 'processing', locked_at = ?, attempts = attempts + 1,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND (
          (status IN ('pending','failed') AND (next_attempt_at IS NULL OR next_attempt_at <= ?))
          OR (status = 'processing' AND locked_at IS NOT NULL AND locked_at <= ?)
        )
        RETURNING id`,
      values: [now, id, now, staleBefore],
    }, 'request');
    return rows.length === 1;
  }

  public async markSent(id: NonEmptyString, providerMessageId: string): Promise<void> {
    await db.sqlRaw({
      text: `UPDATE notification_deliveries
        SET status = 'sent', sent_at = CURRENT_TIMESTAMP, provider_message_id = ?,
          last_error = NULL, locked_at = NULL, next_attempt_at = NULL,
          updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'processing'`,
      values: [providerMessageId, id],
    }, 'execute');
  }

  public async markFailed(
    id: NonEmptyString,
    nextAttemptAt: string,
    errorCode: string,
  ): Promise<void> {
    await db.sqlRaw({
      text: `UPDATE notification_deliveries
        SET status = 'failed', last_error = ?, locked_at = NULL,
          next_attempt_at = ?, updated_at = CURRENT_TIMESTAMP
        WHERE id = ? AND status = 'processing'`,
      values: [errorCode, nextAttemptAt, id],
    }, 'execute');
  }
}

export default new NotificationStore();
