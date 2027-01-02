import type { NestFastifyApplication } from '@nestjs/platform-fastify';

const MB = 1024 * 1024;
export const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/gif'];
export const SOUND = 'audio/mp4';
/** The only routes that read an image, or a voice note, as the body: the largest file, and who sends it. Everything else keeps the small limit for JSON. */
const UPLOADS: Record<string, { max: number; by: 'user' | 'admin' }> = {
  '/v1/admin/media': { max: 8 * MB, by: 'admin' },
  '/v1/me/attachments': { max: 3 * MB, by: 'user' },
  '/v1/me/voice-notes': { max: 1 * MB, by: 'user' },
  '/v1/me/pictures': { max: 3 * MB, by: 'user' },
  '/v1/files/receipt': { max: 2 * MB, by: 'user' },
  '/v1/files/payout-proof': { max: 2 * MB, by: 'user' },
  '/v1/admin/files/payout-proof': { max: 2 * MB, by: 'admin' },
};

/** Refuses a picture before reading it when the route takes none, nobody is signed in, or it is too large. The access guard then checks the sign-in itself. */
export function acceptImages(app: NestFastifyApplication) {
  app.getHttpAdapter().getInstance().addHook('onRequest', async (req, reply) => {
    if (!/^(image\/|audio\/mp4)/.test(String(req.headers['content-type'] ?? ''))) return;
    const refuse = (status: number, code: string, message: string) => reply.status(status).send({ error: { code, message, requestId: req.id } });
    const u = req.method === 'POST' ? UPLOADS[req.url.split('?')[0]] : undefined, size = Number(req.headers['content-length']);
    const signedIn = u?.by === 'admin' ? /mehfil_admin=/.test(req.headers.cookie ?? '') : /^Bearer ./.test(req.headers.authorization ?? '');
    if (!u || !signedIn) return refuse(401, 'unauthenticated', 'Please sign in.');
    if (!Number.isInteger(size)) return refuse(411, 'length_required', 'The size of the file is missing.');
    if (size > u.max) return refuse(413, 'too_large', `The file can be at most ${u.max / MB} MB.`);
  });
  app.useBodyParser([...IMAGE_TYPES, SOUND], { bodyLimit: Math.max(...Object.values(UPLOADS).map((u) => u.max)) }, (_req, body, done) => done(null, body));
}
