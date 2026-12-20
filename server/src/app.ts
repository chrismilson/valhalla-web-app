import Fastify, {
  type FastifyInstance,
  type FastifyReply,
  type FastifyRequest,
} from 'fastify';
import { z } from 'zod';

import type { TokenVerifier } from './auth.js';
import { DEFAULT_HISTORY_RETENTION_DAYS } from './config.js';
import type { SyncStore } from './store.js';

export const DAWARICH_API_KEY_ITEM = 'dawarich-api-key';
export const PINNED_LISTS_ITEM = 'pinned-lists';

const dawarichApiKeyBody = z.object({
  apiKey: z.string().trim().min(1).max(4096),
});

const pinnedLocationSchema = z.object({
  id: z.string().trim().min(1).max(128),
  name: z.string().trim().max(300),
  notes: z.string().max(4000),
  lng: z.number().finite().min(-180).max(180),
  lat: z.number().finite().min(-90).max(90),
});

const pinnedListSchema = z.object({
  id: z.string().trim().min(1).max(128),
  name: z.string().trim().min(1).max(200),
  icon: z.string().trim().min(1).max(64),
  visible: z.boolean().optional(),
  locations: z.array(pinnedLocationSchema).max(5000),
});

const pinnedListsBody = z.object({
  lists: z.array(pinnedListSchema).max(500),
});

const pinnedListsSchema = z.array(pinnedListSchema);

const restoreVersionBody = z.object({
  versionId: z.string().trim().regex(/^\d+$/),
});

export interface BuildAppOptions {
  verifier: TokenVerifier;
  store: SyncStore;
  logger?: boolean;
  historyRetentionDays?: number;
}

export function buildApp({
  verifier,
  store,
  logger = true,
  historyRetentionDays = DEFAULT_HISTORY_RETENTION_DAYS,
}: BuildAppOptions): FastifyInstance {
  if (!Number.isFinite(historyRetentionDays) || historyRetentionDays <= 0) {
    throw new Error('historyRetentionDays must be a positive number');
  }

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

  // Pinned location lists are synced as one per-user document. `null` means
  // the user has never synced any lists; an empty array means they
  // deliberately deleted every list, which must overwrite local state on
  // another browser too.
  app.get(
    '/api/v1/sync/pinned-lists',
    { preHandler: requireAuth },
    async (request) => {
      const stored = await store.get(request.userSub!, PINNED_LISTS_ITEM);
      const parsed = pinnedListsSchema.safeParse(stored);
      return { lists: parsed.success ? parsed.data : null };
    }
  );

  app.put(
    '/api/v1/sync/pinned-lists',
    { preHandler: requireAuth },
    async (request, reply) => {
      const parsed = pinnedListsBody.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({
          error: 'lists must be an array of valid saved location lists',
        });
      }
      await store.setWithHistory(
        request.userSub!,
        PINNED_LISTS_ITEM,
        parsed.data.lists,
        historyRetentionDays
      );
      return { lists: parsed.data.lists };
    }
  );

  app.delete(
    '/api/v1/sync/pinned-lists',
    { preHandler: requireAuth },
    async (request, reply) => {
      await store.delete(request.userSub!, PINNED_LISTS_ITEM);
      return reply.code(204).send();
    }
  );

  app.get(
    '/api/v1/sync/pinned-lists/history',
    { preHandler: requireAuth },
    async (request, reply) => {
      const limitParam = (request.query as { limit?: string }).limit;
      const limit = limitParam === undefined ? 50 : Number(limitParam);
      if (!Number.isInteger(limit) || limit < 1 || limit > 200) {
        return reply
          .code(400)
          .send({ error: 'limit must be an integer between 1 and 200' });
      }
      const entries = await store.listHistory(
        request.userSub!,
        PINNED_LISTS_ITEM,
        limit,
        historyRetentionDays
      );
      const versions = entries.flatMap((entry) => {
        const parsed = pinnedListsSchema.safeParse(entry.value);
        if (!parsed.success) return [];
        return [
          {
            id: entry.id,
            createdAt: entry.createdAt,
            lists: parsed.data,
          },
        ];
      });
      return { versions };
    }
  );

  app.post(
    '/api/v1/sync/pinned-lists/restore',
    { preHandler: requireAuth },
    async (request, reply) => {
      const parsed = restoreVersionBody.safeParse(request.body);
      if (!parsed.success) {
        return reply
          .code(400)
          .send({ error: 'versionId must be a valid history version id' });
      }
      const entry = await store.getHistory(
        request.userSub!,
        PINNED_LISTS_ITEM,
        parsed.data.versionId
      );
      if (!entry) {
        return reply.code(404).send({ error: 'version not found' });
      }
      const version = pinnedListsSchema.safeParse(entry.value);
      if (!version.success) {
        return reply.code(500).send({ error: 'stored version is invalid' });
      }
      await store.setWithHistory(
        request.userSub!,
        PINNED_LISTS_ITEM,
        version.data,
        historyRetentionDays
      );
      return { lists: version.data };
    }
  );

  return app;
}
