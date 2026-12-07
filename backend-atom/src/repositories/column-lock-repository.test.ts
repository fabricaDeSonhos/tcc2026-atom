import { beforeEach, describe, expect, it, vi } from 'vitest';

const doubles = vi.hoisted(() => ({ sqlRaw: vi.fn() }));

vi.mock('@models/index', () => ({ default: { sqlRaw: doubles.sqlRaw } }));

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
    expect(permissionProbe.text).toContain('SELECT ? AS id WHERE');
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
  beforeEach(() => doubles.sqlRaw.mockReset());

  it('grava a allowlist dentro do snapshot da view com guard lock_columns', async () => {
    doubles.sqlRaw.mockResolvedValueOnce([{ data: { V: { view: 'table', viewers: { userIds: ['A'] } } } }]);
    const viewId = '01K00000000000000000000003';

    await new ColumnLockStore().saveViewViewers('01K00000000000000000000002', viewId, ['01K00000000000000000000001'], '01K00000000000000000000001');

    const statement = doubles.sqlRaw.mock.calls[0]?.[0] as SqlStatement;
    expect(statement.text).toContain('cubs_json_set');
    expect(statement.values[0]).toBe(`$."${viewId}".viewers`);
    expect(statement.values).toContain('lock_columns');
  });

  it('remove a chave quando a lista fica vazia', async () => {
    doubles.sqlRaw.mockResolvedValueOnce([]);

    await expect(new ColumnLockStore().saveViewViewers('01K00000000000000000000002', '01K00000000000000000000003', [], '01K00000000000000000000001'))
      .resolves.toBeNull();
    expect((doubles.sqlRaw.mock.calls[0]?.[0] as SqlStatement).text).toContain('cubs_json_remove');
  });
});
