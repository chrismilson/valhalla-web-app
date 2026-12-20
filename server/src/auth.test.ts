import test from 'node:test';
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';

import { createOidcVerifier } from './auth.js';

async function startMockIssuer() {
  const { publicKey, privateKey } = await generateKeyPair('RS256');
  const jwk = await exportJWK(publicKey);
  jwk.kid = 'test-key';
  jwk.alg = 'RS256';
  jwk.use = 'sig';

  let issuer = '';
  const server = createServer((request, response) => {
    if (request.url === '/realms/test/.well-known/openid-configuration') {
      response.setHeader('content-type', 'application/json');
      response.end(
        JSON.stringify({
          issuer,
          jwks_uri: `${issuer}/jwks`,
        })
      );
      return;
    }
    if (request.url === '/realms/test/jwks') {
      response.setHeader('content-type', 'application/json');
      response.end(JSON.stringify({ keys: [jwk] }));
      return;
    }
    response.statusCode = 404;
    response.end();
  });

  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = (server.address() as AddressInfo).port;
  issuer = `http://127.0.0.1:${port}/realms/test`;

  const sign = (
    options: {
      sub?: string;
      issuer?: string;
      audience?: string;
      expiresIn?: string | number;
    } = {}
  ) =>
    new SignJWT({})
      .setProtectedHeader({ alg: 'RS256', kid: 'test-key' })
      .setIssuer(options.issuer ?? issuer)
      .setAudience(options.audience ?? 'maps')
      .setSubject(options.sub ?? 'user-123')
      .setIssuedAt()
      .setExpirationTime(options.expiresIn ?? '5m')
      .sign(privateKey);

  return {
    issuer,
    sign,
    close: () =>
      new Promise<void>((resolve, reject) =>
        server.close((error) => (error ? reject(error) : resolve()))
      ),
  };
}

test('validates a token through OIDC discovery and JWKS', async () => {
  const mock = await startMockIssuer();
  try {
    const verifier = await createOidcVerifier({
      issuer: mock.issuer,
      audience: 'maps',
    });
    const token = await mock.sign();
    assert.deepEqual(await verifier.verify(token), { sub: 'user-123' });
  } finally {
    await mock.close();
  }
});

test('rejects wrong audience, issuer and expired tokens', async () => {
  const mock = await startMockIssuer();
  try {
    const verifier = await createOidcVerifier({
      issuer: mock.issuer,
      audience: 'maps',
    });

    await assert.rejects(
      verifier.verify(await mock.sign({ audience: 'other' }))
    );
    await assert.rejects(
      verifier.verify(
        await mock.sign({ issuer: 'https://evil.example/realms/test' })
      )
    );
    await assert.rejects(
      verifier.verify(
        await mock.sign({
          expiresIn: Math.floor(Date.now() / 1000) - 60,
        })
      )
    );
  } finally {
    await mock.close();
  }
});
