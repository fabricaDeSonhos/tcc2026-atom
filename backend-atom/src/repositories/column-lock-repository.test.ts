import { beforeEach, describe, expect, it, vi } from 'vitest';

const doubles = vi.hoisted(() => ({ sqlRaw: vi.fn(), sqlWriteThenRead: vi.fn() }));

vi.mock('@models/index', () => ({ default: { sqlRaw: doubles.sqlRaw, sqlWriteThenRead: doubles.sqlWriteThenRead } }));

import { ColumnLockStore } from './column-lock-repository.js';

describe('ColumnLockStore.listEligibleEditors', () => {
  beforeEach(() => doubles.sqlRaw.mockReset());

  it('lista quem pode atualizar sem exigir edit_subpages novamente', async () => {
    doubles.sqlRaw
      .mockResolvedValueOnce([{
        id: '01K00000000000000000000001',
        name: 'Editor',
        email: 'editor@example.com',
      }])
      .mockResolvedValueOnce([{ id: '01K00000000000000000000001' }]);

    const store = new ColumnLockStore();
    const result = await store.listEligibleEditors('01K00000000000000000000002');

    expect(result).toHaveLength(1);
    const permissionProbe = doubles.sqlRaw.mock.calls[1]?.[0] as SqlStatement;
    expect(permissionProbe.text).toContain('FROM json_each(?) candidate WHERE');
    expect(permissionProbe.text).not.toContain('UNION ALL');
    expect(permissionProbe.values[0]).toBe(JSON.stringify(['01K00000000000000000000001']));
    expect(permissionProbe.values).toContain('update');
    expect(permissionProbe.values).not.toContain('edit_subpages');
  });
});

describe('ColumnLockStore.listEligibleViewers', () => {
  beforeEach(() => doubles.sqlRaw.mockReset());

  it('usa a permissão de leitura da página', async () => {
    doubles.sqlRaw
      .mockResolvedValueOnce([{ id: '01K00000000000000000000001', name: null, email: 'reader@example.com' }])
      .mockResolvedValueOnce([{ id: '01K00000000000000000000001' }]);

    const result = await new ColumnLockStore().listEligibleViewers('01K00000000000000000000002');

    expect(result).toEqual([{ id: '01K00000000000000000000001', name: null, email: 'reader@example.com' }]);
    const probe = doubles.sqlRaw.mock.calls[1]?.[0] as SqlStatement;
    expect(probe.values).toContain('read');
    expect(probe.values).toContain('view');
    expect(probe.values).not.toContain('update');
  });
});

describe('ColumnLockStore.saveViewViewers', () => {
  beforeEach(() => doubles.sqlWriteThenRead.mockReset());

  it('grava a allowlist dentro do snapshot da view com guard lock_columns', async () => {
    doubles.sqlWriteThenRead.mockResolvedValueOnce([{ data: { V: { view: 'table', viewers: { userIds: ['A'] } } } }]);
    const viewId = '01K00000000000000000000003';

    await new ColumnLockStore().saveViewViewers('01K00000000000000000000002', viewId, ['01K00000000000000000000001'], '01K00000000000000000000001');

    const [statement, read] = doubles.sqlWriteThenRead.mock.calls[0] as [SqlStatement, SqlStatement];
    expect(statement.text).toContain('json_set(');
    expect(statement.text).not.toMatch(/RETURNING|cubs_json|::/);
    expect(statement.values[0]).toBe(`$."${viewId}".viewers`);
    expect(statement.values).toContain('lock_columns');
    expect(read.text).toContain('changes() > 0');
  });

  it('remove a chave quando a lista fica vazia', async () => {
    doubles.sqlWriteThenRead.mockResolvedValueOnce([]);

    await expect(new ColumnLockStore().saveViewViewers('01K00000000000000000000002', '01K00000000000000000000003', [], '01K00000000000000000000001'))
      .resolves.toBeNull();
    expect((doubles.sqlWriteThenRead.mock.calls[0]?.[0] as SqlStatement).text).toContain('json_remove(');
  });
});
