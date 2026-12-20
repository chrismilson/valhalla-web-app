import { loadConfig } from './config.js';
import { createOidcVerifier } from './auth.js';
import { FilesystemSyncStore } from './store.js';
import { buildApp } from './app.js';

async function main(): Promise<void> {
  const config = loadConfig();
  const verifier = await createOidcVerifier({
    issuer: config.oidcIssuer,
    audience: config.oidcAudience,
  });
  const store = new FilesystemSyncStore({ dataDir: config.dataDir });
  await store.init();

  const app = buildApp({
    verifier,
    store,
    historyRetentionDays: config.historyRetentionDays,
  });
  app.addHook('onClose', async () => {
    await store.close();
  });

  const shutdown = (signal: string): void => {
    app.log.info({ signal }, 'shutting down');
    void app.close().then(
      () => process.exit(0),
      () => process.exit(1)
    );
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));

  await app.listen({ host: config.host, port: config.port });
}

await main();
