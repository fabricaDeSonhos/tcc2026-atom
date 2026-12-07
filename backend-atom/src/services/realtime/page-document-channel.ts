import { randomUUID } from 'node:crypto';
import { participantColor } from './participant-color.js';
import { clusterRedis } from '@/services/cluster/cluster-redis';
import { userProfile } from '@/repositories/user-profile-repository';
import { pageCollaborationStore } from '@/repositories/page-collaboration-repository';
import access from '@/repositories/scoped-access-repository';
import { collaborationEnabled } from '@/services/pages/page-collaboration-document';
import { isUlid } from '@/services/pages/views/page-view-parsers';
import type { DocumentCursor, DocumentDelta, DocumentOperation, DocumentParticipant, DocumentPresence, DocumentReply } from './contracts/realtime-contract-v1.js';
import type { RealtimeChannel } from './types/realtime-channel.types.js';
import type { CubsSocket, CubsSocketServer } from './types/socket.types.js';

export interface DocumentSubscription {
  pageId: string;
  sessionId: string;
  participant: DocumentParticipant;
  presence?: DocumentPresence;
  cursor?: DocumentCursor;
  activitySequence: number;
  cursorSequence: number;
  lastActivity: number;
  lastCursor: number;
  lastSync: number;
  saving: boolean;
}

export type DocumentNotification =
  | { pageId: string; presence: DocumentPresence }
  | { pageId: string; cursor: DocumentCursor }
  | DocumentDelta;

type Delivery = { notification: DocumentNotification; recipients: Array<{ socket: CubsSocket; document: DocumentSubscription }> };

const lifetime = 30_000;
const blockId = /^[\w-]{1,128}$/;
const fragmentId = /^(body|table:[\w-]{1,128})$/;
const operationId = /^[\da-f]{8}(?:-[\da-f]{4}){3}-[\da-f]{12}$/i;
const base64 = /^[A-Za-z0-9+/]+={0,2}$/;

function validBinary(value: unknown, max: number) {
  return typeof value === 'string' && value.length % 4 === 0 && value.length <= max && base64.test(value);
}

export class PageDocumentChannel implements RealtimeChannel {
  readonly id = 'page-document';
  readonly clientEvents = ['document-subscribe', 'document-unsubscribe', 'document-activity', 'document-awareness', 'document-sync', 'document-update'] as const;
  readonly serverEvents = ['document-presence', 'document-cursor', 'document-delta', 'document-access-denied'] as const;
  private io!: CubsSocketServer;
  private readonly deliveries: Delivery[] = [];
  private deliveryTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly readChecks = new Map<string, Promise<boolean | null>>();
  private readonly writeChecks = new Map<string, Promise<boolean>>();

  constructor(
    private readonly permissions: Pick<typeof access, 'can'> = access,
    private readonly documents = pageCollaborationStore,
    private readonly profile = userProfile,
    private readonly clustered = () => Boolean(clusterRedis()),
  ) {}

  attach(io: CubsSocketServer) {
    this.io = io;
    io.on('cluster-document-event', notification => this.enqueueDelivery(notification));
  }

