import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const doubles = vi.hoisted(() => ({
  rqlite: vi.fn(),
  sqlRaw: vi.fn(),
  sqlWriteThenRead: vi.fn(),
}));

vi.mock('@/db/client-db', () => ({ rqlite: doubles.rqlite, sqlTimestamp: (value: string) => new Date(value).toISOString().replace('T', ' ').slice(0, 19) }));
vi.mock('@models/index', () => ({ default: { sqlRaw: doubles.sqlRaw, sqlWriteThenRead: doubles.sqlWriteThenRead } }));

import { NotificationStore } from './notification-repository.js';

const WORKSPACE_ID = '01ARZ3NDEKTSV4RRFFQ69G5FAV' as NonEmptyString;
const USER_ID = '01ARZ3NDEKTSV4RRFFQ69G5FAW' as NonEmptyString;
const OTHER_USER_ID = '01ARZ3NDEKTSV4RRFFQ69G5FAX' as NonEmptyString;
const NOTIFICATION_ID = '01ARZ3NDEKTSV4RRFFQ69G5FAY' as NonEmptyString;
const DELIVERY_ID = '01ARZ3NDEKTSV4RRFFQ69G5FAZ' as NonEmptyString;

let sqlite: DatabaseSync;

function runStatement(statement: SqlStatement): unknown[] | boolean {
  const prepared = sqlite.prepare(statement.text);
  if (/^\s*SELECT\b/i.test(statement.text) || /\bRETURNING\b/i.test(statement.text)) {
    return prepared.all(...statement.values as Array<string | number | null>);
  }
  return prepared.run(...statement.values as Array<string | number | null>).changes > 0;
}

