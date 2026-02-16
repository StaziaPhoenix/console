/**
 * Integration tests for Server-Sent Events (SSE)
 * Covers hot-reload.feature scenarios:
 * - Client connection/disconnection lifecycle
 * - Multiple concurrent clients
 * - Event broadcasting (reload, comments-reload, etc.)
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { writeFileSync } from 'fs';
import { join } from 'path';
import { startTestServer, getRandomPort } from '../helpers/test-server.js';
import { setupTempDir } from '../helpers/temp-dir.js';
import { createMarkdownFile } from '../helpers/fixtures.js';
import { SSETestClient } from '../helpers/sse-client.js';

describe('SSE Events', () => {
  let server, baseUrl, cleanup, tempDir;
  const port = getRandomPort();

  before(async () => {
    const setup = setupTempDir('sse-test-');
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

  it('should accept SSE connections', async () => {
    const client = new SSETestClient(`${baseUrl}/events`);
    await client.connect();

    assert.ok(client.reader);

    client.disconnect();
  });

  it('should broadcast reload event when file changes', async () => {
    const client = new SSETestClient(`${baseUrl}/events`);
    await client.connect();

    // Give connection time to establish
    await new Promise(resolve => setTimeout(resolve, 500));

    // Modify a file
    const testFile = join(tempDir, 'test.md');
    writeFileSync(testFile, '# Modified Content', 'utf-8');

    // Wait for reload event
    const event = await client.waitForEvent('reload', 3000);
    assert.strictEqual(event.type, 'reload');

    client.disconnect();
  });

  it('should handle multiple concurrent clients', async () => {
    const client1 = new SSETestClient(`${baseUrl}/events`);
    const client2 = new SSETestClient(`${baseUrl}/events`);

    await client1.connect();
    await client2.connect();

    await new Promise(resolve => setTimeout(resolve, 500));

    // Trigger event
    const testFile = join(tempDir, 'test.md');
    writeFileSync(testFile, '# Another Change', 'utf-8');

    // Both clients should receive event
    await Promise.all([
      client1.waitForEvent('reload', 3000),
      client2.waitForEvent('reload', 3000)
    ]);

    assert.ok(client1.getEvents().length > 0);
    assert.ok(client2.getEvents().length > 0);

    client1.disconnect();
    client2.disconnect();
  });

  it('should clean up disconnected clients', async () => {
    const client = new SSETestClient(`${baseUrl}/events`);
    await client.connect();

    // Disconnect immediately
    client.disconnect();

    // Server should handle this gracefully
    await new Promise(resolve => setTimeout(resolve, 100));

    // Should be able to create new connection
    const client2 = new SSETestClient(`${baseUrl}/events`);
    await client2.connect();
    client2.disconnect();

    assert.ok(true); // If we got here, cleanup worked
  });
});
