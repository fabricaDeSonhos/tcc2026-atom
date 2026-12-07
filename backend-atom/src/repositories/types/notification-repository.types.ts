import type { Schema } from '@/db/schemas/index';

type PagePayload = { pageId: string; pageTitle: string };
type ChatPayload = {
  conversationId: string; threadId: string; messageId: string; position: number;
  pageId: string | null; blockId: string | null; authorName: string; preview: string;
};

export type NotificationContent =
  | { category: 'inbox'; source: 'chat'; type: 'chat_message'; resourceType: 'chat_message'; payload: ChatPayload }
  | { category: 'alerts'; source: 'chat'; type: 'chat_mention'; resourceType: 'chat_message'; payload: ChatPayload }
  | { category: 'inbox'; source: 'schedule'; type: 'schedule_pin_request';
      resourceType: 'schedule_pin_request'; payload: PagePayload & {
        status: Schema.SchedulePinRequestStatus; requesterName: string;
      } }
  | { category: 'inbox'; source: 'schedule'; type: 'schedule_event_reminder';
      resourceType: 'page'; payload: PagePayload & { start: string; allDay: boolean } }
  | { category: 'alerts'; source: 'flow'; type: 'flow_alert';
      resourceType: 'flow_execution'; payload: PagePayload & {
        flowColumnId: string; nodeId: string; title: string; message: string;
      } };

export type NotificationWrite = NotificationContent & {
  id: NonEmptyString;
  workspaceId: NonEmptyString;
  recipientUserId: NonEmptyString;
  actorUserId: NonEmptyString | null;
  resourceId: NonEmptyString;
  dedupeKey: string;
};

export interface NotificationRow extends Omit<Schema.Notification, 'payload'> {
  payload: string;
}

export interface NotificationCursor {
  createdAt: string;
  id: string;
}

export type NotificationCounts = Record<Schema.NotificationCategory, number>;

export interface EmailOutboxPayload {
  pagePdf?: { pageId: string; templatePageId?: string; actorUserId?: string; includePageTitle?: boolean };
  to: { name: string; email: string };
  subject: string;
  content: { html: string; text?: string };
}

export interface NotificationDeliveryRow extends Omit<Schema.NotificationDelivery, 'payload'> {
  payload: string;
}

export type EnqueueNotificationInput = NotificationWrite & {
  deliveryId: NonEmptyString;
  email: EmailOutboxPayload;
};
