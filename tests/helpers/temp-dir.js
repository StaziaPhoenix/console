/**
 * Test helper for creating and managing temporary directories
 * Ensures test isolation by giving each test its own temp directory
 */

import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';

/**
 * Create a temporary directory for a test
 * @param {string} prefix - Prefix for the temp directory name
 * @returns {string} Path to the created temp directory
 */
export function createTempDir(prefix = 'console-test-') {
  return mkdtempSync(join(tmpdir(), prefix));
}

/**
 * Remove a temporary directory and all its contents
 * @param {string} dirPath - Path to the directory to remove
 */
export function removeTempDir(dirPath) {
  try {
    rmSync(dirPath, { recursive: true, force: true });
  } catch (err) {
    // Directory might not exist or already cleaned up
    console.warn(`Failed to remove temp dir ${dirPath}:`, err.message);
  }
}

/**
 * Create a temp directory and return cleanup function
 * Usage in tests:
 *   const { dir, cleanup } = setupTempDir();
 *   // ... use dir ...
 *   cleanup();
 */
export function setupTempDir(prefix) {
  const dir = createTempDir(prefix);
  const cleanup = () => removeTempDir(dir);
  return { dir, cleanup };
}
