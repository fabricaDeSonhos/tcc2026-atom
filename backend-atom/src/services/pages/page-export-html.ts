import katex from 'katex';
import hljs from 'highlight.js';
import type { DocumentNode } from './page-document-codec.js';
import { readLinkCard } from './page-link-card.js';
import { escapeExportHtml as esc, readRecursiveConfig, recursiveCalendarHtml, recursiveTableHtml, RECURSIVE_CSS, type RecursiveRow } from './recursive-template.js';

const PDF_FONT_SIZE_ADJUSTMENTS = { small: -3, medium: 0, large: 3 } as const;
const DEFAULT_PDF_MENTION_COLOR = '#8150bd';

type PagePdfFontSize = keyof typeof PDF_FONT_SIZE_ADJUSTMENTS;

export interface PagePdfRenderOptions {
  marginMm?: number;
  fontSize?: PagePdfFontSize;
  mentionColor?: string;
}

export function isPagePdfFontSize(value: unknown): value is PagePdfFontSize {
  return typeof value === 'string' && Object.hasOwn(PDF_FONT_SIZE_ADJUSTMENTS, value);
}

export function isPdfMentionColor(value: unknown): value is string {
  if (typeof value !== 'string' || value.length > 64) return false;
  // The branding palette resolves to an opaque hex or OKLCH color.
  return /^(?:#[a-f\d]{3}(?:[a-f\d]{3})?|oklch\((?:\d*\.\d+|\d+)%?\s+(?:\d*\.\d+|\d+)%?\s+(?:\d*\.\d+|\d+)\))$/i.test(value);
}

const PAGE_EXPORT_CSS = `
*{box-sizing:border-box}
html{color-scheme:light}
body{margin:0;color:#25232b;background:white;font:calc(14px + var(--pdf-font-adjustment))/1.65 "Noto Sans",Arial,sans-serif;-webkit-print-color-adjust:exact;print-color-adjust:exact}
h1.page-title{font-size:calc(32px + var(--pdf-font-adjustment));line-height:1.2;margin:0 0 28px;overflow-wrap:anywhere}
p{margin:.2rem 0;min-height:1.65em}
h1,h2,h3{font-weight:700;letter-spacing:-.025em;line-height:1.2;margin:.65rem 0 .3rem;break-after:avoid}
h1{font-size:calc(30px + var(--pdf-font-adjustment))}
h2{font-size:calc(24px + var(--pdf-font-adjustment))}
h3{font-size:calc(18px + var(--pdf-font-adjustment))}
.block-row{display:flex;gap:20px;align-items:flex-start;margin:8px 0}
.block-column{min-width:0;flex-shrink:1}
.editor-block{min-width:0;overflow-wrap:anywhere}
.mention{border-radius:999px;background:color-mix(in oklab,currentColor 10%,transparent);padding:2px 10px;color:var(--pdf-mention-color)}
ul,ol{margin:.2rem 0;padding-left:1.45rem}
li{margin:.12rem 0}
li>p{margin:0}
.task-list{list-style:none;padding:0}
.task-item{display:flex;align-items:flex-start;gap:8px}
.task-check{position:relative;display:inline-block;width:17px;height:17px;flex:none;margin-top:3px;border:2px solid #c7c7c7;border-radius:50%}
.task-item[data-checked="true"]>.task-check{border-color:#8150bd;background:#8150bd}
.task-item[data-checked="true"]>.task-check::after{content:"";position:absolute;left:4px;top:1px;width:4px;height:8px;border:solid white;border-width:0 2px 2px 0;transform:rotate(45deg)}
.task-item>div{min-width:0}
a{color:#8150bd;text-decoration:underline}
code{border-radius:4px;background:#f4f2f7;padding:2px 4px;font:calc(12px + var(--pdf-font-adjustment))/1.6 monospace}
pre{margin:.35rem 0;padding:14px;border:1px solid #ddd;border-radius:10px;background:#f8f7fa;white-space:pre-wrap;overflow-wrap:anywhere}
pre code{padding:0;background:none;white-space:pre-wrap}
blockquote{border-left:3px solid #ddd;padding-left:14px;margin:10px 0;color:#666}
.callout,.math-block{border-radius:10px;padding:12px;background:#f7f3fc}
.math-block{text-align:center}
.image-block img{max-width:100%;height:auto;border-radius:10px}
.image-block{margin:.35rem 0}
.image-block figcaption{font-size:calc(12px + var(--pdf-font-adjustment));color:#666}
hr{border:0;border-top:1px solid #ddd;margin:20px 0}
img{break-inside:avoid}
${RECURSIVE_CSS}
`;

const PRINT_COLORS: Record<string, string> = { purple: '#8150bd', blue: '#3480cc', green: '#279464', red: '#d14262', pink: '#c34b95', orange: '#c57728', yellow: '#a07112', grey: '#606060' };
/** Resolve the editor's semantic tokens without importing its live light/dark stylesheet. */
function color(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const resolved = value.replace(/var\(--p-(purple|blue|green|red|pink|orange|yellow|grey)\)/g, (_token, name: string) => PRINT_COLORS[name]!);
  if (/^(?:#[0-9a-f]{3,8}|rgba?\([\d.,%/\s+-]+\)|hsla?\([\d.,%/\s+-]+\)|[a-z]{1,20})$/i.test(resolved)) return resolved;
  const mix = /^color-mix\(in oklab,\s*#[0-9a-f]{6}\s+(\d+(?:\.\d+)?)%,\s*transparent\)$/i.exec(resolved);
  return mix && Number(mix[1]) <= 100 ? resolved : null;
}
function safeLink(value: unknown): string | null {
  return typeof value === 'string' && /^(https?:|mailto:)/i.test(value) ? value : null;
}
function textAlignment(value: unknown): string {
  return value === 'left' || value === 'center' || value === 'right' || value === 'justify'
    ? ` style="text-align:${value}"` : '';
}
export function pageExportBody(document: DocumentNode, input: {
  title: string;
  rows?: RecursiveRow[];
  relationRows?: Record<string, RecursiveRow[]>;
  resolve: (text: string) => string;
  includePageTitle?: boolean;
  styleMentions?: boolean;
}): string {
  const text = (value: unknown) => esc(input.resolve(String(value ?? '')));
  const marked = (node: DocumentNode, initial: string): string => {
    let html = initial;
    for (const mark of node.marks ?? []) {
      const tag = ({ bold: 'strong', italic: 'em', strike: 's', underline: 'u', code: 'code' } as Record<string, string>)[mark.type];
      if (tag) html = `<${tag}>${html}</${tag}>`;
      if (mark.type === 'link') { const href = safeLink(mark.attrs?.href); if (href) html = `<a href="${esc(href)}">${html}</a>`; }
      const foreground = mark.type === 'textStyle' ? color(mark.attrs?.color) : null;
      if (foreground) html = `<span style="color:${foreground}">${html}</span>`;
      if (mark.type === 'highlight') html = `<mark style="background:${color(mark.attrs?.color) ?? '#fff2ac'}">${html}</mark>`;
    }
    return html;
  };
  const render = (node: DocumentNode): string => {
    const attrs = node.attrs ?? {}, content = () => (node.content ?? []).map(render).join('');
    if (node.type === 'text') return marked(node, text(node.text));
    switch (node.type) {
      case 'doc': return content();
      case 'blockRow': return `<div class="block-row">${content()}</div>`;
      case 'blockColumn': return `<div class="block-column" style="flex-basis:${Math.max(1, Math.min(100, Number(attrs.span) || 100))}%">${content()}</div>`;
      case 'editableBlock': {
        if (attrs.kind === 'formSubmit') return '';
        const config = readRecursiveConfig(attrs.recursive);
        const rows = config.relationColumnId ? input.relationRows?.[config.relationColumnId] ?? [] : [];
        if (attrs.kind === 'tableRecursive') return recursiveTableHtml(config, rows, (id) => input.resolve(`@{${id}}`));
        if (attrs.kind === 'calendarRecursive') return recursiveCalendarHtml(config, rows, (id) => input.resolve(`@{${id}}`));
        return `<section class="editor-block" style="padding-left:${Math.min(3, Math.max(0, Number(attrs.indent) || 0)) * 20}px">${content()}</section>`;
      }
      case 'paragraph': return `<p${textAlignment(attrs.textAlign)}>${content() || '<br>'}</p>`;
      case 'heading': { const level = Math.min(3, Math.max(1, Number(attrs.level) || 1)); return `<h${level}${textAlignment(attrs.textAlign)}>${content()}</h${level}>`; }
      case 'hardBreak': return '<br>';
      case 'horizontalRule': return '<hr>';
      case 'bulletList': return `<ul>${content()}</ul>`;
      case 'orderedList': return `<ol start="${Math.max(1, Number(attrs.start) || 1)}">${content()}</ol>`;
      case 'listItem': return `<li>${content()}</li>`;
      case 'taskList': return `<ul class="task-list">${content()}</ul>`;
      case 'taskItem': return `<li class="task-item" data-checked="${attrs.checked === true}"><span class="task-check" aria-hidden="true"></span><div>${content()}</div></li>`;
      case 'blockquote': return `<blockquote>${content()}</blockquote>`;
      case 'callout': return `<aside class="callout">${content()}</aside>`;
      case 'codeBlock': {
        const raw = (node.content ?? []).map((part) => input.resolve(part.text ?? '')).join('');
        const language = typeof attrs.language === 'string' && hljs.getLanguage(attrs.language) ? attrs.language : null;
        return `<pre><code>${language ? hljs.highlight(raw, { language }).value : esc(raw)}</code></pre>`;
      }
      case 'mention': {
        const label = text(`@{${String(attrs.id ?? '')}}`);
        if (input.styleMentions === false) return marked(node, label);
        const foreground = color(node.marks?.find((mark) => mark.type === 'textStyle')?.attrs?.color);
        return marked(node, `<span class="mention"${foreground ? ` style="color:${foreground}"` : ''}>${label}</span>`);
      }
      case 'inlineMath': case 'blockMath': {
        const displayMode = node.type === 'blockMath';
        const html = `<${displayMode ? 'div' : 'span'} class="${displayMode ? 'math-block' : 'math-inline'}">${katex.renderToString(String(attrs.latex ?? ''), { displayMode, throwOnError: false, trust: false, maxExpand: 1000, output: 'html' })}</${displayMode ? 'div' : 'span'}>`;
        return displayMode ? html : marked(node, html);
      }
      case 'linkCard': {
        const link = readLinkCard(attrs);
        if (!link) return '';
        return `<a class="link-card" href="${esc(link.href)}"><strong>${esc(link.title || link.host)}</strong><small>${esc(link.href)}</small></a>`;
      }
      default: return content();
    }
  };
  return `${input.includePageTitle === false ? '' : `<h1 class="page-title">${text(input.title)}</h1>`}${render(document)}`;
}
export function pageExportHtml(body: string, assets = '', options: PagePdfRenderOptions = {}): string {
  const { marginMm = 16, fontSize = 'medium', mentionColor } = options;
  const fontAdjustment = PDF_FONT_SIZE_ADJUSTMENTS[fontSize];
  const primary = isPdfMentionColor(mentionColor) ? mentionColor : DEFAULT_PDF_MENTION_COLOR;
  return `<!doctype html><html lang="pt-BR"><head><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline';"><style>@page{size:A4;margin:${marginMm}mm}:root{--pdf-font-adjustment:${fontAdjustment}px;--pdf-mention-color:${primary}}${PAGE_EXPORT_CSS}.link-card{display:block;border:1px solid #ddd;border-radius:10px;padding:8px 12px;text-decoration:none;overflow-wrap:anywhere;break-inside:avoid}.link-card small{display:block;color:#666}.hljs-comment,.hljs-quote{color:#888}.hljs-keyword,.hljs-selector-tag,.hljs-type{color:#8150bd}.hljs-string,.hljs-attr,.hljs-addition{color:#279464}.hljs-number,.hljs-literal,.hljs-symbol{color:#a07112}.hljs-title,.hljs-built_in{color:#3480cc}${assets}</style></head><body>${body}</body></html>`;
}
