import { expect, it } from 'vitest';
import * as Y from 'yjs';

import { initializeCollaboration, projectCollaborativeDocument } from './page-collaboration-document.js';
import { decodePageDocument, encodePageDocument, type DocumentNode } from './page-document-codec.js';
import { pageExportBody } from './page-export-html.js';

it('preserves link cards in collaborative documents and escapes links in exports', () => {
  const card = { type: 'linkCard', attrs: { href: 'https://example.com/?a=1&b=2', title: 'Guia <interno>' } };
  const doc = new Y.Doc();
  try {
    initializeCollaboration(doc, { type: 'doc', content: [card] });
    const document = decodePageDocument(encodePageDocument(projectCollaborativeDocument(doc)));
    expect(document.content?.[0]?.content?.[0]?.content?.[0]?.content?.[0]).toMatchObject(card);
    const options = { title: 'Página', resolve: (value: string) => value };
    expect(pageExportBody(document, options)).toContain(
      '<a class="link-card" href="https://example.com/?a=1&amp;b=2"><strong>Guia &lt;interno&gt;</strong>',
    );

    const invalid: DocumentNode = { type: 'doc', content: [{ type: 'linkCard', attrs: { href: 'javascript:alert(1)' } }] };
    expect(pageExportBody(invalid, options)).not.toContain('href=');
  } finally {
    doc.destroy();
  }
});
