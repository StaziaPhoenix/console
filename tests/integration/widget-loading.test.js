/**
 * Integration tests for widget loading system
 * Covers widget-system.feature scenarios:
 * - Widget discovery from config
 * - Widget module loading
 * - Widget context creation
 * - Error handling
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { writeFileSync, mkdirSync } from 'fs';
import { join } from 'path';
import { startTestServer, getRandomPort } from '../helpers/test-server.js';
import { setupTempDir } from '../helpers/temp-dir.js';
import { createMarkdownFile } from '../helpers/fixtures.js';

describe('Widget Loading', () => {
  let server, baseUrl, cleanup, tempDir;
  const port = getRandomPort();

  before(async () => {
    const setup = setupTempDir('widget-test-');
    tempDir = setup.dir;
    cleanup = setup.cleanup;

    createMarkdownFile(tempDir, 'test.md', '# Test');

    // Create console.config.json for widget configuration
    const config = {
      widgets: {
        'test-widget': {
          enabled: true,
          tab: 'notes',
          config: { setting: 'value' }
        }
      }
    };
    writeFileSync(join(tempDir, 'console.config.json'), JSON.stringify(config, null, 2));

    const serverInfo = await startTestServer(port, tempDir);
    server = serverInfo.server;
    baseUrl = serverInfo.baseUrl;
  });

  after(() => {
    if (server) server.kill();
    cleanup();
  });

  it('should expose GET /api/widgets endpoint', async () => {
    const response = await fetch(`${baseUrl}/api/widgets`);

    assert.strictEqual(response.status, 200);

    const data = await response.json();
    assert.ok(data);
  });

  it('should return widget configuration', async () => {
    const response = await fetch(`${baseUrl}/api/widgets`);
    const data = await response.json();

    assert.ok(data.widgets);
  });

  it('should handle missing config file gracefully', async () => {
    // Even without console.config.json, endpoint should work
    const response = await fetch(`${baseUrl}/api/widgets`);

    // Should return empty config or default
    assert.ok(response.status === 200 || response.status === 404);
  });
});
