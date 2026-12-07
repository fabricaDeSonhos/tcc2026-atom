import { Router, type Request, type Response } from 'express';
import { authenticatedUserId, routeParam } from '@/routes/request-values';
import middleware from '@/services/auth/middleware';
import { ChatError, chatStore } from '@/repositories/chat-repository';
import { chatChannel } from '@/services/realtime/chat-channel';
import { isUlid } from '@/utils/ulid';

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const router = Router();
router.use(middleware.handle);

function identifier(value: unknown) {
  if (!isUlid(value)) throw new ChatError(400, 'Identificador inválido');
  return value.toUpperCase();
}

function number(value: unknown, minimum = 0) {
  const parsed = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
  if (typeof parsed !== 'number' || !Number.isInteger(parsed) || parsed < minimum || parsed > 2_147_483_647)
    throw new ChatError(400, 'Posição inválida');
  return parsed;
}

function endpoint(handler: (req: Request, res: Response, actor: string) => Promise<unknown>) {
  return async (req: Request, res: Response) => {
    try {
      await handler(req, res, identifier(authenticatedUserId(req)));
    } catch (error) {
      if (error instanceof ChatError) { res.status(error.status).json({ message: error.message }); return; }
      console.error('[chat] Erro ao processar solicitação', error instanceof Error ? error.name : 'UnknownError');
      res.status(500).json({ message: 'Não foi possível concluir a operação de chat' });
    }
  };
}

const param = (req: Request, key: string) => identifier(routeParam(req, key));
const target = (req: Request) => [param(req, 'conversationId'), param(req, 'threadId')] as const;
const thread = '/conversations/:conversationId/threads/:threadId';

router.get('/workspaces/:workspaceId/conversations', endpoint(async (req, res, actor) => {
  res.json(await chatStore.list(actor, param(req, 'workspaceId'), number(req.query.cursor ?? 0)));
}));

router.get('/workspaces/:workspaceId/members', endpoint(async (req, res, actor) => {
  const search = req.query.search ?? '';
  if (typeof search !== 'string' || search.length > 100) throw new ChatError(400, 'Busca inválida');
  res.json(await chatStore.members(actor, param(req, 'workspaceId'), search.trim(), number(req.query.cursor ?? 0)));
}));

router.post('/workspaces/:workspaceId/direct', endpoint(async (req, res, actor) => {
  const peer = identifier(req.body?.userId);
  if (peer === actor) throw new ChatError(400, 'Selecione outro membro');
  const opened = await chatStore.openDirect(actor, param(req, 'workspaceId'), peer);
  chatChannel.publish([actor, peer], opened.conversationId);
  res.json(opened);
}));

router.post('/pages/:pageId/conversation', endpoint(async (req, res, actor) => {
  const blockId: unknown = req.body?.blockId ?? null;
  if (blockId !== null && (typeof blockId !== 'string' || !blockId.trim() || blockId.length > 128))
    throw new ChatError(400, 'Bloco inválido');
  res.json(await chatStore.openPage(actor, param(req, 'pageId'), blockId));
}));

router.get('/pages/:pageId/unread', endpoint(async (req, res, actor) => {
  res.set('Cache-Control', 'private, no-store').json(await chatStore.pageUnread(actor, param(req, 'pageId')));
}));

router.get('/pages/:pageId/commented-blocks', endpoint(async (req, res, actor) => {
  res.set('Cache-Control', 'private, no-store').json(await chatStore.commentedBlocks(actor, param(req, 'pageId')));
}));

router.get(thread + '/messages', endpoint(async (req, res, actor) => {
  res.json(await chatStore.history(actor, ...target(req), req.query.before === undefined ? null : number(req.query.before, 1)));
}));

router.get(thread + '/people', endpoint(async (req, res, actor) => {
  res.json(await chatStore.people(actor, ...target(req)));
}));

router.post(thread + '/messages', endpoint(async (req, res, actor) => {
  const [conversationId, threadId] = target(req);
  const body: unknown = req.body?.body;
  const clientMessageId: unknown = req.body?.clientMessageId;
  if (typeof body !== 'string' || !body.trim() || body.length > 4000 ||
      typeof clientMessageId !== 'string' || !uuid.test(clientMessageId)) throw new ChatError(400, 'Mensagem inválida');

  const result = await chatStore.send(actor, { conversationId, threadId, clientMessageId, body: body.trim() });
  if (result.created) chatChannel.publish(result.userIds, conversationId);
  res.status(result.created ? 201 : 200).json({ id: result.id });
}));

router.put(thread + '/read', endpoint(async (req, res, actor) => {
  const [conversationId, threadId] = target(req);
  if (await chatStore.read(actor, conversationId, threadId, number(req.body?.position, 1))) chatChannel.publish([actor], conversationId);
  res.status(204).end();
}));

export default router;
