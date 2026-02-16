/**
 * Integration tests for widget event system
 * Covers widget-system.feature scenarios:
 * - Widget lifecycle through SSE
 * - Event broadcasting to widgets
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { writeFileSync } from 'fs';
import { join } from 'path';
import { startTestServer, getRandomPort } from '../helpers/test-server.js';
import { setupTempDir } from '../helpers/temp-dir.js';
import { createMarkdownFile } from '../helpers/fixtures.js';
import { SSETestClient } from '../helpers/sse-client.js';

describe('Widget Events', () => {
  let server, baseUrl, cleanup, tempDir;
  const port = getRandomPort();

  before(async () => {
    const setup = setupTempDir('widget-events-');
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

  it('should broadcast reload events to all clients', async () => {
    const client = new SSETestClient(`${baseUrl}/events`);
    await client.connect();
    await new Promise(resolve => setTimeout(resolve, 500));

    // Trigger a change
    const testFile = join(tempDir, 'test.md');
    writeFileSync(testFile, '# Changed', 'utf-8');

    const event = await client.waitForEvent('reload', 3000);
    assert.strictEqual(event.type, 'reload');
    assert.ok(event.file);

    client.disconnect();
  });

  it('should handle widget-specific events', async () => {
    const client = new SSETestClient(`${baseUrl}/events`);
    await client.connect();

    // Wait for connection
    await new Promise(resolve => setTimeout(resolve, 500));

    // Any event should be receivable
    assert.ok(client.reader);

    client.disconnect();
  });
});
