/**
 * Test server lifecycle management
 * Spawns console.cjs on a random port and manages cleanup
 */

import { spawn } from 'child_process';
import { join } from 'path';

/**
 * Start console server on specified port
 * @param {number} port - Port to run server on
 * @param {string} rootDir - Root directory for markdown files
 * @returns {Promise<{server: ChildProcess, port: number, baseUrl: string, stop: Function}>}
 */
export async function startTestServer(port, rootDir) {
  const consolePath = join(process.cwd(), 'console.cjs');

  return new Promise((resolve, reject) => {
    const server = spawn('node', [consolePath, port.toString(), rootDir], {
      stdio: ['ignore', 'pipe', 'pipe'],
      detached: false
    });

    let output = '';

    server.stdout.on('data', (data) => {
      output += data.toString();
      // Wait for "Console running" message
      if (output.includes('Console running')) {
        resolve({
          server,
          port,
          baseUrl: `http://localhost:${port}`,
          stop: () => stopTestServer(server)
        });
      }
    });

    server.stderr.on('data', (data) => {
      console.error('Server error:', data.toString());
    });

    server.on('error', reject);

    // Timeout if server doesn't start
    setTimeout(() => {
      if (!output.includes('Console running')) {
        server.kill();
        reject(new Error('Server failed to start within timeout'));
      }
    }, 5000);
  });
}

/**
 * Stop test server
 * @param {ChildProcess} server - Server process to stop
 */
export function stopTestServer(server) {
  if (server && !server.killed) {
    server.kill('SIGTERM');

    // Force kill if still running after 2 seconds
    setTimeout(() => {
      if (!server.killed) {
        server.kill('SIGKILL');
      }
    }, 2000);
  }
}

/**
 * Get a random available port for testing
 * @returns {number}
 */
export function getRandomPort() {
  return 13000 + Math.floor(Math.random() * 1000);
}
