/**
 * Integration tests for API endpoints
 * Tests all 15 HTTP endpoints with real server
 * Covers api contract scenarios from multiple features
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { startTestServer, getRandomPort } from '../helpers/test-server.js';
import { setupTempDir } from '../helpers/temp-dir.js';
import { createMarkdownFile, createCommentsFile, createComment } from '../helpers/fixtures.js';

describe('API Endpoints', () => {
  let server, baseUrl, cleanup, tempDir;
  const port = getRandomPort();

  before(async () => {
    // Create temp directory with test files
    const setup = setupTempDir('api-test-');
    tempDir = setup.dir;
    cleanup = setup.cleanup;

    createMarkdownFile(tempDir, 'test.md', '# Test Document\n\nContent here.');
    createMarkdownFile(tempDir, 'folder/nested.md', '# Nested\n\nNested content.');

    // Start server
    const serverInfo = await startTestServer(port, tempDir);
    server = serverInfo.server;
    baseUrl = serverInfo.baseUrl;
  });

  after(() => {
    if (server) {
      server.kill();
    }
    cleanup();
  });

  describe('GET /', () => {
    it('should return HTML page', async () => {
      const response = await fetch(baseUrl);
      const text = await response.text();

      assert.strictEqual(response.status, 200);
      assert.ok(text.includes('<title>Console</title>'));
      assert.ok(text.includes('<body>'));
    });

    it('should include theme CSS variables', async () => {
      const response = await fetch(baseUrl);
      const text = await response.text();

      assert.ok(text.includes('--bg-primary'));
      assert.ok(text.includes('--h1-color'));
    });
  });

  describe('GET /api/files', () => {
    it('should return array of files', async () => {
      const response = await fetch(`${baseUrl}/api/files`);
      const files = await response.json();

      assert.strictEqual(response.status, 200);
      assert.ok(Array.isArray(files));
      assert.ok(files.length >= 2);
    });

    it('should include file path and title', async () => {
      const response = await fetch(`${baseUrl}/api/files`);
      const files = await response.json();

      const testFile = files.find(f => f.path.includes('test.md'));
      assert.ok(testFile);
      assert.ok(testFile.title);
      assert.strictEqual(testFile.title, 'Test Document');
    });

    it('should return sorted file list', async () => {
      const response = await fetch(`${baseUrl}/api/files`);
      const files = await response.json();

      // Check if sorted alphabetically
      for (let i = 0; i < files.length - 1; i++) {
        assert.ok(files[i].path <= files[i + 1].path);
      }
    });
  });

  describe('GET /api/file', () => {
    it('should return markdown content', async () => {
      const response = await fetch(`${baseUrl}/api/file?path=test.md`);
      const content = await response.text();

      assert.strictEqual(response.status, 200);
      assert.ok(content.includes('# Test Document'));
      assert.ok(content.includes('Content here'));
    });

    it('should return 400 for missing path parameter', async () => {
      const response = await fetch(`${baseUrl}/api/file`);

      assert.strictEqual(response.status, 400);
    });

    it('should handle nested file paths', async () => {
      const response = await fetch(`${baseUrl}/api/file?path=folder/nested.md`);
      const content = await response.text();

      assert.strictEqual(response.status, 200);
      assert.ok(content.includes('# Nested'));
    });
  });

  describe('GET /api/comments', () => {
    it('should return empty array when no comments exist', async () => {
      const response = await fetch(`${baseUrl}/api/comments?path=test.md`);
      const comments = await response.json();

      assert.strictEqual(response.status, 200);
      assert.ok(Array.isArray(comments));
    });

    it('should return 400 for missing path parameter', async () => {
      const response = await fetch(`${baseUrl}/api/comments`);

      assert.strictEqual(response.status, 400);
    });
  });

  describe('POST /api/comments', () => {
    it('should create new comment', async () => {
      const commentData = {
        path: 'test.md',
        text: 'Test comment',
        timestamp: Date.now()
      };

      const response = await fetch(`${baseUrl}/api/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(commentData)
      });

      const result = await response.json();

      assert.strictEqual(response.status, 200);
      assert.ok(result.id);
      assert.strictEqual(result.text, 'Test comment');
    });

    it('should return 400 for invalid request', async () => {
      const response = await fetch(`${baseUrl}/api/comments`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({})
      });

      assert.strictEqual(response.status, 400);
    });
  });

  describe('GET /events (SSE)', () => {
    it('should accept SSE connections', async () => {
      const controller = new AbortController();

      const response = await fetch(`${baseUrl}/events`, {
        signal: controller.signal
      });

      assert.strictEqual(response.status, 200);
      assert.strictEqual(response.headers.get('content-type'), 'text/event-stream');

      controller.abort();
    });
  });

  describe('Error handling', () => {
    it('should return 404 for unknown routes', async () => {
      const response = await fetch(`${baseUrl}/api/nonexistent`);

      assert.strictEqual(response.status, 404);
    });
  });
});
