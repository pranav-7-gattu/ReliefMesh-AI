import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildApiUrl } from './apiUrl';

test('buildApiUrl uses the configured backend and preserves same-origin fallback', () => {
  assert.equal(
    buildApiUrl('/api/health', 'https://reliefmeshserver-production.up.railway.app/'),
    'https://reliefmeshserver-production.up.railway.app/api/health'
  );
  assert.equal(buildApiUrl('/api/health', ''), '/api/health');
});
