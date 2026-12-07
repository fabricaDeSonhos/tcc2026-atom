import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import * as Y from 'yjs';

import { decodePageDocument, type DocumentNode } from './page-document-codec.js';
import { readLinkCard } from './page-link-card.js';
import { normalizeRecursiveTable, readRecursiveConfig, recursiveTable, recursiveToken, type RecursiveTable } from './recursive-template.js';

export const BODY_FRAGMENT = 'body';
export const TABLE_FRAGMENT_PREFIX = 'table:';
const bodyTypes = new Set(['blockRow', 'blockColumn', 'editableBlock', 'paragraph', 'text', 'heading',
  'bulletList', 'orderedList', 'listItem', 'taskList', 'taskItem', 'blockquote', 'codeBlock',
  'horizontalRule', 'hardBreak', 'callout', 'inlineMath', 'blockMath', 'mention', 'linkCard']);
const inlineTypes = new Set(['text', 'hardBreak', 'inlineMath', 'mention']);
const marks = new Set(['bold', 'italic', 'strike', 'code', 'underline', 'link', 'textStyle', 'highlight']);

export function collaborationEnabled(pageId: string): boolean {
  const pages = (process.env.CUBS_COLLABORATION_PAGE_IDS ?? '').trim();
  return pages === '*' || pages.split(',').some(id => id.trim() === pageId);
}

function xmlNodes(nodes: DocumentNode[]): Array<Y.XmlElement | Y.XmlText> {
  const result: Array<Y.XmlElement | Y.XmlText> = [];
  let text: Y.XmlText | undefined;
  const delta: Array<{ insert: string; attributes: Record<string, unknown> }> = [];
  const flush = () => {
    if (text) text.applyDelta(delta.splice(0));
    text = undefined;
  };
  for (const node of nodes) {
    if (node.type === 'text') {
      if (!node.text) continue;
      if (!text) { text = new Y.XmlText(); result.push(text); }
      delta.push({ insert: node.text, attributes: Object.fromEntries((node.marks ?? []).map(mark => [mark.type, mark.attrs ?? {}])) });
      continue;
    }
    flush();
    const element = new Y.XmlElement(node.type);
    // y-prosemirror uses structured attributes at runtime. Y.XmlElement defaults to string attributes in its types.
    for (const [key, value] of Object.entries(node.attrs ?? {})) if (value != null) element.setAttribute(key, value as string);
    const children = node.text ? [{ type: 'text', text: node.text }] : node.content ?? [];
    element.insert(0, xmlNodes(children));
    result.push(element);
  }
  flush();
  return result;
}

function jsonNodes(xml: Y.XmlFragment, depth = 0, count = { value: 0 }): DocumentNode[] {
  if (depth > 64) throw new Error('Invalid document depth');
  return xml.toArray().flatMap((node): DocumentNode[] => {
    if (++count.value > 10000) throw new Error('Invalid document size');
    if (node instanceof Y.XmlText) {
      return (node.toDelta() as Array<{ insert: unknown; attributes?: Record<string, Record<string, unknown>> }>).map(part => {
        if (typeof part.insert !== 'string' || ++count.value > 10000) throw new Error('Invalid text');
        const marks = Object.entries(part.attributes ?? {}).map(([key, attrs]) => ({ type: key.split('--')[0]!, attrs }));
        return { type: 'text', text: part.insert, ...(marks.length && { marks }) };
      });
    }
    if (!(node instanceof Y.XmlElement)) throw new Error('Invalid XML node');
    const attrs = node.getAttributes();
    const content = jsonNodes(node, depth + 1, count);
    return [{ type: node.nodeName, ...(Object.keys(attrs).length && { attrs }), ...(content.length && { content }) }];
  });
}

function* tableBlocks(nodes: DocumentNode[]): Iterable<DocumentNode & { attrs: Record<string, unknown> & { id: string } }> {
  for (const node of nodes) {
    if (node.type === 'editableBlock' && node.attrs?.kind === 'tableRecursive') {
      const id = node.attrs.id;
      if (typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id)) throw new Error('Invalid table ID');
      yield node as DocumentNode & { attrs: Record<string, unknown> & { id: string } };
    }
    if (node.content) yield* tableBlocks(node.content);
  }
}

