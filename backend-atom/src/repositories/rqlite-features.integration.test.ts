import { randomUUID } from 'node:crypto';
import { ulid } from 'ulid';
import * as Y from 'yjs';
import { beforeAll, describe, expect, it } from 'vitest';

/**
 * Exercita, num rqlite real e já migrado, os fluxos que trocaram transações
 * interativas por batches transacionais com guardas. Rode com:
 * RQLITE_INTEGRATION_URL=http://127.0.0.1:4001 npx vitest run src/repositories/rqlite-features.integration.test.ts
 */
const url = process.env.RQLITE_INTEGRATION_URL;

describe.skipIf(!url)('recursos portados para rqlite', () => {
  const owner = ulid(), member = ulid(), workspace = ulid(), organization = ulid();
  const ownerRoot = ulid(), memberRoot = ulid(), page = ulid(), sibling = ulid();
  let modules: {
    sqlBatch: typeof import('@/db/client-db').sqlBatch;
    chat: typeof import('@/repositories/chat-repository').chatStore;
    documents: typeof import('@/repositories/page-document-repository').default;
    collaboration: typeof import('@/repositories/page-collaboration-repository').pageCollaborationStore;
    publications: typeof import('@/services/pages/page-publication-service').default;
    search: typeof import('@/repositories/page-search-repository').default;
    toolbar: typeof import('@/repositories/workspace-toolbar-repository').workspaceToolbarRepository;
    notifications: typeof import('@/repositories/notification-repository').default;
    branding: typeof import('@/repositories/organization-branding-repository');
  };

  beforeAll(async () => {
    Object.assign(process.env, {
      DATABASE_URL: url, CUBS_COLLABORATION_PAGE_IDS: page,
      PAGE_PUBLICATION_KEY_SECRET: 'integration-secret-with-at-least-32-characters',
    });
    const client = await import('@/db/client-db');
    modules = {
      sqlBatch: client.sqlBatch,
      chat: (await import('@/repositories/chat-repository')).chatStore,
      documents: (await import('@/repositories/page-document-repository')).default,
      collaboration: (await import('@/repositories/page-collaboration-repository')).pageCollaborationStore,
      publications: (await import('@/services/pages/page-publication-service')).default,
      search: (await import('@/repositories/page-search-repository')).default,
      toolbar: (await import('@/repositories/workspace-toolbar-repository')).workspaceToolbarRepository,
      notifications: (await import('@/repositories/notification-repository')).default,
      branding: await import('@/repositories/organization-branding-repository'),
    };
    const role = ulid(), pageRole = ulid();
    await client.sqlBatch([
      ['INSERT INTO users (id, email, name) VALUES (?, ?, ?), (?, ?, ?)', owner, `${owner}@x.test`, 'Ana', member, `${member}@x.test`, 'Bia'],
      ['INSERT INTO organizations (id, name, owner_id) VALUES (?, ?, ?)', organization, 'Org', owner],
      ['INSERT INTO workspaces (id, name, created_by_user_id, organization_id) VALUES (?, ?, ?, ?)', workspace, 'WS', owner, organization],
      ['INSERT INTO pages (id, title, owner_id) VALUES (?, ?, ?), (?, ?, ?), (?, ?, ?), (?, ?, ?)',
        ownerRoot, 'Raiz', owner, memberRoot, 'Raiz Bia', member, page, 'Página de projeto', owner, sibling, 'Outra página', owner],
      ['INSERT INTO page_edges (id, parent_id, child_id) VALUES (?, ?, ?), (?, ?, ?)', ulid(), ownerRoot, page, ulid(), ownerRoot, sibling],
      ['INSERT INTO workspace_roles (id, workspace_id, name, roles) VALUES (?, ?, ?, ?)', role, workspace, 'Leitor', JSON.stringify({ read: ['view'], write: [] })],
      ['INSERT INTO workspace_members (id, workspace_id, user_id, workspace_member_role_id, page_root_id) VALUES (?, ?, ?, NULL, ?), (?, ?, ?, ?, ?)',
        ulid(), workspace, owner, ownerRoot, ulid(), workspace, member, role, memberRoot],
      ['INSERT INTO page_roles (id, page_id, name, roles) VALUES (?, ?, ?, ?)', pageRole, page, 'Editor',
        JSON.stringify({ read: ['view', 'subpages'], write: ['update'] })],
      ['INSERT INTO page_collaborators (id, page_id, user_id, page_member_role_id) VALUES (?, ?, ?, ?)', ulid(), page, member, pageRole],
    ], 'execute', { transaction: true });
  });

  const document = (text: string, image = false) => ({ type: 'doc', content: [{ type: 'blockRow', attrs: { id: 'row1' }, content: [
    { type: 'blockColumn', attrs: { id: 'col1', span: 100 }, content: [
      { type: 'editableBlock', attrs: { id: 'blk1', kind: 'richText', indent: 0 }, content: [
        { type: 'paragraph', content: [{ type: 'text', text }] },
        ...(image ? [{ type: 'imageBlock', attrs: { src: 'data:image/png;base64,AAAA', alt: 'antiga' } }] : []),
      ] },
    ] },
  ] }] });

  it('salva documento legado e descarta blocos de imagem antigos', async () => {
    const { documents } = modules;
    expect((await documents.save(page, document('Olá')))?.revision).toBe(1);
    const saved = await documents.save(page, document('Com imagem antiga', true));
    expect(saved?.revision).toBe(2);
    expect(JSON.stringify(saved?.content)).not.toContain('data:image');
  });

  it('converte para Yjs, aplica operação idempotente e bloqueia o salvamento legado', async () => {
    const { collaboration, documents } = modules;
    const synced = await collaboration.sync(page, member, new Uint8Array([0]));
    if (!synced.ok) throw new Error(synced.reason);
    const client = new Y.Doc();
    Y.applyUpdate(client, Buffer.from(synced.data.update, 'base64'));
    const updates: Uint8Array[] = [];
    client.on('update', (update: Uint8Array) => updates.push(update));
    const findText = (node: Y.XmlFragment | Y.XmlElement): Y.XmlText | null => {
      for (const child of node.toArray()) {
        if (child instanceof Y.XmlText) return child;
        if (child instanceof Y.XmlElement) { const found = findText(child); if (found) return found; }
      }
      return null;
    };
    findText(client.getXmlFragment('body'))!.insert(0, 'Editado: ');
    const operation = { pageId: page, operationId: randomUUID(), fragment: 'body',
      update: Buffer.from(Y.mergeUpdates(updates)).toString('base64') };
    const first = await collaboration.update(member, operation);
    if (!first.ok) throw new Error(first.reason);
    expect(first.data.revision).toBe(synced.data.revision + 1);
    expect(first.data.delta).toBeDefined();
    const repeated = await collaboration.update(member, operation);
    expect(repeated).toEqual({ ok: true, data: { revision: first.data.revision } });
    expect(JSON.stringify((await documents.find(page))?.content)).toContain('Editado: ');
    await expect(documents.save(page, document('legado'))).rejects.toThrow();
    expect((await collaboration.update(ulid(), { ...operation, operationId: randomUUID() })).ok).toBe(false);
  });

  it('conversa na página: envio idempotente, não lidas, leitura e notificações', async () => {
    const { chat, notifications } = modules;
    const opened = await chat.openPage(owner, page, null);
    expect(await chat.openPage(member, page, null)).toEqual(opened);
    const clientMessageId = randomUUID();
    const sent = await chat.send(owner, { ...opened, clientMessageId, body: 'Oi @Bia' });
    expect(sent.created).toBe(true);
    expect(await chat.send(owner, { ...opened, clientMessageId, body: 'Oi @Bia' }))
      .toEqual({ id: sent.id, created: false, userIds: [] });
    await expect(chat.send(owner, { ...opened, clientMessageId, body: 'outro texto' })).rejects.toMatchObject({ status: 409 });
    const history = await chat.history(member, opened.conversationId, opened.threadId, null);
    expect(history.items).toHaveLength(1);
    expect(history.items[0]).toMatchObject({ position: 1, authorName: 'Ana' });
    expect(new Date(history.items[0]!.createdAt).toISOString()).toBe(history.items[0]!.createdAt);
    expect(await chat.pageUnread(member, page)).toEqual({ unreadCount: 1 });
    const inbox = await notifications.list(workspace as NonEmptyString, member as NonEmptyString, 'inbox');
    expect(inbox.map(row => row.type)).toContain('chat_message');
    expect(await chat.read(member, opened.conversationId, opened.threadId, 1)).toBe(true);
    expect(await chat.pageUnread(member, page)).toEqual({ unreadCount: 0 });
    expect(await notifications.counts(workspace, member)).toMatchObject({ inbox: 0 });
    await expect(chat.history(ulid(), opened.conversationId, opened.threadId, null)).rejects.toMatchObject({ status: 404 });
  });

  it('thread de bloco e lista de blocos comentados', async () => {
    const { chat } = modules;
    const thread = await chat.openPage(owner, page, 'blk1');
    await chat.send(owner, { ...thread, clientMessageId: randomUUID(), body: 'Veja este bloco' });
    expect(await chat.commentedBlocks(member, page)).toEqual({ blockIds: ['blk1'] });
    await expect(chat.openPage(owner, page, 'inexistente')).rejects.toMatchObject({ status: 409 });
  });

  it('conversa direta entre membros ativos do workspace', async () => {
    const { chat } = modules;
    const direct = await chat.openDirect(owner, workspace, member);
    expect(await chat.openDirect(member, workspace, owner)).toEqual(direct);
    await chat.send(member, { ...direct, clientMessageId: randomUUID(), body: 'Mensagem direta' });
    const list = await chat.list(owner, workspace, 0);
    expect(list.items.find(item => item.id === direct.conversationId)).toMatchObject({ kind: 'direct', title: 'Bia', unread: true });
    expect((await chat.members(owner, workspace, 'bi', 0)).items.map(person => person.name)).toEqual(['Bia']);
  });

  it('publica, atualiza, rotaciona e revoga a página pública', async () => {
    const { publications } = modules;
    const published = await publications.publish(page, owner, 'publish');
    expect(published).toMatchObject({ version: 1, published: true });
    expect(published.key).toBeTruthy();
    expect((await publications.read(published.id, published.key)).content).toBeTruthy();
    expect(await publications.publish(page, owner, 'update')).toMatchObject({ version: 2, key: published.key });
    const rotated = await publications.publish(page, owner, 'rotate');
    expect(rotated.key).not.toBe(published.key);
    await expect(publications.read(published.id, published.key)).rejects.toThrow();
    await expect(publications.publish(page, member, 'update')).rejects.toThrow();
    await publications.revoke(page, owner);
    expect(await publications.status(page, owner)).toMatchObject({ published: false });
  });

  it('busca páginas do workspace respeitando permissão', async () => {
    const { search } = modules;
    const found = await search.search(owner, { query: 'pagina', scope: 'workspace', scopeId: workspace });
    expect(found.items.map(item => item.id)).toEqual(expect.arrayContaining([page, sibling]));
    const restricted = await search.search(member, { query: 'pagina', scope: 'workspace', scopeId: workspace });
    expect(restricted.items.map(item => item.id)).toEqual([page]);
  });

  it('mantém atalhos da toolbar e o tema da organização', async () => {
    const { toolbar, branding } = modules;
    const shortcut = { workspaceId: workspace, pageId: page, viewId: ulid(), templatePageId: null, revision: 'r1', label: 'Novo', icon: 'plus' };
    expect(await toolbar.publish(shortcut)).toEqual(shortcut);
    expect(await toolbar.publish({ ...shortcut, label: 'Outro' })).toMatchObject({ label: 'Outro' });
    expect(await toolbar.list(workspace)).toHaveLength(1);
    await toolbar.remove(shortcut);
    expect(await toolbar.list(workspace)).toEqual([]);

    expect(await branding.saveBrandingTemplate(organization, owner, 'p-blue')).toBe(true);
    expect(await branding.saveBrandingTemplate(organization, member, 'p-green')).toBe(false);
    const [rows] = await modules.sqlBatch<{ template: string }>([['SELECT template FROM organizations WHERE id = ?', organization]], 'query');
    expect(JSON.parse(rows![0]!.template)).toEqual({ version: 1, preset: 'p-blue' });
  });
});
