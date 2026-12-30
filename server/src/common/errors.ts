import { Catch, HttpException, Logger, type ArgumentsHost, type ExceptionFilter } from '@nestjs/common';
import type { FastifyReply, FastifyRequest } from 'fastify';

/** An error meant for the person using the app. `code` is stable; `message` is English. */
export class AppError extends HttpException {
  constructor(status: number, readonly code: string, message: string) { super(message, status); }
}
export const bad = (code: string, message: string) => new AppError(400, code, message);
export const unauthenticated = (message = 'Please sign in.') => new AppError(401, 'unauthenticated', message);
export const forbidden = (code: string, message: string) => new AppError(403, code, message);
export const notFound = (what: string) => new AppError(404, 'not_found', `${what} not found.`);
export const conflict = (code: string, message: string) => new AppError(409, code, message);

@Catch()
export class ErrorFilter implements ExceptionFilter {
  private readonly log = new Logger('Error');
  catch(e: unknown, host: ArgumentsHost) {
    const http = host.switchToHttp(), reply = http.getResponse<FastifyReply>(), req = http.getRequest<FastifyRequest>();
    const send = (status: number, code: string, message: string) => void reply.status(status).send({ error: { code, message, requestId: req.id } });
    if (e instanceof AppError) return send(e.getStatus(), e.code, e.message);
    if (e instanceof HttpException) {
      const r = e.getResponse() as { message?: string | string[] };
      const m = typeof r === 'object' && r.message ? r.message : e.message;
      return send(e.getStatus(), e.getStatus() === 400 ? 'invalid_input' : 'http_error', Array.isArray(m) ? m.join('; ') : m);
    }
    const x = e as { statusCode?: number; message?: string; code?: string; constraint?: string; stack?: string };
    if (x?.constraint === 'no_overdraft') return send(409, 'insufficient_balance', 'Not enough balance.');
    if (x?.statusCode && x.statusCode >= 400 && x.statusCode < 500) return send(x.statusCode, 'http_error', x.message ?? 'Bad request');
    this.log.error(`${req.id} ${req.method} ${req.url.split('?')[0]} ${x?.code ?? ''} ${x?.stack ?? e}`);
    send(500, 'internal', 'Something went wrong. Please try again.');
  }
}
