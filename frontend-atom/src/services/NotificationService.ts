import { apiService } from '@/services/ApiService'
import type { ChatNotificationPayload } from '@/services/ChatService'

export type NotificationCategory = 'inbox' | 'alerts'
export type NotificationCounts = Record<NotificationCategory, number>
type PagePayload = { pageId: string; pageTitle: string }

export type NotificationDto = {
  id: string
  resourceId: string
  workspaceId: string
  payloadVersion: number
  readAt: string | null
  createdAt: string
} & (
  | { category: 'inbox'; source: 'chat'; type: 'chat_message'; resourceType: 'chat_message'; payload: ChatNotificationPayload }
  | { category: 'alerts'; source: 'chat'; type: 'chat_mention'; resourceType: 'chat_message'; payload: ChatNotificationPayload }
  | { category: 'inbox'; source: 'schedule'; type: 'schedule_pin_request'; resourceType: 'schedule_pin_request';
      payload: PagePayload & { requesterName: string; status: 'pending' | 'accepted' | 'declined' | 'canceled' } }
  | { category: 'inbox'; source: 'schedule'; type: 'schedule_event_reminder'; resourceType: 'page';
      payload: PagePayload & { start: string; allDay: boolean } }
  | { category: 'alerts'; source: 'flow'; type: 'flow_alert'; resourceType: 'flow_execution';
      payload: PagePayload & { title: string; message: string } }
)

export interface NotificationPageDto {
  items: NotificationDto[]
  nextCursor: string | null
}

export class NotificationService {
  list(workspaceId: string, category: NotificationCategory, cursor: string | null): Promise<NotificationPageDto> {
    const query = new URLSearchParams({ category })
    if (cursor) query.set('cursor', cursor)
    return apiService.get('/notifications/' + workspaceId + '?' + query)
  }

  counts(workspaceId: string): Promise<NotificationCounts> {
    return apiService.get('/notifications/' + workspaceId + '/counts')
  }

  markRead(workspaceId: string, notificationId: string): Promise<void> {
    return apiService.put('/notifications/' + workspaceId + '/' + notificationId + '/read')
  }
}

export const notificationService = new NotificationService()
