import { loadConfig } from './config.js';
import { createOidcVerifier } from './auth.js';
import { PostgresSyncStore } from './store.js';
import { buildApp } from './app.js';

const sleep = (ms: number): Promise<void> =>
  new Promise((resolve) => setTimeout(resolve, ms));

async function migrateWithRetry(
  store: PostgresSyncStore,
  attempts = 30,
  delayMs = 2000
): Promise<void> {
  let lastError: unknown;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      await store.migrate();
      return;
    } catch (error) {
      lastError = error;
      console.error(
        `database migration attempt ${attempt}/${attempts} failed; retrying in ${delayMs}ms`
      );
      await sleep(delayMs);
    }
  }
  throw lastError;
}

async function main(): Promise<void> {
  const config = loadConfig();
  const verifier = await createOidcVerifier({
    issuer: config.oidcIssuer,
    audience: config.oidcAudience,
  });
  const store = new PostgresSyncStore(
    config.databaseUrl ? { connectionString: config.databaseUrl } : {}
  );
  if (config.autoMigrate) {
    await migrateWithRetry(store);
  }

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
