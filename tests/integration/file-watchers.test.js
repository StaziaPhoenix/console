/**
 * Integration tests for file watching system
 * Covers hot-reload.feature scenarios:
 * - Watcher creation on server startup
 * - File change detection
 * - Comment file watching
 * - Watcher rebuild for new files
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { writeFileSync } from 'fs';
import { join } from 'path';
import { startTestServer, getRandomPort } from '../helpers/test-server.js';
import { setupTempDir } from '../helpers/temp-dir.js';
import { createMarkdownFile, createCommentsFile } from '../helpers/fixtures.js';
import { SSETestClient } from '../helpers/sse-client.js';

describe('File Watchers', () => {
  let server, baseUrl, cleanup, tempDir;
  const port = getRandomPort();

  before(async () => {
    const setup = setupTempDir('watcher-test-');
    tempDir = setup.dir;
    cleanup = setup.cleanup;

    createMarkdownFile(tempDir, 'watched.md', '# Watched File');

    const serverInfo = await startTestServer(port, tempDir);
    server = serverInfo.server;
    baseUrl = serverInfo.baseUrl;
  });

  after(() => {
    if (server) server.kill();
    cleanup();
  });

  it('should watch markdown files created before startup', async () => {
    const client = new SSETestClient(`${baseUrl}/events`);
    await client.connect();
    await new Promise(resolve => setTimeout(resolve, 500));

    // Modify existing file
    const watchedFile = join(tempDir, 'watched.md');
    writeFileSync(watchedFile, '# Modified', 'utf-8');

    const event = await client.waitForEvent('reload', 3000);
    assert.strictEqual(event.type, 'reload');

    client.disconnect();
  });

  it('should detect changes to comment files', async () => {
    const mdFile = join(tempDir, 'with-comments.md');
    createMarkdownFile(tempDir, 'with-comments.md', '# Test');
    createCommentsFile(mdFile, [{ id: 'c1', text: 'Comment', timestamp: Date.now() }]);

    // Wait for watchers to update
    await new Promise(resolve => setTimeout(resolve, 1000));

    const client = new SSETestClient(`${baseUrl}/events`);
    await client.connect();
    await new Promise(resolve => setTimeout(resolve, 500));

    // Modify comments
    createCommentsFile(mdFile, [
      { id: 'c1', text: 'Updated', timestamp: Date.now() }
    ]);

    const event = await client.waitForEvent('comments-reload', 3000);
    assert.strictEqual(event.type, 'comments-reload');

    client.disconnect();
  });

  it('should handle rapid file changes', async () => {
    const client = new SSETestClient(`${baseUrl}/events`);
    await client.connect();
    await new Promise(resolve => setTimeout(resolve, 500));

    const testFile = join(tempDir, 'watched.md');

    // Make multiple rapid changes
    for (let i = 0; i < 3; i++) {
      writeFileSync(testFile, `# Change ${i}`, 'utf-8');
      await new Promise(resolve => setTimeout(resolve, 100));
    }

    // Should have received reload events
    await new Promise(resolve => setTimeout(resolve, 1000));
    const events = client.getEvents();
    const reloadEvents = events.filter(e => e.type === 'reload');

    assert.ok(reloadEvents.length > 0);

    client.disconnect();
  });
});