function tableNodes(table: RecursiveTable): DocumentNode[] {
  const paragraphs = (text: string): DocumentNode[] => text.split('\n').map(line => {
    const content: DocumentNode[] = [];
    let offset = 0;
    for (const match of line.matchAll(/@\{([^{}]{1,1600})\}/g)) {
      if (match.index > offset) content.push({ type: 'text', text: line.slice(offset, match.index) });
      content.push({ type: 'mention', attrs: { id: match[1], mentionSuggestionChar: '@' } });
      offset = match.index + match[0].length;
    }
    if (offset < line.length) content.push({ type: 'text', text: line.slice(offset) });
    return { type: 'paragraph', content };
  });
  return [{ type: 'table', content: table.rows.map(row => ({
    type: 'tableRow', attrs: { id: row.id, mode: row.mode }, content: row.cells.map(cell => ({
      type: cell.header ? 'tableHeader' : 'tableCell',
      attrs: { id: cell.id, colspan: cell.colSpan, rowspan: cell.rowSpan, horizontalAlign: cell.horizontalAlign ?? 'left', verticalAlign: cell.verticalAlign ?? 'top' },
      content: paragraphs(cell.text),
    })),
  })) }];
}

function cellText(node: DocumentNode): string {
  if (node.type === 'text') return node.text ?? '';
  if (node.type === 'mention' && typeof node.attrs?.id === 'string') return recursiveToken(node.attrs.id);
  if (node.type === 'hardBreak') return '\n';
  if (!['tableCell', 'tableHeader', 'paragraph'].includes(node.type)) throw new Error('Invalid table content');
  return (node.content ?? []).map(cellText).join(node.type === 'paragraph' ? '' : '\n');
}

function readTable(fragment: Y.XmlFragment): RecursiveTable {
  const [table, ...rest] = jsonNodes(fragment);
  const source = table?.content ?? [];
  if (table?.type !== 'table' || rest.length || !source.length || source.length > 60) throw new Error('Invalid table');
  const occupied = source.map(() => new Set<number>());
  const ids = new Set<string>();
  const cellTypes = new Set(['tableCell', 'tableHeader']);
  const takeId = (id: unknown): string => {
    if (typeof id !== 'string' || !id || id.length > 128 || ids.has(id)) throw new Error('Invalid table identity');
    ids.add(id);
    return id;
  };
  let columns = 0;
  const rows = source.map((row, index): RecursiveTable['rows'][number] => {
    if (row.type !== 'tableRow') throw new Error('Invalid table row');
    const id = takeId(row.attrs?.id);
    const mode = row.attrs?.mode === 'repeat' ? 'repeat' : 'static';
    let column = 0;
    const cells = (row.content ?? []).map((cell): RecursiveTable['rows'][number]['cells'][number] => {
      if (!cellTypes.has(cell.type) || !cell.content?.length || cell.content.some(paragraph => paragraph.type !== 'paragraph')) throw new Error('Invalid table cell');
      while (occupied[index]!.has(column)) column++;
      const colSpan = Number(cell.attrs?.colspan ?? 1);
      const rowSpan = Number(cell.attrs?.rowspan ?? 1);
      if (!Number.isInteger(colSpan) || colSpan < 1 || column + colSpan > 40 || !Number.isInteger(rowSpan) || rowSpan < 1 || index + rowSpan > source.length) throw new Error('Invalid cell spans');
      for (let y = index; y < index + rowSpan; y++) {
        if ((source[y]?.attrs?.mode ?? 'static') !== mode) throw new Error('Span crosses row contexts');
        for (let x = column; x < column + colSpan; x++) {
          if (occupied[y]!.has(x)) throw new Error('Overlapping cells');
          occupied[y]!.add(x);
        }
      }
      const text = cellText(cell);
      if (text.length > 4000) throw new Error('Table cell exceeds size limit');
      const result = { id: takeId(cell.attrs?.id), column, text, colSpan, rowSpan, header: cell.type === 'tableHeader',
        horizontalAlign: cell.attrs?.horizontalAlign, verticalAlign: cell.attrs?.verticalAlign };
      column += colSpan;
      columns = Math.max(columns, column);
      return result as RecursiveTable['rows'][number]['cells'][number];
    });
    return { id, mode, cells };
  });
  const normalized = normalizeRecursiveTable({ columns, rows });
  if (!normalized || occupied.some(row => row.size !== columns)) throw new Error('Invalid table grid');
  return normalized;
}