  register(socket: CubsSocket) {
    let subscriptionAttempt = 0;
    let requestedPage: string | undefined;
    const leave = (pageId?: string) => {
      if (!pageId || requestedPage === pageId) { subscriptionAttempt++; requestedPage = undefined; }
      if (!pageId || socket.data.document?.pageId === pageId) this.clear(socket);
    };
    socket.on('document-unsubscribe', payload => { if (isUlid(payload?.pageId)) leave(payload.pageId); });
    socket.on('disconnecting', () => leave());
    socket.on('document-subscribe', (payload, ack) => {
      const attempt = ++subscriptionAttempt;
      const pageId = payload?.pageId;
      requestedPage = pageId;
      this.respond(ack, async () => {
        if (!isUlid(pageId) || !await this.mayRead(socket, pageId)) {
          return { ok: false, reason: 'denied' };
        }
        const userId = socket.data.userId;
        const profile = await this.profile(userId);
        if (!profile || attempt !== subscriptionAttempt || !socket.connected) return { ok: false, reason: 'denied' };
        const participant = { userId, name: profile.name?.trim().slice(0, 128) || 'Usuário', color: participantColor(userId) };
        if (socket.data.document?.pageId !== pageId) {
          this.clear(socket);
          // Document readers can have a different scope or lifetime from database viewers.
          await socket.join(this.documentRoom(pageId));
          if (attempt !== subscriptionAttempt || !socket.connected) {
            if (requestedPage !== pageId || !socket.connected) await socket.leave(this.documentRoom(pageId));
            return { ok: false, reason: 'denied' };
          }
          socket.data.document = { pageId, sessionId: randomUUID(), participant, activitySequence: 0, cursorSequence: 0, lastActivity: 0, lastCursor: 0, lastSync: 0, saving: false };
        }
        const own = socket.data.document;
        const room = this.io.in(this.documentRoom(pageId));
        const sockets = await (this.clustered() ? room : room.local).fetchSockets().catch(() => []);
        const visible = await Promise.all(sockets.map(async peer => {
          const document = peer.data.document;
          if (peer.id === socket.id || document?.pageId !== pageId) return null;
          const now = Date.now();
          if (!(document.presence?.blockId && document.presence.expiresAt > now)
            && !(document.cursor?.cursor && document.cursor.expiresAt > now)) return null;
          const canWrite = await this.permissions.can('page', pageId, peer.data.userId, 'write', 'update').catch(() => false);
          return canWrite ? document : null;
        }));
        const allowed = await this.mayRead(socket, pageId);
        if (attempt !== subscriptionAttempt || socket.data.document !== own || !socket.connected) return { ok: false, reason: 'denied' };
        if (!allowed) {
          this.clear(socket);
          return { ok: false, reason: 'denied' };
        }
        const now = Date.now();
        return { ok: true, data: { participant,
          presence: visible.flatMap(entry => entry?.presence?.blockId && entry.presence.expiresAt > now ? [entry.presence] : []),
          cursors: visible.flatMap(entry => entry?.cursor?.cursor && entry.cursor.expiresAt > now ? [entry.cursor] : []),
        } };
      });
    });
    socket.on('document-activity', payload => {
      const document = this.subscription(socket, payload?.pageId);
      if (!document || (payload.blockId !== null && (typeof payload.blockId !== 'string' || !blockId.test(payload.blockId)))) return;
      const now = Date.now();
      if (payload.blockId && now - document.lastActivity < 180) return;
      document.lastActivity = now;
      const sequence = ++document.activitySequence;
      if (payload.blockId === null) {
        if (document.presence?.blockId) this.setPresence(document, null, sequence);
        return;
      }
      void this.mayAnnounce(socket, document.pageId).then(allowed => {
        if (this.subscription(socket, document.pageId) !== document || document.activitySequence !== sequence) return;
        if (allowed) this.setPresence(document, payload.blockId, sequence);
        else this.clearActivity(document);
      }).catch(() => {});
    });
    socket.on('document-awareness', payload => {
      const document = this.subscription(socket, payload?.pageId);
      if (!document || !collaborationEnabled(document.pageId) || typeof payload.fragment !== 'string' || !fragmentId.test(payload.fragment)) return;
      const cursor = this.readCursor(payload.cursor);
      if (cursor === undefined || (cursor && Date.now() - document.lastCursor < 190)) return;
      if (!cursor && !document.cursor?.cursor) return;
      document.lastCursor = Date.now();
      const sequence = ++document.cursorSequence;
      const set = () => {
        const frame = { ...document.participant, sessionId: document.sessionId, sequence, fragment: payload.fragment, cursor, expiresAt: Date.now() + lifetime };
        document.cursor = frame;
        this.publish({ pageId: document.pageId, cursor: frame });
      };
      if (!cursor) { set(); return; }
      void this.mayAnnounce(socket, document.pageId).then(allowed => {
        if (this.subscription(socket, document.pageId) !== document || document.cursorSequence !== sequence) return;
        if (allowed) set();
        else this.clearActivity(document);
      }).catch(() => {});
    });
    socket.on('document-sync', (payload, ack) => this.respond(ack, async () => {
      const document = this.subscription(socket, payload?.pageId);
      if (!document) return { ok: false, reason: 'denied' };
      if (!validBinary(payload.vector, 96_000)) return { ok: false, reason: 'invalid' };
      const now = Date.now();
      if (now - document.lastSync < 400) return { ok: false, reason: 'unavailable' };
      document.lastSync = now;
      const result = await this.documents.sync(document.pageId, socket.data.userId, Buffer.from(payload.vector, 'base64'));
      return this.subscription(socket, document.pageId) === document ? result : { ok: false, reason: 'denied' };
    }));
    socket.on('document-update', (payload, ack) => this.respond(ack, async () => {
      const document = this.subscription(socket, payload?.pageId);
      if (!document) return { ok: false, reason: 'denied' };
      if (!this.validOperation(payload)) return { ok: false, reason: 'invalid' };
      if (document.saving || this.subscription(socket, payload.pageId) !== document) return { ok: false, reason: 'unavailable' };
      document.saving = true;
      try {
        const result = await this.documents.update(socket.data.userId, payload);
        if (!result.ok) return result;
        if (result.data.delta) this.publish(result.data.delta);
        return { ok: true, data: { revision: result.data.revision, ...(result.data.delta && { update: result.data.delta.update }) } };
      } finally {
        document.saving = false;
      }
    }));
  }

