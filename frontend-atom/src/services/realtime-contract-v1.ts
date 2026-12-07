/**
 * Protocolo realtime v1 do Cub's.
 *
 * Este arquivo e portátil de proposito: nao importa Socket.IO nem qualquer
 * modulo interno do backend. A copia do frontend e gerada diretamente dele,
 * portanto todo wire shape publico deve viver aqui.
 */

export const REALTIME_PROTOCOL_VERSION = 1 as const;

/** Metadados comuns a todo evento duravel de uma sala de pagina. */
export interface RealtimePayload {
  pageId: string;
  updatedAt: string;
  originUserId: string;
}

export interface EchoReply {
  message: string;
  userId: string;
  at: string;
}

export interface PageMembershipCommand {
  pageId: string;
}

export interface PresencePayload {
  pageId: string;
  count: number;
}

export type DocumentMode = 'legacy' | 'collaborative' | 'paused';

export interface DocumentParticipant {
  userId: string;
  name: string;
  color: string;
}

export interface DocumentPresence extends DocumentParticipant {
  sessionId: string;
  sequence: number;
  blockId: string | null;
  expiresAt: number;
}

export interface DocumentCursor extends DocumentParticipant {
  sessionId: string;
  sequence: number;
  fragment: string;
  cursor: { anchor: unknown; head: unknown } | null;
  expiresAt: number;
}

export type DocumentReply<T> = { ok: true; data: T } | {
  ok: false; reason: 'denied' | 'unavailable' | 'invalid' | 'conflict' | 'paused';
};

export interface DocumentDelta {
  pageId: string;
  revision: number;
  update: string;
}

export interface DocumentOperation extends PageMembershipCommand {
  operationId: string;
  update: string;
  fragment: string;
  structure?: { expectedRevision: number };
  tableVersion?: number;
}

/** Preview efemero; a largura persistida chega em `view-updated`. */
export interface ColumnResizingPayload {
  pageId: string;
  viewId: string;
  columnId: string;
  width: number;
  originUserId: string;
}

export type ResizeColumnCommand = Omit<ColumnResizingPayload, "originUserId">;

export interface CellAddress {
  rowId: string;
  columnId: string;
}

export interface CellEditingCommand extends PageMembershipCommand {
  cell: CellAddress | null;
}

export interface CellEditingPresence extends CellEditingCommand, DocumentParticipant {
  sessionId: string;
  sequence: number;
  expiresAt: number;
  cleared?: boolean;
}

export type CellColumnType = "text" | "numeric" | "select" | "multi-select" | "date" | "checkbox" | "flow" | "relation" | "extract_as" | "formula";

export interface CellUpdatedPayload extends RealtimePayload {
  rowId: string;
  columnId: string;
  /** Tipo confirmado da coluna no mesmo commit que originou o valor. */
  columnType: CellColumnType;
  /** Valor sem o envelope `{ value }`; `null` representa celula vazia. */
  value: unknown;
}

export interface RowUpdatedPayload extends RealtimePayload {
  rowId: string;
  title: string | null;
}

export interface RowOrderUpdatedPayload extends RealtimePayload {
  viewId: string;
  rowId: string;
  orderRevision: number;
  selectChange?: { columnId: string; optionId: string | null };
  databaseUpdatedAt?: string;
}

export interface PageUpdatedPayload extends RealtimePayload {
  title: string | null;
}

export type DatabaseUpdatedPayload = RealtimePayload;

/** Invalida projeções calculadas sem transportar ids ou valores de Relação. */
export interface ProjectionInvalidatedPayload extends RealtimePayload {
}

export interface ColumnUpdatedPayload extends RealtimePayload {
  columnId: string;
  /** Definicao completa da coluna, nunca um patch. */
  column: unknown;
}

export interface ColumnCreatedPayload extends RealtimePayload {
  columnId: string;
  /** Coluna persistida completa para insercao incremental sem refetch. */
  column: unknown;
}

export interface ViewUpdatedPayload extends RealtimePayload {
  /** `pages.data` inteiro; snapshots sao substituidos, nao remendados. */
  data: unknown;
}

export interface RowPayload extends RealtimePayload {
  rowId: string;
}

export interface ColumnPayload extends RealtimePayload {
  columnId: string;
}