function pageContent(content: DocumentNode[]): DocumentNode[] {
  const id = () => ({ id: randomUUID() });
  const wrap = (nodes: DocumentNode[]): DocumentNode => ({ type: 'blockRow', attrs: id(), content: [{
    type: 'blockColumn', attrs: { ...id(), span: 100 }, content: [{ type: 'editableBlock', attrs: { ...id(), kind: 'richText', indent: 0 }, content: nodes }],
  }] });
  const source = content.length ? content : [{ type: 'paragraph' }];
  return source.map(node => node.type === 'blockRow' ? node : wrap([node]));
}

function readBody(doc: Y.Doc): DocumentNode[] {
  const content = jsonNodes(doc.getXmlFragment(BODY_FRAGMENT));
  const ids = new Set<string>();
  const visit = (node: DocumentNode, parent: string) => {
    const children = node.content ?? [];
    const identity = node.type === 'blockRow' || node.type === 'blockColumn' || node.type === 'editableBlock';
    if (!bodyTypes.has(node.type) || node.marks?.some(mark => !marks.has(mark.type))) throw new Error('Invalid editor schema');
    const layout = parent === 'doc' ? ['blockRow'] : parent === 'blockRow' ? ['blockColumn'] : parent === 'blockColumn' ? ['editableBlock', 'blockRow'] : null;
    if ((layout && !layout.includes(node.type)) || (identity && !layout) || (node.type === 'blockRow' && children.length > 4)) throw new Error('Invalid block layout');
    if (identity) {
      const id = node.attrs?.id;
      if (!children.length || typeof id !== 'string' || !/^[\w-]{1,128}$/.test(id) || ids.has(id)) throw new Error('Invalid block identity');
      ids.add(id);
    }
    if (['paragraph', 'heading', 'callout'].includes(node.type) && children.some(child => !inlineTypes.has(child.type))) throw new Error('Invalid inline content');
    const allowed = node.type === 'bulletList' || node.type === 'orderedList' ? ['listItem'] : node.type === 'taskList' ? ['taskItem'] : null;
    if (allowed && (!children.length || children.some(child => !allowed.includes(child.type)))) throw new Error('Invalid list');
    if (['listItem', 'taskItem'].includes(node.type) && children[0]?.type !== 'paragraph') throw new Error('Invalid list item');
    if (node.type === 'codeBlock' && children.some(child => child.type !== 'text')) throw new Error('Invalid code block');
    if (node.type === 'linkCard' && (parent !== 'editableBlock' || children.length || !readLinkCard(node.attrs ?? {}))) throw new Error('Invalid link card');
    if (['text', 'hardBreak', 'inlineMath', 'mention', 'horizontalRule', 'blockMath'].includes(node.type) && children.length) throw new Error('Unexpected child node');
    for (const child of children) visit(child, node.type);
  };
  if (!content.length) throw new Error('Empty block layout');
  for (const node of content) visit(node, 'doc');
  return content;
}

export function initializeCollaboration(doc: Y.Doc, content: unknown): void {
  const body = pageContent(content ? decodePageDocument(content).content ?? [] : []);
  const ids = new Set<string>();
  const assignIds = (nodes: DocumentNode[]) => {
    for (const node of nodes) {
      if (['blockRow', 'blockColumn', 'editableBlock'].includes(node.type)) {
        const id = node.attrs?.id;
        const unique = typeof id === 'string' && /^[\w-]{1,128}$/.test(id) && !ids.has(id) ? id : randomUUID();
        ids.add(unique);
        node.attrs = { ...node.attrs, id: unique };
      }
      if (node.content) assignIds(node.content);
    }
  };
  assignIds(body);
  doc.getXmlFragment(BODY_FRAGMENT).insert(0, xmlNodes(body));
  initializeTables(doc, body);
}