  private validOperation(payload: DocumentOperation) {
    return typeof payload.operationId === 'string' && operationId.test(payload.operationId)
      && validBinary(payload.update, 800_000) && typeof payload.fragment === 'string' && fragmentId.test(payload.fragment)
      && (payload.structure === undefined || (payload.structure && Number.isSafeInteger(payload.structure.expectedRevision) && payload.structure.expectedRevision >= 0))
      && (payload.fragment === 'body' || (Number.isSafeInteger(payload.tableVersion) && payload.tableVersion! >= 0));
  }

  private readCursor(value: unknown): DocumentCursor['cursor'] | undefined {
    if (value === null) return null;
    if (!value || typeof value !== 'object' || !('anchor' in value) || !('head' in value)) return undefined;
    const positionId = (value: unknown) => value === null || (typeof value === 'object' && value !== null
      && 'client' in value && typeof value.client === 'number' && Number.isSafeInteger(value.client) && value.client >= 0
      && 'clock' in value && typeof value.clock === 'number' && Number.isSafeInteger(value.clock) && value.clock >= 0);
    const relative = (point: unknown) => {
      if (!point || typeof point !== 'object' || Array.isArray(point)) return false;
      const record = point as Record<string, unknown>;
      return Object.keys(record).every(key => ['type', 'tname', 'item', 'assoc'].includes(key))
        && (typeof record.tname === 'string' || record.type != null)
        && (record.tname == null || (typeof record.tname === 'string' && fragmentId.test(record.tname)))
        && (record.type === undefined || positionId(record.type)) && (record.item === undefined || positionId(record.item))
        && (record.assoc === undefined || Number.isSafeInteger(record.assoc));
    };
    return relative(value.anchor) && relative(value.head) ? { anchor: value.anchor, head: value.head } : undefined;
  }

  private respond<T>(ack: (reply: DocumentReply<T>) => void, work: () => Promise<DocumentReply<T>>) {
    if (typeof ack !== 'function') return;
    void work().then(ack, error => {
      console.error('[cubs:document] Falha de sincronização:', error instanceof Error ? error.name : 'unknown');
      ack({ ok: false, reason: 'unavailable' });
    });
  }