/** Eventos de pagina, separados dos eventos globais apenas para ownership. */
export interface RealtimeServerToClientEvents {
  "joined-page-database": (payload: PageMembershipCommand) => void;
  "page-database-denied": (payload: PageMembershipCommand) => void;
  "page-presence": (payload: PresencePayload) => void;
  "document-presence": (payload: PageMembershipCommand & { presence: DocumentPresence }) => void;
  "document-cursor": (payload: PageMembershipCommand & { cursor: DocumentCursor }) => void;
  "document-delta": (payload: DocumentDelta) => void;
  "document-access-denied": (payload: PageMembershipCommand) => void;
  "cell-updated": (payload: CellUpdatedPayload) => void;
  "row-updated": (payload: RowUpdatedPayload) => void;
  "row-order-updated": (payload: RowOrderUpdatedPayload) => void;
  "page-updated": (payload: PageUpdatedPayload) => void;
  "database-updated": (payload: DatabaseUpdatedPayload) => void;
  "projection-invalidated": (payload: ProjectionInvalidatedPayload) => void;
  "column-updated": (payload: ColumnUpdatedPayload) => void;
  "column-resizing": (payload: ColumnResizingPayload) => void;
  "cell-editing-presence": (payload: CellEditingPresence) => void;
  "view-updated": (payload: ViewUpdatedPayload) => void;
  "row-created": (payload: RowPayload) => void;
  "row-deleted": (payload: RowPayload) => void;
  "column-created": (payload: ColumnCreatedPayload) => void;
  "column-deleted": (payload: ColumnPayload) => void;
}

export interface RealtimeClientToServerEvents {
  "join-page-database": (payload: PageMembershipCommand) => void;
  "leave-page-database": (payload: PageMembershipCommand) => void;
  "resize-column": (payload: ResizeColumnCommand) => void;
  "cell-editing": (payload: CellEditingCommand) => void;
  "document-subscribe": (payload: PageMembershipCommand, ack: (reply: DocumentReply<{
    participant: DocumentParticipant; presence: DocumentPresence[]; cursors: DocumentCursor[];
  }>) => void) => void;
  "document-unsubscribe": (payload: PageMembershipCommand) => void;
  "document-activity": (payload: PageMembershipCommand & { blockId: string | null }) => void;
  "document-awareness": (payload: PageMembershipCommand & Pick<DocumentCursor, 'fragment' | 'cursor'>) => void;
  "document-sync": (payload: PageMembershipCommand & { vector: string }, ack: (reply: DocumentReply<DocumentDelta>) => void) => void;
  "document-update": (payload: DocumentOperation, ack: (reply: DocumentReply<{ revision: number; update?: string }>) => void) => void;
}

/** Contrato completo usado pelo `Server` e copiado para o frontend. */
export interface ServerToClientEvents extends RealtimeServerToClientEvents {
  'chat-changed': (event: { conversationId: string }) => void;
  "presence:count": (count: number) => void;
  "echo:reply": (payload: EchoReply) => void;
}

export interface ClientToServerEvents extends RealtimeClientToServerEvents {
  "echo:send": (message: string) => void;
}

/**
 * Os arrays abaixo sao deliberadamente literais e tipados. Eles permitem
 * conferir ownership sem depender de reflexao sobre interfaces TypeScript.
 */
export const REALTIME_CLIENT_TO_SERVER_EVENT_NAMES = [
  "echo:send",
  "join-page-database",
  "leave-page-database",
  "resize-column",
  "cell-editing",
  "document-subscribe",
  "document-unsubscribe",
  "document-activity",
  "document-awareness",
  "document-sync",
  "document-update",
] as const satisfies readonly (keyof ClientToServerEvents)[];

export const REALTIME_SERVER_TO_CLIENT_EVENT_NAMES = [
  'chat-changed',
  "presence:count",
  "echo:reply",
  "joined-page-database",
  "page-database-denied",
  "page-presence",
  "document-presence",
  "document-cursor",
  "document-delta",
  "document-access-denied",
  "cell-updated",
  "row-updated",
  "row-order-updated",
  "page-updated",
  "database-updated",
  "projection-invalidated",
  "column-updated",
  "column-resizing",
  "cell-editing-presence",
  "view-updated",
  "row-created",
  "row-deleted",
  "column-created",
  "column-deleted",
] as const satisfies readonly (keyof ServerToClientEvents)[];
