import 'fastify';

declare module 'fastify' {
  interface FastifyRequest {
    userSub: string | null;
  }
}
