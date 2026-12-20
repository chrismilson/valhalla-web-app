import { createRemoteJWKSet, jwtVerify } from 'jose';

export interface AuthenticatedUser {
  sub: string;
}

export interface TokenVerifier {
  verify(token: string): Promise<AuthenticatedUser>;
}

export interface OidcDiscoveryDocument {
  issuer: string;
  jwks_uri: string;
}

const trimTrailingSlash = (value: string): string => value.replace(/\/+$/, '');

// Fetch the standard OIDC discovery document. The issuer in the document
// must match what we configured (prevents cross-issuer token confusion);
// the JWKS endpoint is taken from there rather than guessed.
export async function discoverOidc(
  issuer: string,
  fetchImpl: typeof fetch = fetch
): Promise<OidcDiscoveryDocument> {
  const expectedIssuer = trimTrailingSlash(issuer);
  const discoveryUrl = `${expectedIssuer}/.well-known/openid-configuration`;
  const response = await fetchImpl(discoveryUrl);
  if (!response.ok) {
    throw new Error(
      `OIDC discovery failed with HTTP ${response.status} for ${discoveryUrl}`
    );
  }

  const document = (await response.json()) as Partial<OidcDiscoveryDocument>;
  if (typeof document.issuer !== 'string' || !document.issuer) {
    throw new Error(
      `OIDC discovery document is missing an issuer: ${discoveryUrl}`
    );
  }
  if (typeof document.jwks_uri !== 'string' || !document.jwks_uri) {
    throw new Error(
      `OIDC discovery document is missing jwks_uri: ${discoveryUrl}`
    );
  }
  if (trimTrailingSlash(document.issuer) !== expectedIssuer) {
    throw new Error(
      `OIDC discovery issuer ${document.issuer} does not match configured issuer ${expectedIssuer}`
    );
  }

  return { issuer: document.issuer, jwks_uri: document.jwks_uri };
}

export async function createOidcVerifier(options: {
  issuer: string;
  audience: string;
  fetchImpl?: typeof fetch;
}): Promise<TokenVerifier> {
  const issuer = trimTrailingSlash(options.issuer);
  const discovery = await discoverOidc(issuer, options.fetchImpl);
  const jwks = createRemoteJWKSet(new URL(discovery.jwks_uri), {
    cooldownDuration: 30_000,
    cacheMaxAge: 10 * 60_000,
  });

  return {
    async verify(token: string): Promise<AuthenticatedUser> {
      const { payload } = await jwtVerify(token, jwks, {
        issuer,
        audience: options.audience,
        clockTolerance: 5,
      });
      if (typeof payload.sub !== 'string' || !payload.sub) {
        throw new Error('Token is missing a subject (sub) claim');
      }
      return { sub: payload.sub };
    },
  };
}
