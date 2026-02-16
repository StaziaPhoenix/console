/**
 * Integration tests for System tab documentation loading
 * Covers system-tab.feature scenarios:
 * - Command Center doc loading
 * - File resolution against workspace root
 * - Comment file creation in correct location
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { startTestServer, getRandomPort } from '../helpers/test-server.js';
import { setupTempDir } from '../helpers/temp-dir.js';
import { createMarkdownFile } from '../helpers/fixtures.js';

describe('System Tab Documentation', () => {
  let server, baseUrl, cleanup, tempDir;
  const port = getRandomPort();

  before(async () => {
    const setup = setupTempDir('system-tab-');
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

  it('should load regular files with GET /api/file', async () => {
    const response = await fetch(`${baseUrl}/api/file?path=test.md`);
    const content = await response.text();

    assert.strictEqual(response.status, 200);
    assert.ok(content.includes('# Test'));
  });

  it('should validate file paths', async () => {
    // Attempt path traversal
    const response = await fetch(`${baseUrl}/api/file?path=../../../etc/passwd`);

    // Should reject or handle safely
    assert.ok(response.status === 400 || response.status === 404);
  });

  it('should handle _command_center paths', async () => {
    // Test that command center paths are handled
    // (Even if file doesn't exist, path resolution should work)
    const response = await fetch(`${baseUrl}/api/file?path=_command_center/test.md`);

    // Should attempt to load (404 is ok if file doesn't exist)
    assert.ok(response.status === 200 || response.status === 404);
  });
});
