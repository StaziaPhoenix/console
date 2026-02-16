/**
 * Unit tests for mermaid file handling
 * Covers mermaid-support.feature scenarios:
 * - .mermaid file wrapping in markdown code fence
 * - Kebab-case to Title Case conversion
 * - Heading generation from filename
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'module';
import { setupTempDir } from '../helpers/temp-dir.js';
import { createMermaidFile } from '../helpers/fixtures.js';

const require = createRequire(import.meta.url);
const { getMarkdownContent, extractTitle } = require('../../console.cjs');

describe('Mermaid Wrapping', () => {
  describe('getMarkdownContent for .mermaid files', () => {
    it('should wrap diagram content in mermaid code fence', () => {
      const { dir, cleanup } = setupTempDir('mermaid-wrap-');
      const diagramContent = 'graph TD\n  A-->B\n  B-->C';
      const filePath = createMermaidFile(dir, 'flow-diagram.mermaid', diagramContent);

      const content = getMarkdownContent(filePath);

      assert.ok(content.includes('```mermaid'));
      assert.ok(content.includes(diagramContent));
      assert.ok(content.includes('```'));

      cleanup();
    });

    it('should add H1 heading with Title Case name', () => {
      const { dir, cleanup } = setupTempDir('mermaid-title-');
      const filePath = createMermaidFile(dir, 'system-architecture.mermaid', 'graph LR\nX-->Y');

      const content = getMarkdownContent(filePath);

      assert.ok(content.includes('# System Architecture'));

      cleanup();
    });

    it('should convert kebab-case to Title Case', () => {
      const { dir, cleanup } = setupTempDir('mermaid-kebab-');
      const filePath = createMermaidFile(dir, 'complex-data-flow.mermaid', 'graph TB\nStart-->End');

      const content = getMarkdownContent(filePath);

      assert.ok(content.includes('# Complex Data Flow'));

      cleanup();
    });
  });

  describe('extractTitle for .mermaid files', () => {
    it('should generate Title Case from filename', () => {
      const { dir, cleanup } = setupTempDir('mermaid-extract-');
      const filePath = createMermaidFile(dir, 'user-authentication-flow.mermaid', 'graph TD');

      const title = extractTitle(filePath);

      assert.strictEqual(title, 'User Authentication Flow');

      cleanup();
    });

    it('should handle single word filenames', () => {
      const { dir, cleanup } = setupTempDir('mermaid-single-');
      const filePath = createMermaidFile(dir, 'architecture.mermaid', 'graph LR');

      const title = extractTitle(filePath);

      assert.strictEqual(title, 'Architecture');

      cleanup();
    });

    it('should handle multiple hyphens correctly', () => {
      const { dir, cleanup } = setupTempDir('mermaid-multi-');
      const filePath = createMermaidFile(dir, 'very-long-diagram-name-here.mermaid', 'graph');

      const title = extractTitle(filePath);

      assert.strictEqual(title, 'Very Long Diagram Name Here');

      cleanup();
    });
  });
});
