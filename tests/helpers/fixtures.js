/**
 * Test fixture creation utilities
 * Create markdown files, comments, themes, and other test data
 */

import { writeFileSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';

/**
 * Create a markdown file in the given directory
 * @param {string} dir - Base directory
 * @param {string} relativePath - Relative path to file (e.g., 'notes/test.md')
 * @param {string} content - File content
 */
function createMarkdownFile(dir, relativePath, content) {
  const fullPath = join(dir, relativePath);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content, 'utf-8');
  return fullPath;
}

/**
 * Create a .mermaid file
 */
function createMermaidFile(dir, relativePath, content) {
  const fullPath = join(dir, relativePath);
  mkdirSync(dirname(fullPath), { recursive: true });
  writeFileSync(fullPath, content, 'utf-8');
  return fullPath;
}

/**
 * Create a comments JSON file
 * @param {string} markdownPath - Path to the markdown file (will append .comments.json)
 * @param {Array} comments - Array of comment objects
 */
function createCommentsFile(markdownPath, comments) {
  const commentsPath = `${markdownPath}.comments.json`;
  const data = {
    file: require('path').basename(markdownPath),
    comments: comments,
    lastModified: new Date().toISOString()
  };
  writeFileSync(commentsPath, JSON.stringify(data, null, 2), 'utf-8');
  return commentsPath;
}

/**
 * Create a theme JSON file
 * @param {string} dir - Themes directory
 * @param {string} themeName - Name of the theme
 * @param {object} themeData - Theme configuration object
 */
function createThemeFile(dir, themeName, themeData) {
  mkdirSync(dir, { recursive: true });
  const themePath = join(dir, `${themeName}.json`);
  writeFileSync(themePath, JSON.stringify(themeData, null, 2), 'utf-8');
  return themePath;
}

/**
 * Standard test markdown content with H1
 */
const MARKDOWN_WITH_H1 = `# Test Document

This is a test document with a proper H1 heading.

## Section 1

Some content here.`;

/**
 * Markdown without H1 (uses filename)
 */
const MARKDOWN_NO_H1 = `## This is not an H1

Just some content without a top-level heading.

More content here.`;

/**
 * Markdown with multiple H1s (uses first one)
 */
const MARKDOWN_MULTIPLE_H1 = `# First Heading

Some content.

# Second Heading

This should be ignored.`;

/**
 * Empty markdown file
 */
const MARKDOWN_EMPTY = '';

/**
 * Sample comment object
 */
function createComment(id, text, timestamp = Date.now()) {
  return {
    id,
    text,
    timestamp,
    lastModified: timestamp
  };
}

/**
 * Valid theme with all 18 required properties
 */
const VALID_THEME = {
  name: 'test-theme',
  description: 'Theme for testing',
  colors: {
    bgPrimary: '#1a1a28',
    bgSecondary: '#21202e',
    bgTertiary: '#2a2940',
    bgBorder: '#3a3848',
    textPrimary: '#e8e8f0',
    textSecondary: '#b8b4d0',
    textTertiary: '#8b949e',
    h1Color: '#ffb6c1',
    h2Color: '#ffd4b8',
    h3Color: '#b8d4f7',
    h4Color: '#c8b8d4',
    accentPrimary: '#d4b5f7',
    accentSecondary: '#ffc799',
    accentLink: '#8ad0c7',
    accentCode: '#ffb48c',
    errorColor: '#ff6b6b',
    successColor: '#a8dba4',
    warningColor: '#f5e8c8'
  }
};

/**
 * Invalid theme (missing required properties)
 */
const INVALID_THEME = {
  name: 'broken-theme',
  colors: {
    bgPrimary: '#000000'
    // Missing 17 other properties
  }
};

export {
  createMarkdownFile,
  createMermaidFile,
  createCommentsFile,
  createThemeFile,
  createComment,
  MARKDOWN_WITH_H1,
  MARKDOWN_NO_H1,
  MARKDOWN_MULTIPLE_H1,
  MARKDOWN_EMPTY,
  VALID_THEME,
  INVALID_THEME
};