describe('NotificationStore', () => {
  const store = new NotificationStore();

  beforeEach(() => {
    sqlite = new DatabaseSync(':memory:');
    sqlite.exec(`CREATE TABLE users (
      id TEXT PRIMARY KEY,
      name TEXT,
      email TEXT NOT NULL
    );
    CREATE TABLE notifications (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      recipient_user_id TEXT NOT NULL,
      actor_user_id TEXT,
      category TEXT NOT NULL,
      source TEXT NOT NULL,
      payload_version INTEGER NOT NULL DEFAULT 1,
      type TEXT NOT NULL,
      resource_type TEXT NOT NULL,
      resource_id TEXT NOT NULL,
      payload JSONB NOT NULL,
      dedupe_key TEXT NOT NULL UNIQUE,
      read_at TEXT,
      created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    CREATE TABLE notification_deliveries (
      id TEXT PRIMARY KEY,
      dedupe_key TEXT NOT NULL,
      channel TEXT NOT NULL,
      status TEXT NOT NULL,
      attempts INTEGER NOT NULL DEFAULT 0,
      payload TEXT NOT NULL,
      next_attempt_at TEXT,
      locked_at TEXT,
      sent_at TEXT,
      provider_message_id TEXT,
      last_error TEXT,
      created_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      updated_at TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(dedupe_key, channel)
    );
    -- Tabelas lidas pelo guard de notificações de chat (só a estrutura importa aqui).
    CREATE TABLE chat_conversations (id TEXT PRIMARY KEY, kind TEXT, workspace_id TEXT, page_id TEXT, direct_user_a_id TEXT, direct_user_b_id TEXT);
    CREATE TABLE pages (id TEXT PRIMARY KEY, owner_id TEXT, deleted_at TEXT);
    CREATE TABLE page_edges (parent_id TEXT, child_id TEXT);
    CREATE TABLE page_roles (id TEXT PRIMARY KEY, page_id TEXT, roles TEXT, deleted_at TEXT);
    CREATE TABLE page_collaborators (page_id TEXT, user_id TEXT, page_member_role_id TEXT, deleted_at TEXT);
    CREATE TABLE workspaces (id TEXT PRIMARY KEY, created_by_user_id TEXT, organization_id TEXT);
    CREATE TABLE workspace_roles (id TEXT PRIMARY KEY, workspace_id TEXT, roles TEXT, deleted_at TEXT);
    CREATE TABLE workspace_members (workspace_id TEXT, user_id TEXT, page_root_id TEXT, workspace_member_role_id TEXT, deleted_at TEXT);
    CREATE TABLE organizations (id TEXT PRIMARY KEY, owner_id TEXT);
    CREATE TABLE organization_roles (id TEXT PRIMARY KEY, organization_id TEXT, roles TEXT, deleted_at TEXT);
    CREATE TABLE organization_members (organization_id TEXT, user_id TEXT, organization_member_role_id TEXT, deleted_at TEXT);`);
    sqlite.prepare('INSERT INTO users (id, name, email) VALUES (?, ?, ?), (?, ?, ?)').run(
      USER_ID,
      'Pessoa',
      'person@example.test',
      OTHER_USER_ID,
      'Outra pessoa',
      'other@example.test',
    );

    doubles.rqlite.mockReset();
    doubles.sqlRaw.mockReset();
    doubles.sqlWriteThenRead.mockReset();
    doubles.rqlite.mockImplementation(async (
      statements: RqliteStatement[],
      endpoint: string,
      options?: { transaction?: boolean },
    ) => {
      if (!options?.transaction) return statements.map(([text, ...values]) =>
        runStatement({ text: String(text), values }));
      sqlite.exec('BEGIN');
      try {
        const results = statements.map(([text, ...values]) =>
          runStatement({ text: String(text), values }));
        sqlite.exec('COMMIT');
        return results;
      } catch (error) {
        sqlite.exec('ROLLBACK');
        throw error;
      }
    });
    doubles.sqlRaw.mockImplementation(async (statement: SqlStatement) => runStatement(statement));
    doubles.sqlWriteThenRead.mockImplementation(async (write: SqlStatement, read: SqlStatement) => {
      runStatement(write);
      return runStatement(read);
    });
  });

  afterEach(() => sqlite.close());

  it('grava notificação e entrega atomicamente e deduplica pelo fato canônico', async () => {
    const input = {
      id: NOTIFICATION_ID,
      deliveryId: DELIVERY_ID,
      workspaceId: WORKSPACE_ID,
      recipientUserId: USER_ID,
      actorUserId: null,
      category: 'inbox' as const,
      source: 'schedule' as const,
      type: 'schedule_event_reminder' as const,
      resourceType: 'page' as const,
      resourceId: '01ARZ3NDEKTSV4RRFFQ69G5FB0' as NonEmptyString,
      payload: { pageId: '01ARZ3NDEKTSV4RRFFQ69G5FB0', pageTitle: 'Reunião', start: '2026-09-30', allDay: true },
      dedupeKey: 'schedule-reminder:pin:start',
      email: {
        to: { name: 'Pessoa', email: 'person@example.test' },
        subject: 'Lembrete',
        content: { html: '<p>Lembrete</p>', text: 'Lembrete' },
      },
    };

    await expect(store.enqueue(input)).resolves.toBe(true);
    await expect(store.enqueue({
      ...input,
      id: '01ARZ3NDEKTSV4RRFFQ69G5FB1' as NonEmptyString,
      deliveryId: '01ARZ3NDEKTSV4RRFFQ69G5FB2' as NonEmptyString,
    })).resolves.toBe(false);

    expect(sqlite.prepare('SELECT COUNT(*) AS count FROM notifications').get()?.count).toBe(1);
    expect(sqlite.prepare('SELECT COUNT(*) AS count FROM notification_deliveries').get()?.count).toBe(1);
    expect(sqlite.prepare('SELECT dedupe_key FROM notification_deliveries').get()?.dedupe_key)
      .toBe(input.dedupeKey);
  });

  it('só marca como lida a notificação do usuário e workspace informados', async () => {
    await store.enqueue({
      id: NOTIFICATION_ID,
      deliveryId: DELIVERY_ID,
      workspaceId: WORKSPACE_ID,
      recipientUserId: USER_ID,
      actorUserId: null,
      category: 'inbox',
      source: 'schedule',
      type: 'schedule_event_reminder',
      resourceType: 'page',
      resourceId: '01ARZ3NDEKTSV4RRFFQ69G5FB0' as NonEmptyString,
      payload: { pageId: '01ARZ3NDEKTSV4RRFFQ69G5FB0', pageTitle: 'Reunião', start: '2026-09-30', allDay: true },
      dedupeKey: 'scope-test',
      email: {
        to: { name: 'Pessoa', email: 'person@example.test' },
        subject: 'Lembrete',
        content: { html: '<p>Lembrete</p>', text: 'Lembrete' },
      },
    });

    await expect(store.markRead(WORKSPACE_ID, OTHER_USER_ID, NOTIFICATION_ID)).resolves.toBe(false);
    expect(sqlite.prepare('SELECT read_at FROM notifications WHERE id = ?').get(NOTIFICATION_ID)?.read_at)
      .toBeNull();
    await expect(store.markRead(WORKSPACE_ID, USER_ID, NOTIFICATION_ID)).resolves.toBe(true);
    expect(sqlite.prepare('SELECT read_at FROM notifications WHERE id = ?').get(NOTIFICATION_ID)?.read_at)
      .not.toBeNull();
  });

  it('pagina por categoria sem misturar destinatários e conta os não lidos além da primeira página', async () => {
    const pageId = '01ARZ3NDEKTSV4RRFFQ69G5FB0';
    const payload = JSON.stringify({ pageId, pageTitle: 'Reunião', start: '2026-09-30', allDay: true });
    const insert = sqlite.prepare(`
      INSERT INTO notifications (
        id, workspace_id, recipient_user_id, category, source, type, resource_type, resource_id, payload, dedupe_key
      ) VALUES (?, ?, ?, 'inbox', 'schedule', 'schedule_event_reminder', 'page', ?, ?, ?)
    `);
    for (let i = 1; i <= 33; i += 1) {
      insert.run('inbox-' + String(i).padStart(2, '0'), WORKSPACE_ID, USER_ID, pageId, payload, 'inbox-' + i);
    }
    sqlite.prepare(`
      INSERT INTO notifications (
        id, workspace_id, recipient_user_id, category, source, type, resource_type, resource_id, payload, dedupe_key
      ) VALUES
        ('other-recipient', ?, ?, 'inbox', 'schedule', 'schedule_event_reminder', 'page', ?, ?, 'other-recipient'),
        ('other-workspace', ?, ?, 'inbox', 'schedule', 'schedule_event_reminder', 'page', ?, ?, 'other-workspace'),
        ('alert', ?, ?, 'alerts', 'flow', 'flow_alert', 'flow_execution', ?, '{}', 'alert')
    `).run(WORKSPACE_ID, OTHER_USER_ID, pageId, payload, OTHER_USER_ID, USER_ID, pageId, payload,
      WORKSPACE_ID, USER_ID, pageId);

    const first = await store.list(WORKSPACE_ID, USER_ID, 'inbox');
    expect(first.map((item) => item.id)).toEqual(Array.from({ length: 31 }, (_, i) =>
      'inbox-' + String(33 - i).padStart(2, '0')));
    const cursor = first[29]!;
    const second = await store.list(WORKSPACE_ID, USER_ID, 'inbox', { createdAt: cursor.created_at.replace(' ', 'T') + '.000Z', id: cursor.id });
    expect(second.map((item) => item.id)).toEqual(['inbox-03', 'inbox-02', 'inbox-01']);
    expect(await store.counts(WORKSPACE_ID, USER_ID)).toEqual({ inbox: 33, alerts: 1 });
    expect(await store.markRead(WORKSPACE_ID, USER_ID, cursor.id)).toBe(true);
    expect(await store.markRead(WORKSPACE_ID, USER_ID, cursor.id)).toBe(true);
    expect(await store.counts(WORKSPACE_ID, USER_ID)).toEqual({ inbox: 32, alerts: 1 });
  });

  it('recupera lock expirado da outbox e conclui somente a entrega reclamada', async () => {
    sqlite.prepare(`INSERT INTO notification_deliveries (
      id, dedupe_key, channel, status, attempts, payload, locked_at
    ) VALUES (?, ?, 'email', 'processing', 1, '{}', '2026-09-30T09:00:00.000Z')`).run(
      DELIVERY_ID,
      'stale',
    );

    const due = await store.listDueDeliveries(
      '2026-09-30T10:30:00.000Z',
      '2026-09-30T10:20:00.000Z',
    );
    expect(due).toHaveLength(1);
    await expect(store.claimDelivery(
      DELIVERY_ID,
      '2026-09-30T10:30:00.000Z',
      '2026-09-30T10:20:00.000Z',
    )).resolves.toBe(true);
    await store.markSent(DELIVERY_ID, 'provider-id');

    expect(sqlite.prepare(`SELECT status, attempts, provider_message_id, locked_at
      FROM notification_deliveries WHERE id = ?`).get(DELIVERY_ID)).toEqual({
      status: 'sent',
      attempts: 2,
      provider_message_id: 'provider-id',
      locked_at: null,
    });

    sqlite.prepare(`UPDATE notification_deliveries
      SET status = 'processing', locked_at = '2026-09-30T10:31:00.000Z'
      WHERE id = ?`).run(DELIVERY_ID);
    await store.markFailed(
      DELIVERY_ID,
      '2026-09-30T10:35:00.000Z',
      'authentication',
    );
    expect(sqlite.prepare(`SELECT status, last_error, next_attempt_at, locked_at
      FROM notification_deliveries WHERE id = ?`).get(DELIVERY_ID)).toEqual({
      status: 'failed',
      last_error: 'authentication',
      next_attempt_at: '2026-09-30T10:35:00.000Z',
      locked_at: null,
    });
  });
});
