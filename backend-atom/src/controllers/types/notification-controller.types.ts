import type { NotificationContent } from '@/repositories/types/notification-repository.types';

export type NotificationDto = NotificationContent & {
  id: string;
  workspaceId: string;
  resourceId: string;
  payloadVersion: number;
  readAt: string | null;
  createdAt: string;
};

export interface NotificationPageDto {
  items: NotificationDto[];
  nextCursor: string | null;
}
