import { describe, expect, it } from "vitest";
import {
  REALTIME_CLIENT_TO_SERVER_EVENT_NAMES,
  REALTIME_PROTOCOL_VERSION,
  REALTIME_SERVER_TO_CLIENT_EVENT_NAMES,
} from "@/services/realtime/contracts/realtime-contract-v1";

describe("contrato realtime v1", () => {
  it("congela o inventario publico completo", () => {
    expect(REALTIME_PROTOCOL_VERSION).toBe(1);
    expect(REALTIME_CLIENT_TO_SERVER_EVENT_NAMES).toEqual([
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
    ]);
    expect(REALTIME_SERVER_TO_CLIENT_EVENT_NAMES).toEqual([
      "chat-changed",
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
    ]);
  });
});
