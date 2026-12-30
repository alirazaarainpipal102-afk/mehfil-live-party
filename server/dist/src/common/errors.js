var __decorate = (this && this.__decorate) || function (decorators, target, key, desc) {
    var c = arguments.length, r = c < 3 ? target : desc === null ? desc = Object.getOwnPropertyDescriptor(target, key) : desc, d;
    if (typeof Reflect === "object" && typeof Reflect.decorate === "function") r = Reflect.decorate(decorators, target, key, desc);
    else for (var i = decorators.length - 1; i >= 0; i--) if (d = decorators[i]) r = (c < 3 ? d(r) : c > 3 ? d(target, key, r) : d(target, key)) || r;
    return c > 3 && r && Object.defineProperty(target, key, r), r;
};
import { Catch, HttpException, Logger } from '@nestjs/common';
/** An error meant for the person using the app. `code` is stable; `message` is English. */
export class AppError extends HttpException {
    code;
    constructor(status, code, message) {
        super(message, status);
        this.code = code;
    }
}
export const bad = (code, message) => new AppError(400, code, message);
export const unauthenticated = (message = 'Please sign in.') => new AppError(401, 'unauthenticated', message);
export const forbidden = (code, message) => new AppError(403, code, message);
export const notFound = (what) => new AppError(404, 'not_found', `${what} not found.`);
export const conflict = (code, message) => new AppError(409, code, message);
let ErrorFilter = class ErrorFilter {
    log = new Logger('Error');
    catch(e, host) {
        const http = host.switchToHttp(), reply = http.getResponse(), req = http.getRequest();
        const send = (status, code, message) => void reply.status(status).send({ error: { code, message, requestId: req.id } });
        if (e instanceof AppError)
            return send(e.getStatus(), e.code, e.message);
        if (e instanceof HttpException) {
            const r = e.getResponse();
            const m = typeof r === 'object' && r.message ? r.message : e.message;
            return send(e.getStatus(), e.getStatus() === 400 ? 'invalid_input' : 'http_error', Array.isArray(m) ? m.join('; ') : m);
        }
        const x = e;
        if (x?.constraint === 'no_overdraft')
            return send(409, 'insufficient_balance', 'Not enough balance.');
        if (x?.statusCode && x.statusCode >= 400 && x.statusCode < 500)
            return send(x.statusCode, 'http_error', x.message ?? 'Bad request');
        this.log.error(`${req.id} ${req.method} ${req.url.split('?')[0]} ${x?.code ?? ''} ${x?.stack ?? e}`);
        send(500, 'internal', 'Something went wrong. Please try again.');
    }
};
ErrorFilter = __decorate([
    Catch()
], ErrorFilter);
export { ErrorFilter };
