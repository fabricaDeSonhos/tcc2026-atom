import type { Request, Response } from "express";
import userController from "@/controllers/user-controller";
import type { Schema } from "@/db/schemas/index";
import type { Input } from "@/db/schemas/inputs";
import { BaseRouter } from "@routes/base-router";
import type { RouteOperation } from "@/routes/types/router.types";
import middleware from "@/services/auth/middleware";
import ownership from "@/services/auth/ownership";
import { StatusCode } from "@/services/http/status-code";




export class UserRouter extends BaseRouter<Schema.User> {
  protected readonly resourceName = "User";

  constructor() {
    // Todas as operações exigem autenticação; as que operam sobre um /:id
    // exigem também que o recurso seja do próprio usuário (ownership.self).
    super(userController, {
      all: [middleware.handle],
      get: [middleware.handle, ownership.self],
      update: [middleware.handle, ownership.self],
      delete: [middleware.handle, ownership.self],
    });
  }

  // Users é collection de referência para as demais: a criação fica desabilitada
  // aqui -- usuários entram exclusivamente pelo fluxo de POST /auth/register.
  protected override enabledOperations(): Set<RouteOperation> {
    return new Set<RouteOperation>(["all", "get", "update", "delete"]);
  }

  // "all" é escopado ao token: retorna apenas o próprio usuário autenticado,
  // nunca a lista completa de usuários.
  protected override async all(req: Request, res: Response): Promise<Response> {
    const user = await this.controller.get({ id: req.userId } as unknown as LookupValues<Schema.User>);

    return res.status(StatusCode.OK).json(user ? [user] : []);
  }

  /**
   * @openapi
   * /users/{id}:
   *   put:
   *     summary: Atualiza o nome do próprio perfil
   *     tags: [Users]
   *     security: [{ bearerAuth: [] }]
   *     parameters:
   *       - in: path
   *         name: id
   *         required: true
   *         schema: { type: string }
   *     requestBody:
   *       required: true
   *       content:
   *         application/json:
   *           schema:
   *             type: object
   *             required: [name]
   *             properties:
   *               name: { type: string, minLength: 1, maxLength: 120 }
   *     responses:
   *       200: { description: Perfil atualizado }
   *       400: { description: Nome inválido ou tentativa de editar o e-mail }
   *       401: { description: Sessão inválida }
   *       403: { description: Perfil de outro usuário }
   *       404: { description: Usuário não encontrado }
   */
  protected override async update(req: Request, res: Response): Promise<Response> {
    const { name, email } = (req.body ?? {}) as { name?: unknown; email?: unknown };
    if (email !== undefined) {
      return res.status(StatusCode.BAD_REQUEST).json({ message: "O e-mail da conta não pode ser alterado" });
    }
    const cleanName = typeof name === "string" ? name.trim().replace(/\s+/g, " ") : "";
    if (!cleanName || cleanName.length > 120) {
      return res.status(StatusCode.BAD_REQUEST).json({ message: "Informe um nome de até 120 caracteres" });
    }

    const payload: Input.UpdateUser = { name: cleanName };
    const item = await this.controller.update(
      { id: req.userId } as unknown as LookupValues<Schema.User>,
      payload,
    );

    if (!item) {
      return res.status(StatusCode.NOT_FOUND).json({ message: `"${this.resourceName}" não encontrado ou falha ao atualizar` });
    }

    return res.status(StatusCode.OK).json(item);
  }
}

export default new UserRouter().build();
