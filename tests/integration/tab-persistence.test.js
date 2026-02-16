/**
 * Integration tests for tab state persistence
 * Covers tab-navigation.feature scenarios:
 * - Tab state saved to localStorage (client-side)
 * - Server serves HTML with tab system
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { startTestServer, getRandomPort } from '../helpers/test-server.js';
import { setupTempDir } from '../helpers/temp-dir.js';
import { createMarkdownFile } from '../helpers/fixtures.js';

describe('Tab Persistence', () => {
  let server, baseUrl, cleanup, tempDir;
  const port = getRandomPort();

  before(async () => {
    const setup = setupTempDir('tab-test-');
    tempDir = setup.dir;
    cleanup = setup.cleanup;

    createMarkdownFile(tempDir, 'test.md', '# Test');

    const serverInfo = await startTestServer(port, tempDir);
    server = serverInfo.server;
    baseUrl = serverInfo.baseUrl;
  });

  after(() => {
    if (server) server.kill();
    cleanup();
  });

  it('should include tab navigation in HTML', async () => {
    const response = await fetch(baseUrl);
    const html = await response.text();

    // Should have tab-related elements
    assert.ok(html.includes('tab') || html.includes('Tab') || html.includes('.tab'));
  });

  it('should include localStorage code for persistence', async () => {
    const response = await fetch(baseUrl);
    const html = await response.text();

    // Should have localStorage references for tab state
    assert.ok(html.includes('localStorage'));
  });

  it('should serve complete application HTML', async () => {
    const response = await fetch(baseUrl);
    const html = await response.text();

    assert.strictEqual(response.status, 200);
    assert.ok(html.includes('<html'));
    assert.ok(html.includes('<body'));
    assert.ok(html.includes('</html>'));
  });
});
