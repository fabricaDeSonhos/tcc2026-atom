import { createServer, type Server } from "node:http";
import express from "express";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const USER_ID = "01KXDN4AXN6QJBTZTCWP1JWVW4";
const update = vi.hoisted(() => vi.fn());

vi.mock("@/controllers/user-controller", () => ({ default: { update } }));
vi.mock("@/services/auth/middleware", () => ({
  default: {
    handle: (request: express.Request, response: express.Response, next: express.NextFunction) => {
      if (!request.get("authorization")) {
        response.sendStatus(401);
        return;
      }
      request.userId = USER_ID;
      next();
    },
  },
}));

let server: Server;
let baseUrl: string;

beforeAll(async () => {
  const { default: userRouter } = await import("./user-route.js");
  const app = express();
  app.use(express.json());
  app.use("/users", userRouter);
  server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("Porta efêmera indisponível");
  baseUrl = `http://127.0.0.1:${address.port}`;
});

afterAll(async () => {
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

beforeEach(() => vi.resetAllMocks());

function updateUser(body: object, id = USER_ID, authenticated = true): Promise<Response> {
  return fetch(`${baseUrl}/users/${id}`, {
    method: "PUT",
    headers: {
      "content-type": "application/json",
      ...(authenticated && { authorization: "Bearer session" }),
    },
    body: JSON.stringify(body),
  });
}

describe("Atualização do perfil", () => {
  it("atualiza apenas o nome normalizado do usuário autenticado", async () => {
    const user = { id: USER_ID, name: "Maria Silva", email: "maria@example.com" };
    update.mockResolvedValue(user);

    const response = await updateUser({ name: "  Maria   Silva  ", token_version: 0 });

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual(user);
    expect(update).toHaveBeenCalledWith({ id: USER_ID }, { name: "Maria Silva" });
  });

  it.each([
    { name: "Maria", email: "alterado@example.com" },
    { name: "Maria", email: null },
    { name: " " },
    { name: 42 },
    { name: "a".repeat(121) },
  ])("recusa dado inválido sem escrever no banco", async (body) => {
    expect((await updateUser(body)).status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it("exige autenticação e impede editar o perfil de outra pessoa", async () => {
    expect((await updateUser({ name: "Maria" }, USER_ID, false)).status).toBe(401);
    expect((await updateUser({ name: "Maria" }, "01KXDN4B182DJGAKPX0940H54N")).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });
});
