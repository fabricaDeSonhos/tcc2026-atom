import { expect, it, vi } from 'vitest';
import { publicPageMentions } from './page-publication-mentions.js';
import { PagePublicationService } from './page-publication-service.js';
import { mentionId, mentionToken } from '@/services/mentions/template';
import type { DocumentNode } from './page-document-codec.js';

const mocks = vi.hoisted(() => ({ sqlBatch: vi.fn(), resolve: vi.fn() }));

vi.mock('@/db/client-db', () => ({
  default: vi.fn(),
  rqlite: vi.fn(),
  sqlBatch: mocks.sqlBatch,
  requirePreviousWrite: ['/* cubs:require-write */'],
  isoTimestamp: (value: string) => value.replace(' ', 'T') + 'Z',
  sqlTimestamp: (value: Date) => value.toISOString().replace('T', ' ').slice(0, 19),
  WriteConflict: class extends Error {},
}));
vi.mock('@/repositories/mention-repository', () => ({ default: { resolve: mocks.resolve } }));
vi.mock('@/services/forms/form-service', () => ({ default: {}, FormError: Error }));

it('resolves the title and document references as the owner and retains the unreadable fallback', async () => {
  const pageId = '01M00000000000000000000001';
  const owner = '01M00000000000000000000002';
  const date = mentionId('pages', pageId, 'columns.01M00000000000000000000003');
  const denied = mentionId('workspace', '01M00000000000000000000004', 'name');
  const time = '2026-11-14T15:04:59.123Z';
  const doc: DocumentNode = { type: 'doc', content: [
    { type: 'mention', attrs: { id: date } },
    { type: 'mention', attrs: { id: denied, label: 'Untrusted label' } },
    { type: 'mention', attrs: { id: time } },
  ] };
  const resolve = vi.fn(async () => ({ [date]: '14/11/2026', [denied]: null }));
  const result = await publicPageMentions(`Evento ${mentionToken(date)}`, doc, pageId, owner, resolve);
  expect(resolve).toHaveBeenCalledExactlyOnceWith(owner, { pageId }, [date, denied]);
  expect(result.title).toBe('Evento 14/11/2026');
  expect(result.label(date)).toBe('14/11/2026');
  expect(result.label(denied)).toBe('Menção indisponível');
  expect(result.label(time)).toBe('14/11/2026 às 12:04');
});

it('updates the public snapshot with formatted mention labels and omits the source ids', async () => {
  const pageId = '01M00000000000000000000001';
  const owner = '01M00000000000000000000002';
  const date = mentionId('pages', pageId, 'columns.01M00000000000000000000003');
  const title = `Evento ${mentionToken(date)}`;
  const document = { type: 'doc', content: [{ type: 'paragraph', content: [{
    type: 'mention', attrs: { id: date }, marks: [{ type: 'bold' }],
  }] }] };
  const metadata = { id: 'publication', page_id: pageId, token_hash: 'hash', key_hint: 'hint', encrypted_key: null,
    version: 2, updated_at: '2026-11-14 15:04:59', revoked_at: null };
  mocks.sqlBatch.mockImplementation(async (statements: unknown[][], mode: string) => {
    const sql = String(statements[0]?.[0]);
    if (mode === 'request') return [true, true, true, [metadata]];
    if (sql.startsWith('SELECT owner_id FROM pages')) return [[{ owner_id: owner }]];
    if (sql.includes('FROM page_publications WHERE page_id')) return [[{ id: 'publication', version: 1, token_hash: 'hash', revoked_at: null }]];
    if (sql.includes('LEFT JOIN page_blocks')) return [[{ owner_id: owner, title, data: null, content: JSON.stringify(document), revision: 2 }]];
    throw new Error('Unexpected SQL: ' + sql);
  });
  mocks.resolve.mockResolvedValue({ [date]: '14/11/2026' });

  await new PagePublicationService().publish(pageId, owner, 'update');
  const write = mocks.sqlBatch.mock.calls.find(([, mode]) => mode === 'request')?.[0][0] as unknown[];
  expect(String(write[0])).toMatch(/^UPDATE page_publications SET revoked_at = NULL, snapshot = \?, version = version \+ 1/);
  expect(JSON.parse(write[1] as string)).toEqual({ title: 'Evento 14/11/2026', forms: {}, content: {
    type: 'doc', content: [{ type: 'paragraph', content: [{
      type: 'mention', attrs: { label: '14/11/2026' }, marks: [{ type: 'bold' }],
    }] }],
  } });
});
