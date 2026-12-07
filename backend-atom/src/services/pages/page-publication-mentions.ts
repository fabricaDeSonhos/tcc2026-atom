import { PAGE_DOCUMENT_MAX_LENGTH, type DocumentNode } from './page-document-codec.js';
import { PDF_TITLE, readRecursiveConfig, recursiveTable } from './recursive-template.js';
import { formatDatetimeMention, mentionId, parseMentionId, type MentionScope } from '@/services/mentions/template';

const unavailable = 'Menção indisponível';
const tokens = /@\{([^{}]{1,1600})\}/g;
type Resolve = (actor: string, scope: MentionScope, ids: string[]) => Promise<Record<string, string | null>>;

export async function publicPageMentions(
  title: string | null, content: DocumentNode | null, pageId: string, ownerId: string, resolve: Resolve,
) {
  const references = new Map<string, string>();
  const add = (id: string) => {
    const ref = id === PDF_TITLE ? mentionId('pages', pageId, 'title')
      : id.startsWith('pdf:page:columns.') ? mentionId('pages', pageId, id.slice('pdf:page:'.length)) : id;
    if (parseMentionId(ref)) references.set(id, ref);
  };
  const collectText = (text: string) => {
    for (const match of text.matchAll(tokens)) add(match[1]!);
  };
  const visit = (node: DocumentNode) => {
    if (node.type === 'mention' && typeof node.attrs?.id === 'string') add(node.attrs.id);
    if (node.type === 'editableBlock' && node.attrs?.kind === 'tableRecursive') {
      const table = recursiveTable(readRecursiveConfig(node.attrs.recursive));
      for (const row of table.rows) {
        if (row.mode === 'static') row.cells.forEach(({ text }) => collectText(text));
      }
    }
    node.content?.forEach(visit);
  };
  if (title) collectText(title);
  if (content) visit(content);

  const values = new Map<string, string | null>();
  const ids = [...new Set(references.values())];
  for (let i = 0; i < ids.length; i += 100) {
    const batch = await resolve(ownerId, { pageId }, ids.slice(i, i + 100));
    for (const [id, value] of Object.entries(batch)) values.set(id, value);
  }
  let remaining = PAGE_DOCUMENT_MAX_LENGTH;
  const label = (id: string) => {
    const text = formatDatetimeMention(id) ?? values.get(references.get(id) ?? '');
    if (text == null || text.length > remaining) return unavailable;
    remaining -= text.length;
    return text;
  };
  const displayText = (text: string) => text.replace(tokens, (_token, id: string) => label(id));
  return { label, displayText, title: title === null ? null : displayText(title) };
}
