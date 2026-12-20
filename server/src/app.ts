import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import { z } from 'zod';

import type { TokenVerifier } from './auth.js';
import type { SyncStore } from './store.js';

export const DAWARICH_API_KEY_ITEM = 'dawarich-api-key';

const dawarichApiKeyBody = z.object({
  apiKey: z.string().trim().min(1).max(4096),
});

export interface BuildAppOptions {
  verifier: TokenVerifier;
  store: SyncStore;
  logger?: boolean;
}

export function buildApp({
  verifier,
  store,
  logger = true,
}: BuildAppOptions): FastifyInstance {
  const app = Fastify({
    logger:
      logger === false
        ? false
        : {
            redact: ['req.headers.authorization', 'req.headers.cookie'],
          },
  });

  app.decorateRequest('userSub', null);

  // Responses may contain credentials (the Dawarich API key), so nothing
  // should cache them in a browser or intermediary.
  app.addHook('onSend', async (_request, reply, payload) => {
    reply.header('Cache-Control', 'no-store');
    return payload;
  });

  app.setErrorHandler((error, request, reply) => {
    const statusCode = (error as { statusCode?: number }).statusCode;
    const message = error instanceof Error ? error.message : 'bad request';
    if (statusCode && statusCode >= 400 && statusCode < 500) {
      return reply.code(statusCode).send({ error: message });
    }
    request.log.error({ err: error }, 'request failed');
    return reply.code(500).send({ error: 'internal error' });
  });

  const requireAuth = async (
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> => {
    const match = request.headers.authorization?.match(/^Bearer\s+(.+)$/i);
    const token = match?.[1]?.trim();
    if (!token) {
      reply
        .code(401)
        .header('WWW-Authenticate', 'Bearer')
        .send({ error: 'missing bearer token' });
      return;
    }

    try {
      const user = await verifier.verify(token);
      request.userSub = user.sub;
    } catch (error) {
      request.log.warn({ err: error }, 'rejected bearer token');
      reply
        .code(401)
        .header('WWW-Authenticate', 'Bearer')
        .send({ error: 'invalid or expired token' });
    }
  };

  app.get('/healthz', async () => ({ status: 'ok' }));

  app.get(
    '/api/v1/sync/dawarich-api-key',
    { preHandler: requireAuth },
    async (request) => {
      const stored = await store.get(request.userSub!, DAWARICH_API_KEY_ITEM);
      return { apiKey: typeof stored === 'string' ? stored : null };
    }
  );

  app.put(
    '/api/v1/sync/dawarich-api-key',
    { preHandler: requireAuth },
    async (request, reply) => {
      const parsed = dawarichApiKeyBody.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: 'apiKey must be a non-empty string' });
      }
      await store.set(
        request.userSub!,
        DAWARICH_API_KEY_ITEM,
        parsed.data.apiKey
      );
      return { apiKey: parsed.data.apiKey };
    }
  );

  app.delete(
    '/api/v1/sync/dawarich-api-key',
    { preHandler: requireAuth },
    async (request, reply) => {
      await store.delete(request.userSub!, DAWARICH_API_KEY_ITEM);
      return reply.code(204).send();
    }
  );

  return app;
}
