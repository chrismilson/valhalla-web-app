import test from 'node:test';
import assert from 'node:assert/strict';

import { DEFAULT_HISTORY_RETENTION_DAYS, loadConfig } from './config.js';

const baseEnv = {
  OIDC_ISSUER: 'https://login.example.com/realms/test',
  OIDC_CLIENT_ID: 'maps',
};

test('defaults pinned-list history retention to 30 days', () => {
  const config = loadConfig({ ...baseEnv });
  assert.equal(config.historyRetentionDays, DEFAULT_HISTORY_RETENTION_DAYS);
  assert.equal(config.historyRetentionDays, 30);
});

test('defaults dataDir to /data and accepts an override', () => {
  assert.equal(loadConfig({ ...baseEnv }).dataDir, '/data');
  assert.equal(
    loadConfig({ ...baseEnv, DATA_DIR: ' /var/lib/maps-sync ' }).dataDir,
    '/var/lib/maps-sync'
  );
});

test('accepts a configurable retention period in days', () => {
  const config = loadConfig({ ...baseEnv, HISTORY_RETENTION_DAYS: '7.5' });
  assert.equal(config.historyRetentionDays, 7.5);
});

test('rejects a non-positive or non-numeric retention period', () => {
  for (const value of ['0', '-1', 'abc', 'Infinity']) {
    assert.throws(
      () => loadConfig({ ...baseEnv, HISTORY_RETENTION_DAYS: value }),
      /HISTORY_RETENTION_DAYS must be a positive number/
    );
  }
});
