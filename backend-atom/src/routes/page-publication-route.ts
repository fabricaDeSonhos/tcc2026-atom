import type { Request, Response } from 'express';
import { ApplicationRouter } from '@/routes/application-router';
import { routeParam } from '@/routes/request-values';
import middleware from '@/services/auth/middleware';
import { FormError } from '@/services/forms/form-service';
import { formReadRateLimit, formSubmitRateLimit } from '@/services/http/rate-limit.config';
import publication, { type PagePublicationService } from '@/services/pages/page-publication-service';
import realtime, { type PageRealtimePublisher } from '@/services/realtime/page-realtime-publisher';

const status = { validation: 400, forbidden: 403, not_found: 404, conflict: 409, server_error: 500 };

async function send(response: Response, operation: () => Promise<unknown>, code = 200) {
  response.set('Cache-Control', 'no-store');
  try {
    const result = await operation();
    return code === 204 ? response.sendStatus(204) : response.status(code).json(result);
  } catch (error) {
    if (error instanceof FormError) return response.status(status[error.reason]).json({ message: error.message });
    if (typeof error === 'object' && error !== null && 'code' in error && (error.code === 'P2034' || error.code === 'P2002')) {
      return response.status(409).json({ message: 'A publicação mudou. Atualize a tela e tente novamente.' });
    }
    return response.status(500).json({ message: 'Não foi possível acessar a publicação.' });
  }
}

export class PagePublicationOwnerRouter extends ApplicationRouter {
  public constructor(private readonly shares: PagePublicationService = publication) { super(); }

  protected registerRoutes() {
    this.router.get('/:id/publication', middleware.handle, (req, res) =>
      send(res, () => this.shares.status(routeParam(req, 'id'), req.userId!)));
    this.router.post('/:id/publication', middleware.handle, (req, res) =>
      send(res, () => this.shares.publish(routeParam(req, 'id'), req.userId!, req.body?.mode)));
    this.router.delete('/:id/publication', middleware.handle, (req, res) =>
      send(res, () => this.shares.revoke(routeParam(req, 'id'), req.userId!), 204));
  }
}

export class PublicPageRouter extends ApplicationRouter {
  public constructor(private readonly shares: PagePublicationService = publication,
    private readonly events: PageRealtimePublisher = realtime) { super(); }

  protected registerRoutes() {
    this.router.get('/:id', formReadRateLimit, (req, res) =>
      send(res, () => this.shares.read(routeParam(req, 'id'), this.key(req))));
    this.router.get('/:id/forms/:viewId/fields/:fieldKey/relation-options', formReadRateLimit, (req, res) =>
      send(res, () => this.shares.relationOptions(routeParam(req, 'id'), this.key(req), routeParam(req, 'viewId'),
        routeParam(req, 'fieldKey'), {
          ...(typeof req.query.search === 'string' && { search: req.query.search }),
          ...(typeof req.query.cursor === 'string' && { cursor: req.query.cursor }),
          ...(req.query.limit !== undefined && { limit: Number(req.query.limit) }),
        })));
    this.router.post('/:id/forms/:viewId/submissions', formSubmitRateLimit, (req, res) =>
      send(res, async () => {
        const outcome = await this.shares.submit(routeParam(req, 'id'), this.key(req), routeParam(req, 'viewId'),
          req.body?.version, req.header('Idempotency-Key'), req.body);
        if (outcome.realtime) await this.events.rowCreated(outcome.realtime);
        return outcome.result;
      }, 201));
  }

  private key(request: Request) {
    return request.header('X-Cubs-Page-Capability');
  }
}
