import { describe, expect, it, vi } from 'vitest';
import { ulid } from 'ulid';

vi.mock('@/repositories/notification-repository', () => ({ default: {}, NOTIFICATION_PAGE_SIZE: 1, NotificationStore: class {} }));

import { NotificationController } from './notification-controller.js';
import type { NotificationStore } from '@/repositories/notification-repository';
import type { NotificationRow } from '@/repositories/types/notification-repository.types';

const workspaceId = ulid(), userId = ulid(), pageId = ulid();
const row = (id: string, createdAt: string, readAt: string | null = null) => ({
  id, workspace_id: workspaceId, recipient_user_id: userId, actor_user_id: null,
  category: 'inbox', source: 'schedule', type: 'schedule_event_reminder', resource_type: 'page', resource_id: pageId,
  payload: JSON.stringify({ pageId, pageTitle: 'Página', start: '2026-12-10', allDay: true }), payload_version: 1,
  dedupe_key: id, read_at: readAt, created_at: createdAt, updated_at: createdAt,
}) as unknown as NotificationRow;

describe('NotificationController', () => {
  it('devolve horários do rqlite em ISO e aceita o próprio cursor na página seguinte', async () => {
    const first = ulid(), second = ulid();
    const list = vi.fn()
      .mockResolvedValueOnce([row(first, '2026-12-06 22:06:43', '2026-12-06 23:00:00'), row(second, '2026-12-06 21:00:00')])
      .mockResolvedValueOnce([row(second, '2026-12-06 21:00:00')]);
    const controller = new NotificationController({ list } as unknown as NotificationStore);

    const page = await controller.list(workspaceId, userId, 'inbox', undefined);
    if (!page.ok) throw new Error(page.message);
    expect(page.data.items[0]).toMatchObject({ createdAt: '2026-12-06T22:06:43.000Z', readAt: '2026-12-06T23:00:00.000Z' });
    expect(page.data.nextCursor).toBeTruthy();

    const next = await controller.list(workspaceId, userId, 'inbox', page.data.nextCursor);
    expect(next.ok).toBe(true);
    expect(list).toHaveBeenLastCalledWith(workspaceId, userId, 'inbox', { createdAt: '2026-12-06T22:06:43.000Z', id: first });
  });
});
