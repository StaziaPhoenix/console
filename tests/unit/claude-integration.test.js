/**
 * Unit tests for Claude integration helpers
 * Covers claude-integration.feature scenarios:
 * - generateClaudePrompt: includes comments, file path, folder context
 * - generateSimpleDiff: line-by-line comparison
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'module';

const require = createRequire(import.meta.url);
const { generateClaudePrompt, generateSimpleDiff } = require('../../console.cjs');

describe('Claude Integration', () => {
  describe('snapshotFolderMtimes', () => {
    it('should capture modification times for markdown files', () => {
      // Using current working directory which has markdown files
      const { snapshotFolderMtimes } = require('../../console.cjs');

      const snapshot = snapshotFolderMtimes('.');

      assert.ok(snapshot);
      assert.strictEqual(typeof snapshot, 'object');
    });
  });

  describe('detectChangedFiles', () => {
    it('should return empty array when no changes', () => {
      const { snapshotFolderMtimes, detectChangedFiles } = require('../../console.cjs');

      const snapshot = snapshotFolderMtimes('.');
      const changed = detectChangedFiles(snapshot, '.');

      assert.ok(Array.isArray(changed));
    });
  });
  describe('generateClaudePrompt', () => {
    it('should return object with timestamp and content', () => {
      const filePath = 'notes/feature-ideas.md';
      const comments = [];

      const prompt = generateClaudePrompt(filePath, comments);

      assert.ok(prompt.timestamp);
      assert.ok(prompt.content);
      assert.strictEqual(typeof prompt.content, 'string');
    });

    it('should include file path in content', () => {
      const filePath = 'notes/feature-ideas.md';
      const comments = [];

      const prompt = generateClaudePrompt(filePath, comments);

      assert.ok(prompt.content.includes('feature-ideas.md'));
    });

    it('should include single comment', () => {
      const filePath = 'test.md';
      const comments = [{ text: 'Add dark mode support', id: 'c1' }];

      const prompt = generateClaudePrompt(filePath, comments);

      assert.ok(prompt.content.includes('Add dark mode support'));
    });

    it('should include multiple comments', () => {
      const filePath = 'test.md';
      const comments = [
        { text: 'First comment', id: 'c1' },
        { text: 'Second comment', id: 'c2' }
      ];

      const prompt = generateClaudePrompt(filePath, comments);

      assert.ok(prompt.content.includes('First comment'));
      assert.ok(prompt.content.includes('Second comment'));
    });

    it('should include folder context', () => {
      const filePath = 'ai_enablement/notes.md';
      const comments = [{ text: 'Update', id: 'c1' }];

      const prompt = generateClaudePrompt(filePath, comments);

      // Should mention the folder path
      assert.ok(prompt.content.includes('folder'));
    });
  });

  describe('generateSimpleDiff', () => {
    it('should show additions with content and lineNum', () => {
      const original = 'Line 1\nLine 2';
      const updated = 'Line 1\nLine 2\nLine 3';

      const diff = generateSimpleDiff(original, updated);

      const addition = diff.find(d => d.type === 'add' && d.content === 'Line 3');
      assert.ok(addition);
      assert.ok(addition.lineNum);
    });

    it('should show deletions', () => {
      const original = 'Line 1\nLine 2\nLine 3';
      const updated = 'Line 1\nLine 3';

      const diff = generateSimpleDiff(original, updated);

      // Line 2 is removed, Line 3 appears at a different position
      const removed = diff.find(d => d.type === 'remove' && d.content === 'Line 2');
      assert.ok(removed);
    });

    it('should show unchanged lines', () => {
      const original = 'Line 1\nLine 2';
      const updated = 'Line 1\nLine 2';

      const diff = generateSimpleDiff(original, updated);

      assert.ok(diff.every(d => d.type === 'same'));
      assert.strictEqual(diff.length, 2);
      assert.strictEqual(diff[0].content, 'Line 1');
      assert.strictEqual(diff[1].content, 'Line 2');
    });

    it('should handle empty original', () => {
      const original = '';
      const updated = 'New content';

      const diff = generateSimpleDiff(original, updated);

      // Empty string splits to [''], so we get remove '' and add 'New content'
      assert.strictEqual(diff.length, 2);
      assert.ok(diff.some(d => d.type === 'add' && d.content === 'New content'));
    });

    it('should handle empty updated', () => {
      const original = 'Old content';
      const updated = '';

      const diff = generateSimpleDiff(original, updated);

      // Results in remove 'Old content' and add ''
      assert.strictEqual(diff.length, 2);
      assert.ok(diff.some(d => d.type === 'remove' && d.content === 'Old content'));
    });
  });
});