function initializeTables(doc: Y.Doc, body: DocumentNode[]): void {
  for (const block of tableBlocks(body)) {
    const field = doc.getXmlFragment(TABLE_FRAGMENT_PREFIX + block.attrs.id);
    if (!field.length) field.insert(0, xmlNodes(tableNodes(recursiveTable(readRecursiveConfig(block.attrs.recursive)))));
  }
}

export function projectCollaborativeDocument(doc: Y.Doc): DocumentNode {
  const body = readBody(doc);
  for (const block of tableBlocks(body)) {
    const table = readTable(doc.getXmlFragment(TABLE_FRAGMENT_PREFIX + block.attrs.id));
    block.attrs.recursive = { ...readRecursiveConfig(block.attrs.recursive), table };
  }
  return { type: 'doc', content: body };
}

export function applyDocumentUpdate(doc: Y.Doc, update: Uint8Array, fragment: string, structural: boolean, tableVersion?: number): void {
  const body = readBody(doc);
  const versions = doc.getMap<number>('table-versions');
  const tables = new Map([...tableBlocks(body)].map(block => [TABLE_FRAGMENT_PREFIX + block.attrs.id, block]));
  if (fragment !== BODY_FRAGMENT && (!tables.has(fragment) || (versions.get(fragment) ?? 0) !== tableVersion)) throw new TableChanged();
  const before = new Map([...doc.share.keys()].filter(key => key.startsWith(TABLE_FRAGMENT_PREFIX)).map(key => [key, jsonNodes(doc.getXmlFragment(key))]));
  const priorVersions = versions.toJSON();
  Y.applyUpdate(doc, update);
  if (doc.store.pendingStructs || doc.store.pendingDs || !isDeepStrictEqual(versions.toJSON(), priorVersions)) throw new Error('Invalid update dependencies');
  const nextBody = readBody(doc);
  const nextTables = new Map([...tableBlocks(nextBody)].map(block => [TABLE_FRAGMENT_PREFIX + block.attrs.id, block]));
  if (fragment !== BODY_FRAGMENT) {
    const withoutConfig = (nodes: DocumentNode[]) => nodes.map(({ attrs, content, ...node }): DocumentNode => ({ ...node,
      ...(attrs && { attrs: attrs.id === tables.get(fragment)?.attrs.id ? { ...attrs, recursive: null } : attrs }),
      ...(content && { content: withoutConfig(content) }),
    }));
    if (!isDeepStrictEqual(structural ? withoutConfig(body) : body, structural ? withoutConfig(nextBody) : nextBody)) throw new Error('Invalid table update scope');
  }
  for (const key of doc.share.keys()) {
    if (key === BODY_FRAGMENT || key === 'table-versions') continue;
    if (!key.startsWith(TABLE_FRAGMENT_PREFIX) || (!before.has(key) && !nextTables.has(key))) throw new Error('Invalid document fragment');
    const after = jsonNodes(doc.getXmlFragment(key));
    const previous = before.get(key);
    if (key !== fragment && (!previous || !isDeepStrictEqual(previous, after))) throw new Error('Invalid update scope');
    if (key === fragment && !structural) {
      if (!isDeepStrictEqual(tableShape(previous), tableShape(after))) throw new TableChanged();
    }
  }
  for (const [key, block] of nextTables) {
    if (key === fragment && structural) continue;
    const previous = tables.get(key);
    if (previous && !isDeepStrictEqual(previous.attrs.recursive, block.attrs.recursive)) throw new TableChanged();
  }
  initializeTables(doc, nextBody);
  if (structural && fragment !== BODY_FRAGMENT) versions.set(fragment, (tableVersion ?? 0) + 1);
}

export class TableChanged extends Error {}

function tableShape(nodes: DocumentNode[] | undefined): unknown {
  return nodes?.map(node => {
    if (node.type === 'tableCell' || node.type === 'tableHeader') {
      const attrs = node.attrs;
      return { type: node.type, id: attrs?.id, colspan: attrs?.colspan ?? 1, rowspan: attrs?.rowspan ?? 1,
        horizontalAlign: attrs?.horizontalAlign ?? 'left', verticalAlign: attrs?.verticalAlign ?? 'top', colwidth: attrs?.colwidth ?? null };
    }
    return { type: node.type, id: node.attrs?.id, mode: node.attrs?.mode, content: tableShape(node.content) };
  });
}
