/**
 * Unit tests for comment storage functions
 * Covers commenting.feature scenarios:
 * - getCommentsPath path construction
 * - Comment file structure (wraps in object with metadata)
 *
 * Note: loadCommentsForFile and saveCommentsForFile use resolveFilePath which
 * requires ROOT_DIR context. These are better tested in integration tests.
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from 'fs';
import { createRequire } from 'module';
import { join } from 'path';

// Import CommonJS console.cjs using createRequire
const require = createRequire(import.meta.url);
const {
  getCommentsPath,
  loadCommentsForFile,
  saveCommentsForFile
} = require('../../console.cjs');

describe('Comment Storage', () => {
  // Use a test directory inside console folder so ROOT_DIR resolution works
  const testDir = join(process.cwd(), 'test-data-comments');

  before(() => {
    mkdirSync(testDir, { recursive: true });
  });

  after(() => {
    try {
      rmSync(testDir, { recursive: true, force: true });
    } catch (err) {
      // Ignore cleanup errors
    }
  });

  describe('getCommentsPath', () => {
    it('should append .comments.json to file path', () => {
      const filePath = '/path/to/document.md';
      const commentsPath = getCommentsPath(filePath);
      assert.strictEqual(commentsPath, '/path/to/document.md.comments.json');
    });

    it('should work with paths without extension', () => {
      const filePath = '/path/to/README';
      const commentsPath = getCommentsPath(filePath);
      assert.strictEqual(commentsPath, '/path/to/README.comments.json');
    });
  });

  describe('loadCommentsForFile', () => {
    it('should return empty array when comments file does not exist', () => {
      const relativePath = 'test-data-comments/no-comments.md';
      writeFileSync(join(process.cwd(), relativePath), '# Test', 'utf-8');

      const comments = loadCommentsForFile(relativePath);
      assert.strictEqual(Array.isArray(comments), true);
      assert.strictEqual(comments.length, 0);
    });

    it('should load valid comments from existing file', () => {
      const relativePath = 'test-data-comments/with-comments.md';
      const fullPath = join(process.cwd(), relativePath);
      writeFileSync(fullPath, '# Test', 'utf-8');

      // Create comments file with proper structure
      const commentsData = {
        file: 'with-comments.md',
        comments: [
          { id: 'c1', text: 'First comment', timestamp: Date.now(), lastModified: Date.now() },
          { id: 'c2', text: 'Second comment', timestamp: Date.now(), lastModified: Date.now() }
        ],
        lastModified: new Date().toISOString()
      };
      writeFileSync(`${fullPath}.comments.json`, JSON.stringify(commentsData, null, 2), 'utf-8');

      const comments = loadCommentsForFile(relativePath);
      assert.strictEqual(comments.length, 2);
      assert.strictEqual(comments[0].id, 'c1');
      assert.strictEqual(comments[0].text, 'First comment');
      assert.strictEqual(comments[1].id, 'c2');
      assert.strictEqual(comments[1].text, 'Second comment');
    });

    it('should return empty array for corrupt JSON', () => {
      const relativePath = 'test-data-comments/corrupt.md';
      const fullPath = join(process.cwd(), relativePath);
      writeFileSync(fullPath, '# Test', 'utf-8');
      writeFileSync(`${fullPath}.comments.json`, '{ invalid json', 'utf-8');

      const comments = loadCommentsForFile(relativePath);
      assert.strictEqual(Array.isArray(comments), true);
      assert.strictEqual(comments.length, 0);
    });

    it('should handle empty comments array', () => {
      const relativePath = 'test-data-comments/empty-array.md';
      const fullPath = join(process.cwd(), relativePath);
      writeFileSync(fullPath, '# Test', 'utf-8');

      const commentsData = {
        file: 'empty-array.md',
        comments: [],
        lastModified: new Date().toISOString()
      };
      writeFileSync(`${fullPath}.comments.json`, JSON.stringify(commentsData), 'utf-8');

      const comments = loadCommentsForFile(relativePath);
      assert.strictEqual(Array.isArray(comments), true);
      assert.strictEqual(comments.length, 0);
    });
  });

  describe('saveCommentsForFile', () => {
    it('should create new comments file with proper structure', () => {
      const relativePath = 'test-data-comments/save-new.md';
      const fullPath = join(process.cwd(), relativePath);
      writeFileSync(fullPath, '# Test', 'utf-8');

      const comments = [
        { id: 'c1', text: 'Test comment', timestamp: 1234567890000, lastModified: 1234567890000 }
      ];

      saveCommentsForFile(relativePath, comments);

      const commentsPath = `${fullPath}.comments.json`;
      assert.strictEqual(existsSync(commentsPath), true);

      const savedContent = readFileSync(commentsPath, 'utf-8');
      const parsed = JSON.parse(savedContent);

      // Check structure
      assert.ok(parsed.file);
      assert.ok(parsed.comments);
      assert.ok(parsed.lastModified);
      assert.strictEqual(parsed.comments.length, 1);
      assert.strictEqual(parsed.comments[0].id, 'c1');
      assert.strictEqual(parsed.comments[0].text, 'Test comment');
    });

    it('should preserve comment metadata', () => {
      const relativePath = 'test-data-comments/save-metadata.md';
      const fullPath = join(process.cwd(), relativePath);
      writeFileSync(fullPath, '# Test', 'utf-8');

      const timestamp = 1700000000000;
      const lastModified = 1700001000000;
      const comments = [{
        id: 'c1',
        text: 'Test',
        timestamp,
        lastModified
      }];

      saveCommentsForFile(relativePath, comments);
      const loaded = loadCommentsForFile(relativePath);

      assert.strictEqual(loaded[0].timestamp, timestamp);
      assert.strictEqual(loaded[0].lastModified, lastModified);
    });
  });
});
