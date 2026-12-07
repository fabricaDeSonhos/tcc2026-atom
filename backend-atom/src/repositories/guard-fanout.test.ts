import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { beforeAll, describe, expect, it, vi } from 'vitest';

/**
 * Autorizar N candidatos não pode repetir a guarda de acesso N vezes na mesma
 * instrução: o SQLite 3.54 recusa a partir de ~24 cópias ("VIEWs and/or
 * subqueries nested too deep") e o 3.53 do rqlite derruba o processo com
 * SIGSEGV numa cadeia `UNION ALL` de ~150 ramos. Aqui 60 candidatos passam
 * pelo SQL real, e só metade deles tem acesso.
 */
const state = vi.hoisted(() => ({ database: null as DatabaseSync | null }));
vi.mock('@models/index', () => ({
  default: {
    sqlRaw: async (statement: { text: string; values: unknown[] }) =>
      state.database!.prepare(statement.text).all(...(statement.values as SQLInputValue[])),
  },
}));

import { ColumnLockStore } from './column-lock-repository.js';
import { FlowStore } from './flow-repository.js';
import { SchedulePinRequestStore } from './schedule-pin-request-repository.js';
import { ScheduleStore } from './schedule-repository.js';

const id = (value: number) => `01N${String(value).padStart(23, '0')}` as NonEmptyString;
const OWNER = id(1), OUTSIDER = id(2), WORKSPACE = id(3), ROOT = id(4), DATABASE = id(5), FOREIGN = id(6);
const WORKSPACE_READER = id(7), PAGE_EDITOR = id(8);
const MEMBERS = Array.from({ length: 60 }, (_, index) => id(100 + index));
const ROWS = Array.from({ length: 60 }, (_, index) => id(300 + index));
/** Membros pares colaboram na database; os ímpares só leem o workspace. */
const COLLABORATORS = MEMBERS.filter((_, index) => index % 2 === 0);

describe('guardas de acesso com muitos candidatos', () => {
  beforeAll(() => {
    const database = new DatabaseSync(':memory:');
    database.exec(`CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT,email TEXT);
      CREATE TABLE pages(id TEXT PRIMARY KEY,title TEXT,owner_id TEXT,data TEXT,deleted_at TEXT);
      CREATE TABLE page_edges(id TEXT PRIMARY KEY,parent_id TEXT,child_id TEXT);
      CREATE TABLE page_collaborators(page_id TEXT,user_id TEXT,page_member_role_id TEXT,deleted_at TEXT);
      CREATE TABLE page_roles(id TEXT,page_id TEXT,roles TEXT,deleted_at TEXT);
      CREATE TABLE workspaces(id TEXT,created_by_user_id TEXT,organization_id TEXT);
      CREATE TABLE workspace_members(workspace_id TEXT,user_id TEXT,workspace_member_role_id TEXT,page_root_id TEXT,deleted_at TEXT);
      CREATE TABLE workspace_roles(id TEXT,workspace_id TEXT,roles TEXT,deleted_at TEXT);
      CREATE TABLE organizations(id TEXT,owner_id TEXT);
      CREATE TABLE organization_members(organization_id TEXT,user_id TEXT,organization_member_role_id TEXT,deleted_at TEXT);
      CREATE TABLE organization_roles(id TEXT,organization_id TEXT,roles TEXT,deleted_at TEXT);`);
    const user = database.prepare('INSERT INTO users(id,name,email) VALUES (?,?,?)');
    for (const [index, userId] of [OWNER, OUTSIDER, ...MEMBERS].entries()) user.run(userId, `Pessoa ${String(index).padStart(3, '0')}`, `${userId}@x.test`);
    const page = database.prepare('INSERT INTO pages(id,title,owner_id) VALUES (?,?,?)');
    const edge = database.prepare('INSERT INTO page_edges(id,parent_id,child_id) VALUES (?,?,?)');
    page.run(ROOT, 'Raiz', OWNER); page.run(DATABASE, 'Tarefas', OWNER); page.run(FOREIGN, 'Alheia', OUTSIDER);
    edge.run(id(10), ROOT, DATABASE);
    for (const row of ROWS) { page.run(row, 'Linha', OWNER); edge.run(row, DATABASE, row); }
    database.prepare('INSERT INTO workspaces(id,created_by_user_id,organization_id) VALUES (?,?,NULL)').run(WORKSPACE, OWNER);
    database.prepare('INSERT INTO workspace_roles(id,workspace_id,roles) VALUES (?,?,?)')
      .run(WORKSPACE_READER, WORKSPACE, JSON.stringify({ read: ['view'], write: [] }));
    database.prepare('INSERT INTO page_roles(id,page_id,roles) VALUES (?,?,?)')
      .run(PAGE_EDITOR, DATABASE, JSON.stringify({ read: ['view'], write: ['update'] }));
    const member = database.prepare('INSERT INTO workspace_members(workspace_id,user_id,workspace_member_role_id,page_root_id) VALUES (?,?,?,?)');
    member.run(WORKSPACE, OWNER, null, ROOT);
    for (const userId of MEMBERS) member.run(WORKSPACE, userId, WORKSPACE_READER, ROOT);
    const collaborator = database.prepare('INSERT INTO page_collaborators(page_id,user_id,page_member_role_id) VALUES (?,?,?)');
    for (const userId of COLLABORATORS) collaborator.run(DATABASE, userId, PAGE_EDITOR);
    state.database = database;
  });

  it('resolve a visibilidade de 60 páginas fixadas numa só instrução', async () => {
    const readable = await new ScheduleStore().listReadablePageIds(OWNER, [...ROWS, FOREIGN]);
    expect([...readable].sort()).toEqual([...ROWS].sort());
  });

  it('lista quem pode editar e quem pode ver a database', async () => {
    const store = new ColumnLockStore();
    const expected = [OWNER, ...COLLABORATORS].sort();
    expect((await store.listEligibleEditors(DATABASE)).map((row) => row.id).sort()).toEqual(expected);
    expect((await store.listEligibleViewers(DATABASE)).map((row) => row.id).sort()).toEqual(expected);
  });

  it('filtra destinatários de alerta e pessoas do fluxo mantendo a ordem pedida', async () => {
    const store = new FlowStore();
    const asked = [...MEMBERS].reverse();
    expect(await store.eligibleAlertRecipients(WORKSPACE, DATABASE, asked, 'view')).toEqual(asked.filter((userId) => COLLABORATORS.includes(userId)));
    expect((await store.listPeople(DATABASE)).map((person) => person.id).sort()).toEqual([OWNER, ...COLLABORATORS].sort());
  });

  it('lista os destinatários de um convite da agenda sem incluir quem convida', async () => {
    const recipients = await new SchedulePinRequestStore().listEligibleRecipients(WORKSPACE as NonEmptyString, DATABASE, OWNER);
    expect(recipients.map((row) => row.id).sort()).toEqual([...COLLABORATORS].sort());
  });
});
