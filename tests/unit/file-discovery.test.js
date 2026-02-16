/**
 * Unit tests for file discovery functions
 * Covers file-tree.feature scenarios:
 * - extractTitle with H1, no H1, multiple H1s, empty file
 * - isSupportedFile for .md, .mermaid, unsupported extensions
 * - findMarkdownFiles recursive scan, skip dotfiles, skip node_modules
 * - getMarkdownContent with .mermaid wrapping
 */

import { describe, it, before, after } from 'node:test';
import assert from 'node:assert';
import { createRequire } from 'module';
import { setupTempDir } from '../helpers/temp-dir.js';
import {
  createMarkdownFile,
  createMermaidFile,
  MARKDOWN_WITH_H1,
  MARKDOWN_NO_H1,
  MARKDOWN_MULTIPLE_H1,
  MARKDOWN_EMPTY
} from '../helpers/fixtures.js';

// Import CommonJS console.cjs using createRequire
const require = createRequire(import.meta.url);
const {
  extractTitle,
  findMarkdownFiles,
  isSupportedFile,
  getMarkdownContent
} = require('../../console.cjs');

describe('File Discovery', () => {
  let tempDir, cleanup;

  before(() => {
    const setup = setupTempDir('file-discovery-');
    tempDir = setup.dir;
    cleanup = setup.cleanup;
  });

  after(() => {
    cleanup();
  });

  describe('extractTitle', () => {
    it('should extract title from H1 heading', () => {
      const filePath = createMarkdownFile(tempDir, 'test.md', MARKDOWN_WITH_H1);
      const title = extractTitle(filePath);
      assert.strictEqual(title, 'Test Document');
    });

    it('should use filename when no H1 present', () => {
      const filePath = createMarkdownFile(tempDir, 'no-h1.md', MARKDOWN_NO_H1);
      const title = extractTitle(filePath);
      assert.strictEqual(title, 'no-h1');
    });

    it('should use first H1 when multiple exist', () => {
      const filePath = createMarkdownFile(tempDir, 'multi-h1.md', MARKDOWN_MULTIPLE_H1);
      const title = extractTitle(filePath);
      assert.strictEqual(title, 'First Heading');
    });

    it('should use filename for empty file', () => {
      const filePath = createMarkdownFile(tempDir, 'empty.md', MARKDOWN_EMPTY);
      const title = extractTitle(filePath);
      assert.strictEqual(title, 'empty');
    });

    it('should convert .mermaid filename to Title Case', () => {
      const filePath = createMermaidFile(tempDir, 'my-diagram-name.mermaid', 'graph TD\nA-->B');
      const title = extractTitle(filePath);
      assert.strictEqual(title, 'My Diagram Name');
    });

    it('should handle .mermaid file with multiple hyphens', () => {
      const filePath = createMermaidFile(tempDir, 'complex-file-name-test.mermaid', 'graph LR\nX-->Y');
      const title = extractTitle(filePath);
      assert.strictEqual(title, 'Complex File Name Test');
    });
  });

  describe('isSupportedFile', () => {
    it('should return true for .md files', () => {
      assert.strictEqual(isSupportedFile('test.md'), true);
    });

    it('should return true for .mermaid files', () => {
      assert.strictEqual(isSupportedFile('diagram.mermaid'), true);
    });

    it('should return false for .txt files', () => {
      assert.strictEqual(isSupportedFile('notes.txt'), false);
    });

    it('should return false for .js files', () => {
      assert.strictEqual(isSupportedFile('script.js'), false);
    });

    it('should return false for files without extension', () => {
      assert.strictEqual(isSupportedFile('README'), false);
    });
  });

  describe('findMarkdownFiles', () => {
    it('should find all .md and .mermaid files recursively', () => {
      const { dir, cleanup } = setupTempDir('find-files-');

      // Create file structure
      createMarkdownFile(dir, 'root.md', '# Root');
      createMarkdownFile(dir, 'folder1/file1.md', '# File 1');
      createMarkdownFile(dir, 'folder1/file2.md', '# File 2');
      createMermaidFile(dir, 'folder2/diagram.mermaid', 'graph TD\nA-->B');
      createMarkdownFile(dir, 'folder1/nested/deep.md', '# Deep');

      const files = findMarkdownFiles(dir);
      assert.strictEqual(files.length, 5);

      // Check that files with expected names were found
      // Paths are relative to ROOT_DIR so they'll have ../ prefixes
      assert.ok(files.some(f => f.path.endsWith('folder1/file1.md')));
      assert.ok(files.some(f => f.path.endsWith('folder1/file2.md')));
      assert.ok(files.some(f => f.path.endsWith('folder1/nested/deep.md')));
      assert.ok(files.some(f => f.path.endsWith('folder2/diagram.mermaid')));
      assert.ok(files.some(f => f.path.endsWith('root.md')));

      // Check titles
      assert.ok(files.some(f => f.title === 'File 1'));
      assert.ok(files.some(f => f.title === 'Root'));

      cleanup();
    });

    it('should skip dot-directories', () => {
      const { dir, cleanup } = setupTempDir('skip-dotfiles-');

      // Note: Current implementation skips dot-directories but not dot-files
      createMarkdownFile(dir, '.config/settings.md', '# Settings');
      createMarkdownFile(dir, 'visible.md', '# Visible');

      const files = findMarkdownFiles(dir);
      const paths = files.map(f => f.path);

      // Dot-directories should be skipped
      assert.ok(!paths.some(p => p.includes('.config')));
      // Visible file should be found
      assert.ok(paths.some(p => p.endsWith('visible.md')));

      cleanup();
    });

    it('should skip node_modules directory', () => {
      const { dir, cleanup } = setupTempDir('skip-node-modules-');

      createMarkdownFile(dir, 'node_modules/package/README.md', '# Package');
      createMarkdownFile(dir, 'docs/guide.md', '# Guide');

      const files = findMarkdownFiles(dir);
      const paths = files.map(f => f.path);

      // node_modules directory should be skipped
      assert.ok(!paths.some(p => p.includes('node_modules')));
      // Regular docs directory should be included
      assert.ok(paths.some(p => p.endsWith('docs/guide.md')));

      cleanup();
    });

    it('should include titles for all files', () => {
      const { dir, cleanup } = setupTempDir('with-titles-');

      createMarkdownFile(dir, 'with-title.md', '# My Title');
      createMermaidFile(dir, 'my-diagram.mermaid', 'graph LR\nA-->B');

      const files = findMarkdownFiles(dir);

      const mdFile = files.find(f => f.path.includes('with-title.md'));
      assert.strictEqual(mdFile.title, 'My Title');

      const mermaidFile = files.find(f => f.path.includes('my-diagram.mermaid'));
      assert.strictEqual(mermaidFile.title, 'My Diagram');

      cleanup();
    });
  });

  describe('getMarkdownContent', () => {
    it('should return raw markdown for .md files', () => {
      const filePath = createMarkdownFile(tempDir, 'content.md', MARKDOWN_WITH_H1);
      const content = getMarkdownContent(filePath);
      assert.strictEqual(content, MARKDOWN_WITH_H1);
    });

    it('should wrap .mermaid files in code fence', () => {
      const diagramContent = 'graph TD\n  A-->B\n  B-->C';
      const filePath = createMermaidFile(tempDir, 'flow-diagram.mermaid', diagramContent);
      const content = getMarkdownContent(filePath);

      // Should have H1 title (Title Case)
      assert.ok(content.includes('# Flow Diagram'));

      // Should wrap in mermaid code fence
      assert.ok(content.includes('```mermaid'));
      assert.ok(content.includes(diagramContent));
      assert.ok(content.includes('```'));
    });

    it('should convert kebab-case to Title Case for .mermaid H1', () => {
      const filePath = createMermaidFile(tempDir, 'complex-system-architecture.mermaid', 'graph LR\nX-->Y');
      const content = getMarkdownContent(filePath);
      assert.ok(content.includes('# Complex System Architecture'));
    });
  });
});
