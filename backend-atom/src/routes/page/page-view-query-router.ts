import type { Request, Response } from 'express';
import controller, { PageViewQueryController } from '@/controllers/page-view-query-controller';
import { ApplicationRouter } from '@/routes/application-router';
import { authenticatedUserId, routeParam } from '@/routes/request-values';
import middleware from '@/services/auth/middleware';
import { requirePageAccess } from '@/services/auth/page-access-middleware';
import { StatusCode } from '@/services/http/status-code';
import realtime, { PageRealtimePublisher } from '@/services/realtime/page-realtime-publisher';

export class PageViewQueryRouter extends ApplicationRouter {
  constructor(
    private readonly queries: PageViewQueryController = controller,
    private readonly publisher: Pick<PageRealtimePublisher, 'rowsTrashed'> = realtime,
  ) { super(); }
  protected registerRoutes(): void {
    this.router.get('/:id/view-metadata', middleware.handle, requirePageAccess(), this.metadata.bind(this));
    this.router.post('/:id/views/:viewId/query', middleware.handle, requirePageAccess(), this.query.bind(this));
    this.router.post('/:id/views/:viewId/dashboard/query', middleware.handle, requirePageAccess(), this.dashboard.bind(this));
    this.router.post('/:id/views/:viewId/rows/trash', middleware.handle, requirePageAccess(), this.trashGridRows.bind(this));
  }
  private async metadata(request: Request, response: Response): Promise<Response> {
    const result = await this.queries.metadata(routeParam(request, 'id'), authenticatedUserId(request));
    return result.ok ? response.status(StatusCode.OK).json(result.data) : response.status(result.status).json({ message: result.message, ...('code' in result && { code: result.code }) });
  }
  private async query(request: Request, response: Response): Promise<Response> {
    const result = await this.queries.query(routeParam(request, 'id'), routeParam(request, 'viewId'), authenticatedUserId(request), request.body ?? {});
    return result.ok ? response.status(StatusCode.OK).json(result.data) : response.status(result.status).json({ message: result.message, ...('code' in result && { code: result.code }) });
  }
  /**
   * @openapi
   * /api/v1/pages/{id}/views/{viewId}/dashboard/query:
   *   post:
   *     summary: Calcula os widgets do Dashboard ou a prévia de um widget para editores
   *     parameters:
   *       - { in: path, name: id, required: true, schema: { type: string } }
   *       - { in: path, name: viewId, required: true, schema: { type: string } }
   *     responses:
   *       200: { description: Métricas e registros autorizados por widget }
   *       403: { description: O usuário não pode editar o Dashboard para gerar a prévia }
   *       404: { description: Dashboard indisponível }
   */
  private async dashboard(request: Request, response: Response): Promise<Response> {
    response.set('Cache-Control', 'private, no-store');
    const result = await this.queries.dashboard(routeParam(request, 'id'), routeParam(request, 'viewId'), authenticatedUserId(request), request.body ?? {});
    return result.ok ? response.json(result.data) : response.status(result.status).json({ message: result.message });
  }
  private async trashGridRows(request: Request, response: Response): Promise<Response> {
    const pageId = routeParam(request, 'id');
    const userId = authenticatedUserId(request);
    const result = await this.queries.trashGridRows(pageId, routeParam(request, 'viewId'), userId, request.body);
    if (!result.ok) return response.status(result.status).json({ message: result.message, ...(result.code && { code: result.code }) });
    await this.publisher.rowsTrashed(pageId, result.data.deletedRowIds, userId);
    return response.status(StatusCode.OK).json(result.data);
  }
}