  private mayRead(socket: CubsSocket, pageId: string) {
    return this.permissions.can('page', pageId, socket.data.userId, 'read', 'view');
  }

  private mayWrite(socket: CubsSocket, pageId: string) {
    return this.permissions.can('page', pageId, socket.data.userId, 'write', 'update');
  }

  private mayAnnounce(socket: CubsSocket, pageId: string) {
    const key = `${pageId}:${socket.data.userId}`;
    const existing = this.writeChecks.get(key);
    if (existing) return existing;
    const check = this.mayWrite(socket, pageId).finally(() => { this.writeChecks.delete(key); });
    this.writeChecks.set(key, check);
    return check;
  }

  private subscription(socket: CubsSocket, pageId: string) {
    const document = socket.data.document;
    return document?.pageId === pageId ? document : undefined;
  }

  private documentRoom(pageId: string) {
    return `page-document-read:${pageId}`;
  }

  private setPresence(document: DocumentSubscription, activeBlock: string | null, sequence: number) {
    const presence = { ...document.participant, sessionId: document.sessionId, sequence, blockId: activeBlock, expiresAt: Date.now() + lifetime };
    document.presence = presence;
    this.publish({ pageId: document.pageId, presence });
  }

  private clear(socket: CubsSocket) {
    const document = socket.data.document;
    if (!document) return;
    delete socket.data.document;
    if (socket.rooms.has(this.documentRoom(document.pageId))) void socket.leave(this.documentRoom(document.pageId));
    this.clearActivity(document);
  }

  private clearActivity(document: DocumentSubscription) {
    if (document.presence?.blockId) this.setPresence(document, null, ++document.activitySequence);
    if (document.cursor?.cursor) {
      document.cursor = { ...document.cursor, cursor: null, sequence: ++document.cursorSequence, expiresAt: Date.now() + lifetime };
      this.publish({ pageId: document.pageId, cursor: document.cursor });
    }
  }

  private publish(notification: DocumentNotification) {
    this.enqueueDelivery(notification);
    if (this.clustered()) this.io.serverSideEmit('cluster-document-event', notification);
  }

  private enqueueDelivery(notification: DocumentNotification) {
    const { pageId } = notification;
    const members = this.io.sockets.adapter.rooms.get(this.documentRoom(pageId)) ?? [];
    const recipients: Delivery['recipients'] = [];
    for (const id of members) {
      const socket = this.io.sockets.sockets.get(id);
      if (!socket) continue;
      const document = this.subscription(socket, pageId);
      if (document) recipients.push({ socket, document });
    }
    if (!recipients.length) return;
    this.deliveries.push({ notification, recipients });
    if (!this.deliveryTimer) this.deliveryTimer = setTimeout(() => { void this.deliverBatch(); }, 25);
  }

  private async deliverBatch() {
    this.deliveryTimer = undefined;
    const deliveries = this.deliveries.splice(0);
    await Promise.all(deliveries.flatMap(({ notification, recipients }) => recipients.map(async ({ socket, document }) => {
      const { pageId } = notification;
      if (this.subscription(socket, pageId) !== document) return;
      const key = `${pageId}:${socket.data.userId}`;
      let permission = this.readChecks.get(key);
      if (!permission) {
        permission = this.mayRead(socket, pageId).catch(() => null).finally(() => { this.readChecks.delete(key); });
        this.readChecks.set(key, permission);
      }
      const allowed = await permission;
      if (allowed === null || this.subscription(socket, pageId) !== document) return;
      if (!allowed) {
        this.clear(socket);
        socket.emit('document-access-denied', { pageId });
        return;
      }
      if ('presence' in notification && notification.presence.sessionId !== document.sessionId) socket.emit('document-presence', notification);
      if ('cursor' in notification && notification.cursor.sessionId !== document.sessionId) socket.emit('document-cursor', notification);
      if ('update' in notification && collaborationEnabled(pageId)) socket.emit('document-delta', notification);
    })));
  }
}

export const pageDocumentChannel = new PageDocumentChannel();
