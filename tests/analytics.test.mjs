import assert from 'node:assert/strict';
import { test } from 'node:test';
import { startAnalytics } from '../src/analytics.js';

test('Local and offline previews never load analytics', () => {
  for (const origin of ['null', 'http://localhost:5173', 'http://127.0.0.1:54583', 'https://example.com']) {
    startAnalytics({ location: { origin } });
  }
});

test('The public site loads one Cloudflare module with only its site token', () => {
  const scripts = [];
  const site = {
    location: { origin: 'https://averbu.ch' },
    document: {
      querySelector: () => scripts[0],
      createElement: tag => ({ tag, dataset: {} }),
      head: { append: script => scripts.push(script) },
    },
  };
  startAnalytics(site);
  startAnalytics(site);
  assert.equal(scripts.length, 1);
  const [script] = scripts;
  assert.equal(script.tag, 'script');
  assert.equal(script.type, 'module');
  assert.equal(script.src, 'https://static.cloudflareinsights.com/beacon.min.js');
  const config = JSON.parse(script.dataset.cfBeacon);
  assert.deepEqual(Object.keys(config), ['token']);
  assert.match(config.token, /^[0-9a-f]{32}$/);
});
