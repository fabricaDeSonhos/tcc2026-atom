import { ulid } from 'ulid';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Regressões de dialeto: trechos portados do Postgres (casts `::`, jsonb_*,
 * cubs_json_*, clock_timestamp) precisam rodar no SQLite do rqlite. Rode com:
 * RQLITE_INTEGRATION_URL=http://127.0.0.1:4001 npx vitest run src/repositories/rqlite-dialect.integration.test.ts
 */
const url = process.env.RQLITE_INTEGRATION_URL;

describe.skipIf(!url)('SQL portado roda no SQLite do rqlite', () => {
  const owner = ulid() as NonEmptyString, member = ulid() as NonEmptyString, workspace = ulid();
  const root = ulid(), database = ulid() as NonEmptyString, row = ulid(), other = ulid();
  const dateColumn = ulid(), colorColumn = ulid(), amountColumn = ulid();
  const tableView = ulid() as NonEmptyString, dashboardView = ulid(), widget = ulid();
  const grid = ulid(), gridView = ulid(), gridRows = [ulid(), ulid(), ulid()];
  let modules: {
    sqlBatch: typeof import('@/db/client-db').sqlBatch;
    schedule: typeof import('@/controllers/schedule-controller').default;
    locks: typeof import('@/repositories/column-lock-repository').default;
    pageJson: typeof import('@/repositories/page-json');
    dashboards: typeof import('@/repositories/page-dashboard-repository').default;
    variables: typeof import('@/repositories/workspace-variable-repository').default;
    views: typeof import('@/repositories/page-view-query-repository').default;
  };

  const dashboard = (revision: number) => {
    const position = { i: widget, x: 0, y: 0, w: 3, h: 3 };
    return {
      version: 1, revision, timeZone: 'America/Sao_Paulo',
      widgets: [{ id: widget, title: 'Total', conditions: [], kind: 'metric', display: 'indicator', operation: 'sum', columnId: amountColumn }],
      layouts: { desktop: [position], tablet: [position] },
    };
  };

  beforeAll(async () => {
    Object.assign(process.env, { DATABASE_URL: url });
    const client = await import('@/db/client-db');
    const { VALUE_CODECS } = await import('@/services/value-codec');
    modules = {
      sqlBatch: client.sqlBatch,
      schedule: (await import('@/controllers/schedule-controller')).default,
      locks: (await import('@/repositories/column-lock-repository')).default,
      pageJson: await import('@/repositories/page-json'),
      dashboards: (await import('@/repositories/page-dashboard-repository')).default,
      variables: (await import('@/repositories/workspace-variable-repository')).default,
      views: (await import('@/repositories/page-view-query-repository')).default,
    };
    const views = {
      [tableView]: { view: 'table' },
      [dashboardView]: { view: 'dashboard', dashboard: dashboard(0) },
    };
    const cell = (page: string, column: string, type: 'date' | 'numeric' | 'select', value: unknown) =>
      ['INSERT INTO page_columns_values (id, page_id, page_column_id, data) VALUES (?, ?, ?, ?)',
        ulid(), page, column, VALUE_CODECS[type].encode(value as never)] as const;
    await client.sqlBatch([
      ['INSERT INTO users (id, email, name) VALUES (?, ?, ?), (?, ?, ?)', owner, `${owner}@x.test`, 'Ana', member, `${member}@x.test`, 'Bia'],
      ['INSERT INTO workspaces (id, name, created_by_user_id) VALUES (?, ?, ?)', workspace, 'WS', owner],
      ['INSERT INTO pages (id, title, owner_id, data) VALUES (?, ?, ?, NULL), (?, ?, ?, ?), (?, ?, ?, NULL), (?, ?, ?, NULL)',
        root, 'Raiz', owner, database, 'Tarefas', owner, JSON.stringify(views), row, 'Gestão de tarefas', owner, other, 'Outra', owner],
      ['INSERT INTO page_edges (id, parent_id, child_id) VALUES (?, ?, ?), (?, ?, ?), (?, ?, ?)',
        ulid(), root, database, ulid(), database, row, ulid(), database, other],
      ['INSERT INTO page_columns (id, name, type, data, parent_id) VALUES (?, ?, ?, NULL, ?), (?, ?, ?, ?, ?), (?, ?, ?, NULL, ?)',
        dateColumn, 'Encerra em', 'date', database,
        colorColumn, 'Status', 'select', JSON.stringify({ options: [{ id: 'a', value: 'Aberta', color: 'blue' }] }), database,
        amountColumn, 'Horas', 'numeric', database],
      ['INSERT INTO pages (id, title, owner_id, data) VALUES (?, ?, ?, ?)', grid, 'Grade', owner, JSON.stringify({ [gridView]: { view: 'grid' } })],
      ['INSERT INTO page_edges (id, parent_id, child_id) VALUES (?, ?, ?)', ulid(), root, grid],
      ...gridRows.flatMap((child, index) => [
        ['INSERT INTO pages (id, title, owner_id) VALUES (?, ?, ?)', child, `Linha ${index}`, owner],
        ['INSERT INTO page_edges (id, parent_id, child_id) VALUES (?, ?, ?)', ulid(), grid, child],
      ]),
      cell(row, dateColumn, 'date', '2026-12-07'),
      cell(row, amountColumn, 'numeric', 3),
      cell(other, amountColumn, 'numeric', 4),
      ['INSERT INTO workspace_members (id, workspace_id, user_id, workspace_member_role_id, page_root_id) VALUES (?, ?, ?, NULL, ?)',
        ulid(), workspace, owner, root],
    ].map(statement => [...statement]), 'execute', { transaction: true });
  });

  it('fixa e refixa uma página na agenda, com e sem propriedade de cor', async () => {
    const { schedule } = modules;
    const pinned = await schedule.pin(workspace, row, owner, { dateColumnId: dateColumn });
    expect(pinned).toMatchObject({ ok: true, data: { pageId: row } });
    const recolored = await schedule.pin(workspace, row, owner, { dateColumnId: dateColumn, colorColumnId: colorColumn });
    expect(recolored.ok).toBe(true);
    const listed = await schedule.list(workspace, owner);
    expect(listed.ok && listed.data.map(pin => pin.pageId)).toEqual([row]);
    expect((await schedule.pin(workspace, row, owner, { dateColumnId: amountColumn })).ok).toBe(false);
  });

  it('salva e remove a lista de quem vê uma view', async () => {
    const { locks } = modules;
    const saved = await locks.saveViewViewers(database, tableView, [member], owner);
    expect((saved?.[tableView] as { viewers?: unknown } | undefined)?.viewers).toEqual({ userIds: [member] });
    const cleared = await locks.saveViewViewers(database, tableView, [], owner);
    expect((cleared?.[tableView] as Record<string, unknown> | undefined)).not.toHaveProperty('viewers');
    expect(await locks.saveViewViewers(database, ulid() as NonEmptyString, [member], owner)).toBeNull();
  });

  it('atualiza o dashboard só com a revisão e o tipo esperados', async () => {
    const { pageJson } = modules;
    const patch = (revision: number) => [{ path: [dashboardView, 'dashboard'], value: dashboard(revision) }];
    expect(await pageJson.updatePageDashboardJson(database, dashboardView, owner, patch(1), 0, 'dashboard')).toBe(true);
    expect(await pageJson.updatePageDashboardJson(database, dashboardView, owner, patch(2), 0, 'dashboard')).toBe(false);
    expect(await pageJson.updatePageDashboardJson(database, dashboardView, owner, patch(2), 1, 'table')).toBe(false);
    expect(await pageJson.updatePageDashboardJson(database, dashboardView, owner, patch(2), 1, 'dashboard')).toBe(true);
  });

  it('calcula um widget do dashboard lendo as células pelos ids', async () => {
    const { dashboards } = modules;
    const result = await dashboards.query(database, dashboardView, owner, {});
    expect(result.revision).toBe(2);
    expect(JSON.stringify(result.widgets[widget])).toContain('7');
  });

  it('escritas com guarda de acesso devolvem o resultado no rqlite', async () => {
    const { locks, variables } = modules;
    const document = await locks.save(database, 'title', [member], owner);
    expect(document).not.toBeNull();
    expect(JSON.stringify(document)).toContain(member);
    expect(await locks.save(database, 'title', [member], member)).toBeNull();
    expect(await variables.set(workspace, owner, 'campus', 'Blumenau')).toBe(true);
    expect(await variables.set(workspace, member, 'campus', 'Videira')).toBe(false);
  });

  it('exclui linhas em massa só quando a seleção confere', async () => {
    const { views } = modules;
    const filters = { version: 2 as const, clauses: [], groupBy: [] };
    const request = { all: true as const, filters, excludedRowIds: [gridRows[0]!], expectedCount: 2 };
    await expect(views.trashGridRows(grid, gridView, owner, { ...request, expectedCount: 3 }))
      .rejects.toMatchObject({ status: 409 });
    const deleted = await views.trashGridRows(grid, gridView, owner, request);
    expect([...deleted].sort()).toEqual([gridRows[1], gridRows[2]].sort());
    const [alive] = await modules.sqlBatch<{ id: string }>([['SELECT id FROM pages WHERE id IN (?, ?, ?) AND deleted_at IS NULL', ...gridRows]], 'query');
    expect((alive ?? []).map(item => item.id)).toEqual([gridRows[0]]);
  });

  it('agrupa uma view com mais de 50 grupos e mantém os totais dos ancestrais', async () => {
    const { sqlBatch, views } = modules;
    const { ensurePageViewRowOrder } = await import('@/repositories/page-view-row-order');
    const { VALUE_CODECS } = await import('@/services/value-codec');
    const groups = ulid(), view = ulid(), text = ulid(), status = ulid(), option = ulid();
    const rows = Array.from({ length: 120 }, () => ulid());
    const filters = (groupBy: string[]) => ({ version: 2, clauses: [], groupBy, passthrough: [] });
    await sqlBatch([
      ['INSERT INTO pages (id, title, owner_id, data) VALUES (?, ?, ?, ?)', groups, 'Grupos', owner,
        JSON.stringify({ [view]: { view: 'table', name: 'Tabela', filters: filters([text]), orderedRows: rows } })],
      ['INSERT INTO page_edges (id, parent_id, child_id) VALUES (?, ?, ?)', ulid(), root, groups],
      ['INSERT INTO page_columns (id, name, type, data, parent_id) VALUES (?, ?, ?, NULL, ?), (?, ?, ?, ?, ?)',
        text, 'Nome', 'text', groups, status, 'Status', 'select', JSON.stringify({ options: [{ id: option, value: 'Aberta', color: 'blue' }] }), groups],
      ...rows.flatMap((child, index) => [
        ['INSERT INTO pages (id, title, owner_id) VALUES (?, ?, ?)', child, `Linha ${index + 1}`, owner],
        ['INSERT INTO page_edges (id, parent_id, child_id) VALUES (?, ?, ?)', ulid(), groups, child],
        ['INSERT INTO page_columns_values (id, page_id, page_column_id, data) VALUES (?, ?, ?, ?), (?, ?, ?, ?)',
          ulid(), child, text, VALUE_CODECS.text.encode(`Grupo ${index + 1}`), ulid(), child, status, VALUE_CODECS.select.encode(option)],
      ]),
    ], 'execute', { transaction: true });
    await ensurePageViewRowOrder(groups, view);

    const first = await views.query(groups, view, owner, {});
    expect(first.groups).toHaveLength(50);
    expect(first.windows.reduce((sum, window) => sum + window.rows.length, 0)).toBe(50);
    const next = await views.query(groups, view, owner, { groupCursor: first.groupsNextCursor ?? null });
    expect(next.groups?.[0]?.label).toBe('Grupo 51');

    await sqlBatch([['UPDATE pages SET data = json_set(data, ?, json(?)) WHERE id = ?', `$."${view}".filters`, JSON.stringify(filters([status, text])), groups]], 'execute');
    const nested = await views.query(groups, view, owner, {});
    expect(nested.groups?.[0]?.total).toBe(120);
    expect(nested.groups?.[0]?.children).toHaveLength(50);
  });

  it('autoriza centenas de páginas e pessoas numa só instrução sem derrubar o rqlite', async () => {
    const schedule = (await import('@/repositories/schedule-repository')).default;
    const flows = (await import('@/repositories/flow-repository')).default;
    const strangers = Array.from({ length: 300 }, () => ulid() as NonEmptyString);
    const readable = await schedule.listReadablePageIds(owner, [row, other, database, ...strangers] as NonEmptyString[]);
    expect([...readable].sort()).toEqual([row, other, database].sort());
    expect(await flows.eligibleAlertRecipients(workspace, database, [member, owner, ...strangers], 'view')).toEqual([owner]);
    expect((await modules.locks.listEligibleEditors(database)).map(person => person.id)).toEqual([owner]);
  });
});
