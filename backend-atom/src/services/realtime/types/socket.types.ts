import type { Server, Socket } from "socket.io";
import type { DocumentNotification, DocumentSubscription } from '../page-document-channel.js';
import type {
  ClientToServerEvents,
  CellEditingPresence,
  ServerToClientEvents,
} from "@/services/realtime/contracts/realtime-contract-v1";

export interface SocketData {
  userId: string;
  document?: DocumentSubscription;
}

export interface InterServerEvents {
  'cluster-cell-editing': (presence: CellEditingPresence) => void;
  'cluster-document-event': (event: DocumentNotification) => void;
  'cluster-page-event': (
    event: import('@/services/realtime/types/page-edit.types').PageEditEventName,
    payload: Parameters<ServerToClientEvents[import('@/services/realtime/types/page-edit.types').PageEditEventName]>[0],
  ) => void;
}

export type CubsSocketServer = Server<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;

export type CubsSocket = Socket<
  ClientToServerEvents,
  ServerToClientEvents,
  InterServerEvents,
  SocketData
>;
