import type {
  CellAddress,
  CellEditingPresence,
  ColumnResizingPayload,
  DocumentParticipant,
  ResizeColumnCommand,
} from "@/services/realtime/contracts/realtime-contract-v1";
import type { RealtimeChannel } from "@/services/realtime/types/realtime-channel.types";
import { pageRoom, type PageRoom } from "@/services/realtime/rooms/page-room";
import type { CubsSocket, CubsSocketServer } from "@/services/realtime/types/socket.types";
import access from '@/repositories/scoped-access-repository';
import columnLocks from '@/repositories/column-lock-repository';
import { isLiveChildRow, userProfile } from '@/repositories/user-profile-repository';
import { clusterRedis } from '@/services/cluster/cluster-redis';
import { isUlid } from '@/services/pages/views/page-view-parsers';
import { participantColor } from './participant-color.js';

async function canEditCell(pageId: string, userId: string, cell: CellAddress): Promise<boolean> {
  const [row, canWrite, column, unlocked] = await Promise.all([
    isLiveChildRow(pageId, cell.rowId),
    access.can('page', cell.rowId, userId, 'write', 'update'),
    cell.columnId === 'page_title' || columnLocks.columnBelongs(pageId as NonEmptyString, cell.columnId as NonEmptyString),
    columnLocks.canMutate(pageId as NonEmptyString, cell.columnId === 'page_title' ? 'title' : cell.columnId, userId as NonEmptyString),
  ]);
  return Boolean(row && canWrite && column && unlocked);
}

const presenceLifetime = 45_000;

export class PageInteractionChannel implements RealtimeChannel {
  readonly id = "page-interaction";
  readonly clientEvents = ["resize-column", "cell-editing"] as const;
  readonly serverEvents = ["column-resizing", "cell-editing-presence"] as const;
  private io?: CubsSocketServer;
  constructor(
    private readonly mayEdit = (pageId: string,userId: string) => access.can('page',pageId,userId,'write','update'),
    private readonly room: PageRoom = pageRoom,
    private readonly mayEditCell = canEditCell,
  ) {}

  attach(io: CubsSocketServer): void {
    this.io = io;
    io.on('cluster-cell-editing', presence => { void this.deliverPresence(presence); });
  }

  register(socket: CubsSocket): void {
    this.registerCellPresence(socket);
    socket.on("resize-column", async (payload) => {
      const preview = this.readResizeColumn(payload);
      if (!preview) return;

      // O join ja autorizou o socket. Membership em memoria impede publicar
      // frames numa pagina que este socket nao abriu.
      const roomName = this.room.name(preview.pageId);
      if (!this.room.contains(socket, preview.pageId)) return;
      try { if (!await this.mayEdit(preview.pageId,socket.data.userId)) return; } catch { return; }
      if (!this.room.contains(socket, preview.pageId)) return;

      const room = socket.to(roomName).volatile as unknown as {
        emit(event: "column-resizing", payload: ColumnResizingPayload): void;
      };
      room.emit("column-resizing", {
        ...preview,
        originUserId: socket.data.userId,
      });
    });
  }

  private registerCellPresence(socket: CubsSocket) {
    let active: CellEditingPresence | undefined;
    let participant: DocumentParticipant | undefined;
    let sequence = 0;
    let lastRequest = 0;
    const clear = () => {
      sequence++;
      if (!active) return;
      this.publishPresence({ ...active, sequence, expiresAt: Date.now() + presenceLifetime }, true);
      active = undefined;
    };
    let requestedPage: string | undefined;
    socket.on('leave-page-database', payload => {
      if (payload?.pageId === requestedPage) clear();
    });
    socket.on('disconnecting', clear);
    socket.on('cell-editing', async payload => {
      const pageId = payload?.pageId;
      const cell = payload?.cell;
      if (!isUlid(pageId) || !this.room.contains(socket, pageId)) return;
      if (cell === null) {
        if (requestedPage === pageId) clear();
        return;
      }
      if (!isUlid(cell?.rowId) || (cell.columnId !== 'page_title' && !isUlid(cell.columnId))) return;
      const now = Date.now();
      if (now - lastRequest < 300) return;
      lastRequest = now;
      requestedPage = pageId;
      const attempt = ++sequence;
      const address = { rowId: cell.rowId, columnId: cell.columnId };
      try {
        const userId = socket.data.userId;
        if (!await this.mayEditCell(pageId, userId, address)) {
          if (sequence === attempt) clear();
          return;
        }
        if (!participant) {
          const profile = await userProfile(userId);
          if (!profile) return;
          participant = { userId, name: profile.name?.trim().slice(0, 128) || 'Usuário', color: participantColor(userId) };
        }
        if (sequence !== attempt || !socket.connected || !this.room.contains(socket, pageId)) return;
        if (active && (active.pageId !== pageId || active.cell?.rowId !== address.rowId)) clear();
        active = { ...participant, pageId, sessionId: socket.id, sequence: ++sequence, cell: address, expiresAt: Date.now() + presenceLifetime };
        this.publishPresence(active);
      } catch { /* A presence update is optional. */ }
    });
  }

  private publishPresence(presence: CellEditingPresence, cleared = false) {
    const update = cleared ? { ...presence, cleared } : presence;
    if (clusterRedis()) this.io?.serverSideEmit('cluster-cell-editing', update);
    void this.deliverPresence(update);
  }

  private async deliverPresence(presence: CellEditingPresence) {
    const { pageId, cell, sessionId } = presence;
    const namespace = this.io?.sockets;
    if (!namespace || !cell) return;
    const members = namespace.adapter.rooms.get(this.room.name(pageId)) ?? [];
    const checks = new Map<string, Promise<boolean>>();
    await Promise.all([...members].map(async id => {
      const socket = namespace.sockets.get(id);
      if (!socket || id === sessionId || socket.data.userId === presence.userId) return;
      const { userId } = socket.data;
      let allowed = checks.get(userId);
      if (!allowed) {
        allowed = Promise.all([
          access.can('page', pageId, userId, 'read', 'subpages'),
          access.can('page', cell.rowId, userId, 'read', 'view'),
        ]).then(results => results.every(Boolean), () => false);
        checks.set(userId, allowed);
      }
      if (await allowed && this.room.contains(socket, pageId)) socket.emit('cell-editing-presence', presence);
    }));
  }

  /** Valida o frame sem confiar em ids, largura ou autoria do cliente. */
  private readResizeColumn(payload: unknown): ResizeColumnCommand | null {
    if (!payload || typeof payload !== "object") return null;
    const candidate = payload as Record<string, unknown>;
    const pageId = this.readShortText(candidate.pageId);
    const viewId = this.readShortText(candidate.viewId);
    const columnId = this.readShortText(candidate.columnId);
    const width = candidate.width;

    if (!pageId || !viewId || !columnId || typeof width !== "number") return null;
    if (!Number.isFinite(width) || width <= 0) return null;
    return { pageId, viewId, columnId, width };
  }

  private readShortText(value: unknown): string | null {
    return typeof value === "string" && value.length > 0 && value.length <= 128 ? value : null;
  }
}

export const pageInteractionChannel = new PageInteractionChannel();
