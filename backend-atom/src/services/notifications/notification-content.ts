import type { NotificationContent } from '@/repositories/types/notification-repository.types';
import { isUlid } from '@/utils/ulid';

export function isNotificationContent(value: {
  category: string; source: string; type: string; resourceType: string; payload: unknown;
}): value is NotificationContent {
  if (!value.payload || typeof value.payload !== 'object' || Array.isArray(value.payload)) return false;
  const payload = value.payload as Record<string, unknown>;
  if (value.type === 'chat_message' || value.type === 'chat_mention') {
    return value.source === 'chat' && value.resourceType === 'chat_message'
      && value.category === (value.type === 'chat_message' ? 'inbox' : 'alerts')
      && isUlid(payload.conversationId) && isUlid(payload.threadId) && isUlid(payload.messageId)
      && (payload.pageId === null || isUlid(payload.pageId))
      && (payload.blockId === null || typeof payload.blockId === 'string')
      && typeof payload.position === 'number' && Number.isInteger(payload.position) && payload.position > 0
      && typeof payload.authorName === 'string' && typeof payload.preview === 'string';
  }
  if (!isUlid(payload.pageId) || typeof payload.pageTitle !== 'string') return false;

  switch (value.type) {
    case 'schedule_pin_request':
      return value.category === 'inbox' && value.source === 'schedule'
        && value.resourceType === 'schedule_pin_request'
        && typeof payload.requesterName === 'string'
        && typeof payload.status === 'string'
        && ['pending', 'accepted', 'declined', 'canceled'].includes(payload.status);
    case 'schedule_event_reminder':
      return value.category === 'inbox' && value.source === 'schedule' && value.resourceType === 'page'
        && typeof payload.start === 'string' && Number.isFinite(Date.parse(payload.start))
        && typeof payload.allDay === 'boolean';
    case 'flow_alert':
      return value.category === 'alerts' && value.source === 'flow' && value.resourceType === 'flow_execution'
        && isUlid(payload.flowColumnId) && typeof payload.nodeId === 'string'
        && typeof payload.title === 'string' && Boolean(payload.title.trim())
        && typeof payload.message === 'string' && Boolean(payload.message.trim());
    default:
      return false;
  }
}
