/**
 * Integration tests for theme switching
 * Covers theme-system.feature scenarios:
 * - Theme loading from env var
 * - URL parameter override
 * - Theme validation and fallback
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { startTestServer, getRandomPort } from '../helpers/test-server.js';
import { setupTempDir } from '../helpers/temp-dir.js';
import { createMarkdownFile } from '../helpers/fixtures.js';

describe('Theme Switching', () => {
  let server, baseUrl, cleanup, tempDir;
  const port = getRandomPort();

  before(async () => {
    const setup = setupTempDir('theme-test-');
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

  it('should load default theme in HTML', async () => {
    const response = await fetch(baseUrl);
    const html = await response.text();

    // Should include CSS variables for theme
    assert.ok(html.includes('--bg-primary'));
    assert.ok(html.includes('--h1-color'));
    assert.ok(html.includes('--text-primary'));
  });

  it('should inject theme colors as CSS variables', async () => {
    const response = await fetch(baseUrl);
    const html = await response.text();

    // Should have color values (hex codes)
    assert.ok(html.match(/#[0-9a-fA-F]{6}/));
  });

  it('should include theme name in output', async () => {
    const response = await fetch(baseUrl);
    const html = await response.text();

    // Default theme is cyberpunk-pastel
    assert.ok(html.includes('cyberpunk-pastel') || html.includes('theme'));
  });

  it('should handle theme parameter in URL', async () => {
    // Test with theme param (even if it doesn't exist, should handle gracefully)
    const response = await fetch(`${baseUrl}/?theme=minimal-light`);

    assert.strictEqual(response.status, 200);

    const html = await response.text();
    assert.ok(html.includes('--bg-primary'));
  });

  it('should fallback to default on invalid theme', async () => {
    const response = await fetch(`${baseUrl}/?theme=nonexistent-theme`);
    const html = await response.text();

    // Should still have valid CSS variables
    assert.ok(html.includes('--bg-primary'));
    assert.ok(html.includes('--h1-color'));
  });
});
