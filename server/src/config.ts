export const DEFAULT_HISTORY_RETENTION_DAYS = 30;

export interface ServerConfig {
  host: string;
  port: number;
  oidcIssuer: string;
  oidcAudience: string;
  databaseUrl?: string;
  autoMigrate: boolean;
  historyRetentionDays: number;
}

function requiredEnv(env: NodeJS.ProcessEnv, name: string): string {
  const value = env[name]?.trim();
  if (!value) throw new Error(`${name} is required`);
  return value;
}

function parseHistoryRetentionDays(raw: string | undefined): number {
  const value = raw?.trim();
  if (!value) return DEFAULT_HISTORY_RETENTION_DAYS;
  const days = Number(value);
  if (!Number.isFinite(days) || days <= 0) {
    throw new Error(
      `HISTORY_RETENTION_DAYS must be a positive number of days (got ${JSON.stringify(raw)})`
    );
  }
  return days;
}

function parsePort(raw: string | undefined): number {
  const port = Number(raw ?? '8080');
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error(
      `PORT must be a valid TCP port (got ${JSON.stringify(raw)})`
    );
  }
  return port;
}

// Generic OIDC configuration: the service only knows an issuer URL and the
// audience (client id) its tokens must be issued for. Nothing here is
// Keycloak-specific; discovery supplies the JWKS endpoint.
export function loadConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const oidcIssuer = requiredEnv(env, 'OIDC_ISSUER').replace(/\/+$/, '');
  const oidcClientId = requiredEnv(env, 'OIDC_CLIENT_ID');
  const oidcAudience = env.OIDC_AUDIENCE?.trim() || oidcClientId;

  return {
    host: env.HOST?.trim() || '0.0.0.0',
    port: parsePort(env.PORT),
    oidcIssuer,
    oidcAudience,
    databaseUrl: env.DATABASE_URL?.trim() || undefined,
    autoMigrate: env.DB_AUTO_MIGRATE?.trim().toLowerCase() !== 'false',
    historyRetentionDays: parseHistoryRetentionDays(env.HISTORY_RETENTION_DAYS),
  };
}
