#!/usr/bin/env node
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const crypto = require('crypto');

// Accept: node console.js [port] [directory]
const PORT = parseInt(process.argv[2]) || 3456;
const ROOT_DIR = process.argv[3] || __dirname;

// Theme loading system
const DEFAULT_THEME = 'cyberpunk-pastel';

function loadTheme() {
  const themeName = process.env.CONSOLE_THEME || DEFAULT_THEME;
  const themePath = path.join(__dirname, 'themes', `${themeName}.json`);

  try {
    if (fs.existsSync(themePath)) {
      const theme = JSON.parse(fs.readFileSync(themePath, 'utf-8'));
      console.log(`✓ Loaded theme: ${theme.name}`);
      return theme;
    }
  } catch (e) {
    console.warn(`⚠ Failed to load theme '${themeName}', using default`);
  }

  // Fallback: embedded default theme
  return {
    name: 'cyberpunk-pastel',
    description: 'Soft pastels with cyberpunk aesthetic',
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
}

const THEME = loadTheme();

// Supported file extensions
const SUPPORTED_EXTENSIONS = ['.md', '.mermaid'];

function isSupportedFile(filename) {
  return SUPPORTED_EXTENSIONS.some(ext => filename.endsWith(ext));
}

// Return raw markdown - we'll parse it in the browser with marked.js
function getMarkdownContent(filePath) {
  const content = fs.readFileSync(filePath, 'utf-8');

  // Wrap .mermaid files in a code fence so the renderer treats them as diagrams
  if (filePath.endsWith('.mermaid')) {
    const title = path.basename(filePath, '.mermaid')
      .replace(/-/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
    return `# ${title}\n\n\`\`\`mermaid\n${content}\n\`\`\`\n`;
  }

  return content;
}

// Extract title from markdown file
function extractTitle(filePath) {
  if (filePath.endsWith('.mermaid')) {
    return path.basename(filePath, '.mermaid')
      .replace(/-/g, ' ')
      .replace(/\b\w/g, c => c.toUpperCase());
  }

  try {
    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split('\n');
    for (const line of lines) {
      const match = line.match(/^#\s+(.+)$/);
      if (match) {
        return match[1].trim();
      }
    }
  } catch (e) {
    // If we can't read the file, fall back to filename
  }
  return path.basename(filePath, '.md');
}

// Find all markdown files with titles
function findMarkdownFiles(dir, fileList = []) {
  const files = fs.readdirSync(dir);
  files.forEach(file => {
    const filePath = path.join(dir, file);
    const stat = fs.statSync(filePath);
    if (stat.isDirectory() && !file.startsWith('.') && file !== 'node_modules') {
      findMarkdownFiles(filePath, fileList);
    } else if (isSupportedFile(file)) {
      const relativePath = path.relative(ROOT_DIR, filePath);
      // Exclude .self/ folders (console metadata)
      if (relativePath.includes('/.self/') || relativePath.startsWith('.self/')) {
        return;
      }
      const title = extractTitle(filePath);
      fileList.push({ path: relativePath, title });
    }
  });
  return fileList.sort((a, b) => a.path.localeCompare(b.path));
}

// SSE connections for hot reload
const sseClients = [];

// Track recent errors for proactive monitoring
const recentErrors = [];
const MAX_ERROR_HISTORY = 10;

function logError(error, context) {
  const errorEntry = {
    timestamp: new Date().toISOString(),
    error,
    context,
  };
  recentErrors.unshift(errorEntry);
  if (recentErrors.length > MAX_ERROR_HISTORY) {
    recentErrors.pop();
  }

  // Log to console with prominence
  console.error('\n' + '='.repeat(80));
  console.error('ERROR:', error);
  console.error('Context:', context);
  console.error('='.repeat(80) + '\n');

  // Notify all SSE clients of the error
  sseClients.forEach(client => {
    client.write(`data: ${JSON.stringify({ type: 'error-logged', error: errorEntry })}\n\n`);
  });
}

// Watch for file changes
const watchers = new Map();
function setupWatchers() {
  const mdFiles = findMarkdownFiles(ROOT_DIR);

  // Clear old watchers
  watchers.forEach(w => w.close());
  watchers.clear();

  // Setup new watchers
  mdFiles.forEach(fileObj => {
    const fullPath = path.join(ROOT_DIR, fileObj.path);
    const watcher = fs.watch(fullPath, () => {
      console.log(`Changed: ${fileObj.path}`);
      // Notify all SSE clients
      sseClients.forEach(client => {
        client.write(`data: ${JSON.stringify({ type: 'reload', file: fileObj.path })}\n\n`);
      });
    });
    watchers.set(fileObj.path, watcher);

    // Also watch comment files
    const commentsPath = getCommentsPath(fullPath);
    if (fs.existsSync(commentsPath)) {
      try {
        const commentWatcher = fs.watch(commentsPath, () => {
          console.log(`Comments changed: ${fileObj.path}`);
          // Notify clients to reload comments
          sseClients.forEach(client => {
            client.write(`data: ${JSON.stringify({ type: 'comments-reload', file: fileObj.path })}\n\n`);
          });
        });
        watchers.set(commentsPath, commentWatcher);
      } catch (err) {
        // Comment file might not exist yet
      }
    }
  });
}

setupWatchers();

// ==================== COMMENT STORAGE ====================

function getCommentsPath(filePath) {
  return `${filePath}.comments.json`;
}

function resolveFilePath(filePath) {
  // All paths resolve locally (.self/product/ is now in console/)
  const fullPath = path.join(ROOT_DIR, filePath);
  return fullPath;
}

function loadCommentsForFile(filePath) {
  const fullPath = resolveFilePath(filePath);
  const commentsPath = getCommentsPath(fullPath);

  if (!fs.existsSync(commentsPath)) {
    return [];
  }

  try {
    const data = JSON.parse(fs.readFileSync(commentsPath, 'utf-8'));
    return data.comments || [];
  } catch (err) {
    console.error('Error loading comments:', err);
    return [];
  }
}

function saveCommentsForFile(filePath, comments) {
  const fullPath = resolveFilePath(filePath);
  const commentsPath = getCommentsPath(fullPath);

  const data = {
    file: path.basename(filePath),
    comments: comments,
    lastModified: new Date().toISOString()
  };

  fs.writeFileSync(commentsPath, JSON.stringify(data, null, 2), 'utf-8');
}

// ==================== ROADMAP CARD GENERATION ====================

function slugifyTitle(text) {
  return text
    .substring(0, 60)
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '');
}

function generateRoadmapCard(text, sourceFile) {
  const title = text.split('\n')[0].substring(0, 80);
  const created = new Date().toISOString().split('T')[0];

  return `# ${title}

**Status:** Planned
**Priority:** Medium
**Source:** \`${sourceFile}\`
**Created:** ${created}

---

## Summary

${text}

---

## Context & Motivation

This card was created from a comment on \`${sourceFile}\`. The original comment captures the core idea -- expand this section with additional context as the feature is scoped.

---

## Design Considerations

*To be filled in during scoping.*

---

## Next Steps

1. Review and refine the summary
2. Assess priority and dependencies
3. Scope the implementation
`;
}

function createRoadmapCardFile(text, sourceFile) {
  const roadmapDir = path.join(ROOT_DIR, '.self', 'product', 'roadmap');
  if (!fs.existsSync(roadmapDir)) {
    fs.mkdirSync(roadmapDir, { recursive: true });
  }

  const slug = slugifyTitle(text) || 'untitled';
  let filename = `${slug}.md`;
  let counter = 1;

  while (fs.existsSync(path.join(roadmapDir, filename))) {
    filename = `${slug}-${counter}.md`;
    counter++;
  }

  const cardContent = generateRoadmapCard(text, sourceFile);
  const fullPath = path.join(roadmapDir, filename);
  fs.writeFileSync(fullPath, cardContent, 'utf-8');

  return path.relative(ROOT_DIR, fullPath);
}

// ==================== CLAUDE PROMPT GENERATION ====================

function generateClaudePrompt(filePath, comments) {
  const fullPath = path.join(ROOT_DIR, filePath);
  const fileName = path.basename(filePath);
  const folder = getTopLevelFolder(filePath);
  const folderPath = folder === '.' ? ROOT_DIR : path.join(ROOT_DIR, folder);

  const commentList = comments.map((c, i) =>
    `${i + 1}. ${c.text}`
  ).join('\n');

  const timestamp = Date.now();

  return {
    timestamp,
    content: `Please review and update the file at ${fullPath} to address these comments:

${commentList}

Use the Read tool to view the current file content, then use Edit to apply the changes while:
- Maintaining the existing style and tone
- Preserving the document structure
- Following the writing guidelines in claude.md (if it exists)
- Keeping changes minimal and focused

You are running in the folder ${folderPath}. If addressing these comments requires updating other markdown files in this folder, you may read and edit them as well. Prefer focused changes to the primary file, but make cross-file edits when the comments clearly call for it.`
  };
}

// ==================== SESSION MANAGEMENT ====================

function getTopLevelFolder(filePath) {
  const parts = filePath.split('/');
  if (parts.length === 1) {
    // File is in root directory
    return '.';
  }
  return parts[0];
}

// ==================== FOLDER-WIDE MTIME TRACKING ====================

function snapshotFolderMtimes(folder) {
  const folderPath = folder === '.' ? ROOT_DIR : path.join(ROOT_DIR, folder);
  const snapshot = {};

  function walk(dir) {
    try {
      const entries = fs.readdirSync(dir);
      for (const entry of entries) {
        if (entry.startsWith('.') || entry === 'node_modules') continue;
        const full = path.join(dir, entry);
        const stat = fs.statSync(full);
        if (stat.isDirectory()) {
          walk(full);
        } else if (isSupportedFile(entry)) {
          const rel = path.relative(ROOT_DIR, full);
          snapshot[rel] = stat.mtimeMs;
        }
      }
    } catch (err) {
      // Skip unreadable directories
    }
  }

  walk(folderPath);
  return snapshot;
}

function detectChangedFiles(beforeSnapshot, folder) {
  const afterSnapshot = snapshotFolderMtimes(folder);
  const changed = [];

  for (const [file, mtime] of Object.entries(afterSnapshot)) {
    if (!beforeSnapshot[file] || afterSnapshot[file] > beforeSnapshot[file]) {
      changed.push(file);
    }
  }

  return changed;
}

// ==================== CLAUDE CLI EXECUTION ====================

function spawnClaudeProcess(promptPath, filePath, onComplete) {
  // Run from the folder directory and use --continue to maintain folder-specific session
  const folder = getTopLevelFolder(filePath);
  const folderPath = folder === '.' ? ROOT_DIR : path.join(ROOT_DIR, folder);
  const command = `cat ${promptPath} | otto agents claude --short-session -- --continue --permission-mode acceptEdits`;

  console.log(`\nExecuting Claude CLI for ${filePath}...`);
  console.log(`Working directory: ${folderPath}`);
  console.log(`Command: ${command}`);

  // Create environment without CLAUDECODE to allow nested sessions
  const env = { ...process.env };
  delete env.CLAUDECODE;

  const child = spawn('bash', ['-c', command], {
    cwd: folderPath,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: env
  });

  let stdout = '';
  let stderr = '';

  child.stdout.on('data', (data) => {
    const chunk = data.toString();
    stdout += chunk;
    console.log('[Claude stdout]:', chunk);
  });

  child.stderr.on('data', (data) => {
    const chunk = data.toString();
    stderr += chunk;
    console.log('[Claude stderr]:', chunk);
  });

  child.on('close', (code) => {
    console.log(`\nClaude process exited with code ${code}`);

    // Save the conversation output to a file
    const folder = getTopLevelFolder(filePath);
    const conversationPath = path.join(ROOT_DIR, folder, '.claude-conversation.txt');
    const timestamp = new Date().toISOString();
    const conversationLog = `=== ${timestamp} ===\nFile: ${filePath}\n\n${stdout}\n\n`;

    try {
      fs.appendFileSync(conversationPath, conversationLog, 'utf-8');
    } catch (err) {
      console.error('Failed to save conversation log:', err);
    }

    if (code === 0) {
      console.log('✓ Claude completed successfully');
      onComplete({ success: true, output: stdout, conversationPath });
    } else {
      // Parse error for better user messaging
      let userError = stderr || 'Unknown error';
      let errorType = 'unknown';

      if (stderr.includes('Need to prompt for MFA')) {
        errorType = 'mfa_expired';
        userError = 'MFA session expired. Run "otto agents claude --short-session" in your terminal to re-authenticate, then try again.';
      } else if (stderr.includes('Session ID') && stderr.includes('already in use')) {
        errorType = 'session_conflict';
        userError = 'Session conflict. Refresh the page and try again.';
      } else if (stderr.includes('Cannot find module')) {
        errorType = 'claude_not_found';
        userError = 'Claude CLI not found. Make sure Claude Code is installed.';
      }

      logError(userError, { filePath, errorType, stderr: stderr.substring(0, 500) });
      onComplete({ success: false, error: userError, errorType, rawError: stderr, output: stdout });
    }
  });

  child.on('error', (err) => {
    console.error('Failed to start Claude process:', err);
    onComplete({ success: false, error: err.message });
  });
}

// ==================== FILE PREVIEW & UPDATE ====================

function generateSimpleDiff(original, updated) {
  const origLines = original.split('\n');
  const updLines = updated.split('\n');
  let diff = [];

  const maxLen = Math.max(origLines.length, updLines.length);

  for (let i = 0; i < maxLen; i++) {
    const origLine = origLines[i];
    const updLine = updLines[i];

    if (origLine === undefined) {
      diff.push({ type: 'add', lineNum: i + 1, content: updLine });
    } else if (updLine === undefined) {
      diff.push({ type: 'remove', lineNum: i + 1, content: origLine });
    } else if (origLine !== updLine) {
      diff.push({ type: 'remove', lineNum: i + 1, content: origLine });
      diff.push({ type: 'add', lineNum: i + 1, content: updLine });
    } else {
      diff.push({ type: 'same', lineNum: i + 1, content: origLine });
    }
  }

  return diff;
}

function createBackup(filePath) {
  const backupPath = `${filePath}.backup`;
  fs.copyFileSync(filePath, backupPath);
  return backupPath;
}

// Widget context provider
function createWidgetContext(widgetId, config) {
  return {
    cwd: ROOT_DIR,
    theme: THEME,
    config: config.widgets[widgetId]?.config || {},
    widgetId,

    platform: {
      // File operations (safe, sandboxed to ROOT_DIR)
      async readFile(relPath) {
        const fullPath = path.join(ROOT_DIR, relPath);
        // Security: ensure path is within ROOT_DIR
        if (!fullPath.startsWith(ROOT_DIR)) {
          throw new Error('Access denied: path outside working directory');
        }
        return fs.promises.readFile(fullPath, 'utf-8');
      },

      async listFiles(pattern) {
        // Use existing findMarkdownFiles function
        return findMarkdownFiles(ROOT_DIR).map(f => ({
          path: path.relative(ROOT_DIR, f),
          absolute: f
        }));
      },

      // Logging
      log(message) {
        console.log(`[Widget ${widgetId}]`, message);
      },

      error(message) {
        console.error(`[Widget ${widgetId}]`, message);
      }
    }
  };
}

// HTML template
function generateHTML(theme) {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>Console</title>
  <script src="https://cdn.jsdelivr.net/npm/marked@11.1.1/marked.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/svg-pan-zoom@3.6.1/dist/svg-pan-zoom.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/@tiptap/pm@2.1.13/dist/index.umd.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/@tiptap/core@2.1.13/dist/tiptap-core.umd.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/@tiptap/starter-kit@2.1.13/dist/tiptap-starter-kit.umd.min.js"></script>
  <script type="module">
    import mermaid from 'https://cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs';
    window.mermaid = mermaid;
    mermaid.initialize({
      startOnLoad: false,
      theme: 'dark',
      themeVariables: {
        primaryColor: '${theme.colors.h1Color}',
        primaryTextColor: '${theme.colors.bgPrimary}',
        primaryBorderColor: '${theme.colors.h1Color}',
        lineColor: '${theme.colors.accentLink}',
        secondaryColor: '${theme.colors.accentLink}',
        secondaryTextColor: '${theme.colors.bgPrimary}',
        secondaryBorderColor: '${theme.colors.accentLink}',
        tertiaryColor: '${theme.colors.accentPrimary}',
        tertiaryTextColor: '${theme.colors.bgPrimary}',
        tertiaryBorderColor: '${theme.colors.accentPrimary}',
        background: '${theme.colors.bgPrimary}',
        mainBkg: '${theme.colors.h2Color}',
        secondBkg: '${theme.colors.h3Color}',
        labelBackground: '${theme.colors.warningColor}',
        labelTextColor: '${theme.colors.bgPrimary}',
        noteBkgColor: '${theme.colors.accentPrimary}',
        noteTextColor: '${theme.colors.bgPrimary}',
        noteBorderColor: '${theme.colors.accentPrimary}',
        clusterBkg: 'rgba(212, 181, 247, 0.15)',
        clusterBorder: '${theme.colors.accentPrimary}',
        edgeLabelBackground: '${theme.colors.warningColor}',
        nodeTextColor: '${theme.colors.bgPrimary}',
        textColor: '${theme.colors.bgPrimary}'
      }
    });
  </script>
  <style>
    /* Theme CSS Variables */
    :root {
      ${Object.entries(theme.colors).map(([key, value]) => {
        const cssVar = key.replace(/([A-Z])/g, '-$1').toLowerCase();
        return `--${cssVar}: ${value};`;
      }).join('\n      ')}
    }

    * { margin: 0; padding: 0; box-sizing: border-box; }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Helvetica Neue', sans-serif;
      display: flex;
      flex-direction: column;
      height: 100vh;
      background: var(--bg-primary);
      color: var(--text-primary);
      line-height: 1.6;
      overflow: hidden;
    }

    /* Sidebar Styles */
    #sidebar {
      width: 360px;
      background: var(--bg-secondary);
      border-right: 1px solid var(--bg-border);
      overflow-y: auto;
      padding: 1.5rem 1rem;
    }

    #sidebar h2 {
      font-size: 0.7rem;
      text-transform: uppercase;
      color: var(--accent-primary);
      margin-bottom: 1rem;
      letter-spacing: 0.1em;
      font-weight: 600;
    }

    .sidebar-header-row {
      display: flex;
      justify-content: flex-end;
      margin-bottom: 1rem;
      padding-bottom: 0.5rem;
      border-bottom: 1px solid var(--bg-border);
    }

    .icon-btn {
      background: none;
      border: none;
      color: var(--text-secondary);
      cursor: pointer;
      padding: 0.5rem;
      border-radius: 6px;
      transition: all 0.2s;
      display: flex;
      align-items: center;
      justify-content: center;
    }

    .icon-btn:hover {
      background: rgba(212, 181, 247, 0.1);
      color: var(--accent-primary);
    }

    .command-center-header {
      color: var(--accent-secondary) !important;
      cursor: pointer;
      user-select: none;
      display: flex;
      align-items: center;
      gap: 0.4rem;
    }

    .command-center-header::before {
      content: '';
      display: inline-block;
      width: 0;
      height: 0;
      border-left: 5px solid var(--accent-secondary);
      border-top: 4px solid transparent;
      border-bottom: 4px solid transparent;
      transition: transform 0.15s;
    }

    #command-center-section:not(.collapsed) .command-center-header::before {
      transform: rotate(90deg);
    }

    #command-center-section.collapsed #command-center-tree,
    #command-center-section.collapsed #error-dogwatch,
    #command-center-section.collapsed #available-tools {
      display: none;
    }

    .sidebar-divider {
      height: 1px;
      background: linear-gradient(90deg, transparent, var(--bg-border), transparent);
      margin: 1rem 0;
    }

    #command-center-tree .tree-file:hover {
      background: rgba(255, 199, 153, 0.08);
      color: var(--accent-secondary);
      transform: translateX(2px);
    }

    #command-center-tree .tree-file.active {
      background: rgba(255, 199, 153, 0.12);
      color: var(--accent-secondary);
      border-left: 2px solid var(--accent-secondary);
    }

    #error-dogwatch {
      margin-top: 1rem;
      padding: 0.75rem;
      background: rgba(255, 107, 107, 0.05);
      border: 1px solid rgba(255, 107, 107, 0.2);
      border-radius: 6px;
    }

    .dogwatch-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 0.5rem;
    }

    .dogwatch-title {
      font-size: 0.75rem;
      font-weight: 600;
      color: var(--error-color);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .dogwatch-count {
      background: var(--error-color);
      color: var(--bg-primary);
      font-size: 0.65rem;
      font-weight: 700;
      padding: 0.15rem 0.4rem;
      border-radius: 10px;
      min-width: 1.25rem;
      text-align: center;
    }

    #error-list {
      max-height: 200px;
      overflow-y: auto;
    }

    .error-item {
      background: rgba(255, 107, 107, 0.08);
      border-left: 2px solid var(--error-color);
      padding: 0.5rem;
      margin-bottom: 0.5rem;
      border-radius: 4px;
      font-size: 0.75rem;
    }

    .error-time {
      color: var(--text-tertiary);
      font-size: 0.65rem;
      margin-bottom: 0.25rem;
    }

    .error-message {
      color: var(--error-color);
      font-weight: 500;
      margin-bottom: 0.25rem;
    }

    .error-context {
      color: var(--text-secondary);
      font-size: 0.65rem;
      opacity: 0.7;
    }

    .error-empty {
      color: var(--text-tertiary);
      font-size: 0.75rem;
      text-align: center;
      padding: 1rem 0;
    }

    /* Available Tools */
    #available-tools {
      margin-top: 1rem;
      padding: 0.75rem;
      background: rgba(138, 208, 199, 0.05);
      border: 1px solid rgba(138, 208, 199, 0.2);
      border-radius: 6px;
    }

    #available-tools .dogwatch-title {
      color: var(--accent-link);
    }

    #available-tools .dogwatch-count {
      background: var(--accent-link);
      color: var(--bg-primary);
    }

    #tools-list {
      max-height: 300px;
      overflow-y: auto;
    }

    .tool-plugin {
      margin-bottom: 0.75rem;
    }

    .tool-plugin-header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.4rem;
      cursor: pointer;
      border-radius: 4px;
      transition: all 0.2s;
    }

    .tool-plugin-header:hover {
      background: rgba(138, 208, 199, 0.08);
    }

    .tool-plugin-header .tree-chevron {
      border-left-color: var(--accent-link);
    }

    .tool-plugin-name {
      font-size: 0.8rem;
      font-weight: 600;
      color: var(--accent-primary);
      flex: 1;
    }

    .tool-plugin-scope {
      font-size: 0.65rem;
      padding: 0.1rem 0.4rem;
      border-radius: 3px;
      font-weight: 600;
      text-transform: uppercase;
      letter-spacing: 0.03em;
    }

    .tool-plugin-scope.org {
      background: rgba(212, 181, 247, 0.15);
      color: var(--accent-primary);
    }

    .tool-plugin-scope.user {
      background: rgba(138, 208, 199, 0.15);
      color: var(--accent-link);
    }

    .tool-plugin-scope.project {
      background: rgba(255, 182, 193, 0.15);
      color: var(--h1-color);
    }

    .tool-plugin-desc {
      font-size: 0.7rem;
      color: var(--text-secondary);
      line-height: 1.3;
      padding: 0.25rem 0.5rem;
      display: none;
    }

    .tool-plugin.expanded .tool-plugin-desc {
      display: block;
    }

    .tool-plugin.expanded .tool-plugin-header .tree-chevron {
      transform: rotate(90deg);
    }

    .tool-plugin-author {
      font-size: 0.65rem;
      color: var(--text-tertiary);
      padding: 0.25rem 0.5rem;
      display: none;
    }

    .tool-plugin.expanded .tool-plugin-author {
      display: block;
    }

    .tools-empty {
      color: var(--text-tertiary);
      font-size: 0.75rem;
      text-align: center;
      padding: 1rem 0;
    }

    .tree {
      list-style: none;
      font-size: 0.875rem;
    }

    .tree ul {
      list-style: none;
      padding-left: 0;
    }

    .tree-item {
      user-select: none;
    }

    .tree-folder > .tree-label {
      display: flex;
      align-items: center;
      padding: 0.4rem 0.5rem;
      cursor: pointer;
      border-radius: 6px;
      transition: all 0.2s;
      color: var(--text-secondary);
    }

    .tree-folder > .tree-label:hover {
      background: rgba(212, 181, 247, 0.08);
      color: var(--accent-primary);
    }

    .tree-file {
      display: flex;
      align-items: center;
      padding: 0.4rem 0.5rem;
      padding-left: calc(0.5rem + var(--depth) * 0.75rem);
      cursor: pointer;
      border-radius: 6px;
      transition: all 0.2s;
      color: var(--text-secondary);
      text-decoration: none;
    }

    .tree-file:hover {
      background: rgba(138, 208, 199, 0.08);
      color: var(--accent-link);
      transform: translateX(2px);
    }

    .tree-file.active {
      background: rgba(255, 182, 193, 0.12);
      color: var(--h1-color);
      border-left: 2px solid var(--h1-color);
    }

    .tree-icon {
      width: 16px;
      height: 16px;
      margin-right: 0.5rem;
      display: flex;
      align-items: center;
      justify-content: center;
      flex-shrink: 0;
      opacity: 0.7;
    }

    .tree-chevron {
      width: 0;
      height: 0;
      border-left: 4px solid var(--accent-primary);
      border-top: 4px solid transparent;
      border-bottom: 4px solid transparent;
      margin-right: 0.4rem;
      transition: transform 0.15s;
      flex-shrink: 0;
    }

    .tree-folder.expanded > .tree-label .tree-chevron {
      transform: rotate(90deg);
    }

    .tree-folder > .tree-children {
      padding-left: 0.75rem;
      display: none;
    }

    .tree-folder.expanded > .tree-children {
      display: block;
    }

    .folder-icon {
      color: var(--text-tertiary);
    }

    .file-icon {
      color: var(--text-tertiary);
    }

    /* Content Area Styles */
    #content {
      flex: 1;
      overflow-y: auto;
      padding: 0;
      position: relative;
    }

    /* Outline/TOC Sidebar */
    #outline {
      position: fixed;
      top: 0;
      right: 0;
      width: 280px;
      height: 100vh;
      background: var(--bg-secondary);
      border-left: 1px solid var(--bg-border);
      padding: 1.5rem 1rem;
      overflow-y: auto;
      z-index: 10;
    }

    #outline h2 {
      font-size: 0.7rem;
      text-transform: uppercase;
      color: var(--accent-primary);
      margin-bottom: 1rem;
      letter-spacing: 0.1em;
      font-weight: 600;
    }

    .outline-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }

    .outline-item {
      margin-bottom: 0.5rem;
    }

    .outline-link {
      display: block;
      color: var(--text-secondary);
      text-decoration: none;
      font-size: 0.875rem;
      line-height: 1.4;
      padding: 0.4rem 0.5rem;
      border-radius: 6px;
      transition: all 0.2s;
      border-left: 2px solid transparent;
    }

    .outline-link:hover {
      background: rgba(138, 208, 199, 0.08);
      color: var(--accent-link);
      transform: translateX(-2px);
    }

    .outline-link.active {
      background: rgba(255, 182, 193, 0.12);
      color: var(--h1-color);
      border-left-color: var(--h1-color);
    }

    .outline-link.level-2 {
      padding-left: 0.5rem;
    }

    .outline-link.level-3 {
      padding-left: 1.5rem;
      font-size: 0.8125rem;
    }

    .outline-link.level-4 {
      padding-left: 2.5rem;
      font-size: 0.8125rem;
      opacity: 0.8;
    }

    .outline-empty {
      color: var(--text-tertiary);
      font-size: 0.875rem;
      font-style: italic;
      text-align: center;
      padding: 2rem 1rem;
    }

    /* Adjust content width when outline is visible */
    body.has-outline #content {
      margin-right: 280px;
    }

    .prose {
      max-width: 80ch;
      margin: 0 auto;
      padding: 4rem 2rem;
    }

    /* Typography */
    .prose h1 {
      font-size: 2.5rem;
      font-weight: 700;
      line-height: 1.2;
      margin: 0 0 1.5rem 0;
      color: var(--h1-color);
      letter-spacing: -0.02em;
    }

    .prose h2 {
      font-size: 1.875rem;
      font-weight: 600;
      line-height: 1.3;
      margin: 3rem 0 1rem 0;
      color: var(--h2-color);
      padding-bottom: 0.5rem;
      border-bottom: 1px solid rgba(255, 212, 184, 0.25);
    }

    .prose h3 {
      font-size: 1.5rem;
      font-weight: 600;
      line-height: 1.4;
      margin: 2rem 0 0.75rem 0;
      color: var(--h3-color);
    }

    .prose h4 {
      font-size: 1.25rem;
      font-weight: 600;
      line-height: 1.5;
      margin: 1.5rem 0 0.5rem 0;
      color: var(--h4-color);
    }

    .prose p {
      margin-bottom: 1.25rem;
      color: var(--text-primary);
      font-size: 1rem;
      line-height: 1.75;
    }

    .prose a {
      color: var(--accent-link);
      text-decoration: none;
      transition: all 0.2s;
      border-bottom: 1px solid rgba(138, 208, 199, 0.25);
    }

    .prose a:hover {
      color: var(--success-color);
      border-bottom-color: var(--success-color);
    }

    .prose strong {
      color: var(--accent-primary);
      font-weight: 600;
    }

    .prose em {
      font-style: italic;
      color: var(--warning-color);
      font-weight: 450;
      letter-spacing: 0.01em;
    }

    /* Lists */
    .prose ul, .prose ol {
      margin: 1.25rem 0;
      padding-left: 2rem;
    }

    .prose ul {
      list-style: disc;
    }

    .prose ol {
      list-style: decimal;
    }

    .prose li {
      margin: 0.5rem 0;
      color: var(--text-primary);
      line-height: 1.75;
    }

    .prose li::marker {
      color: var(--accent-primary);
    }

    .prose li > p {
      margin: 0.25rem 0;
    }

    .prose ul ul, .prose ol ol {
      margin: 0.25rem 0;
    }

    /* Code */
    .prose code {
      background: rgba(255, 180, 140, 0.1);
      border: 1px solid rgba(255, 180, 140, 0.25);
      color: var(--accent-code);
      padding: 0.15rem 0.4rem;
      border-radius: 6px;
      font-family: 'SF Mono', 'Monaco', 'Inconsolata', 'Roboto Mono', monospace;
      font-size: 0.875em;
    }

    .prose pre {
      background: var(--bg-secondary);
      border: 1px solid rgba(138, 208, 199, 0.2);
      padding: 1.25rem;
      border-radius: 8px;
      overflow-x: auto;
      margin: 1.5rem 0;
      line-height: 1.6;
    }

    .prose pre code {
      background: none;
      border: none;
      padding: 0;
      color: var(--text-primary);
      font-size: 0.875rem;
    }

    /* Blockquotes */
    .prose blockquote {
      border-left: 4px solid var(--accent-primary);
      padding-left: 1.25rem;
      margin: 1.5rem 0;
      color: var(--text-secondary);
      font-style: italic;
      background: rgba(212, 181, 247, 0.04);
      padding: 1rem 1.25rem;
      border-radius: 0 6px 6px 0;
    }

    .prose blockquote p {
      color: var(--text-secondary);
    }

    /* Horizontal Rules */
    .prose hr {
      border: none;
      border-top: 1px solid rgba(255, 182, 193, 0.25);
      margin: 3rem 0;
    }

    /* Tables */
    .prose table {
      width: 100%;
      border-collapse: collapse;
      margin: 1.5rem 0;
      border: 1px solid rgba(138, 208, 199, 0.2);
      border-radius: 8px;
      overflow: hidden;
    }

    .prose th, .prose td {
      border: 1px solid rgba(212, 181, 247, 0.15);
      padding: 0.75rem 1rem;
      text-align: left;
    }

    .prose th {
      background: rgba(168, 219, 164, 0.08);
      font-weight: 600;
      color: var(--success-color);
    }

    .prose td {
      color: var(--text-primary);
      background: rgba(33, 32, 46, 0.5);
    }

    .prose tr:hover td {
      background: rgba(212, 181, 247, 0.04);
    }

    /* Images */
    .prose img {
      max-width: 100%;
      height: auto;
      border-radius: 8px;
      margin: 1.5rem 0;
    }

    /* Mermaid diagrams */
    .prose .mermaid {
      background: var(--bg-secondary);
      border: 1px solid rgba(212, 181, 247, 0.2);
      border-radius: 8px;
      padding: 1.5rem;
      margin: 1.5rem 0;
      display: flex;
      justify-content: center;
      overflow-x: auto;
    }

    .prose .mermaid svg {
      max-width: 100%;
      height: auto;
    }

    /* Full-width layout for .mermaid files */
    .prose.mermaid-file {
      max-width: none;
      padding: 2rem;
      position: relative;
    }

    .prose.mermaid-file .mermaid {
      min-height: calc(100vh - 8rem);
      padding: 2rem;
      cursor: grab;
      position: relative;
    }

    .prose.mermaid-file .mermaid:active {
      cursor: grabbing;
    }

    .prose.mermaid-file .mermaid svg {
      max-width: none;
      width: 100%;
    }

    .diagram-controls {
      position: fixed;
      bottom: 2rem;
      right: 2rem;
      display: flex;
      gap: 0.5rem;
      background: rgba(26, 26, 40, 0.95);
      padding: 0.75rem;
      border-radius: 8px;
      border: 1px solid var(--bg-border);
      box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
      z-index: 1000;
    }

    .diagram-control-btn {
      background: var(--bg-tertiary);
      border: 1px solid var(--bg-border);
      color: var(--accent-primary);
      padding: 0.5rem 0.75rem;
      border-radius: 6px;
      cursor: pointer;
      font-size: 0.875rem;
      font-weight: 600;
      transition: all 0.2s;
    }

    .diagram-control-btn:hover {
      background: var(--bg-border);
      color: var(--h1-color);
      transform: translateY(-1px);
    }

    .diagram-control-btn:active {
      transform: translateY(0);
    }

    /* Status indicator */
    #status {
      position: fixed;
      top: 1.5rem;
      right: 1.5rem;
      padding: 0.5rem 1rem;
      background: linear-gradient(135deg, var(--success-color), var(--accent-link));
      color: var(--bg-primary);
      border-radius: 6px;
      font-size: 0.875rem;
      font-weight: 600;
      opacity: 0;
      transition: opacity 0.3s;
    }

    #status.show {
      opacity: 1;
    }

    /* Scrollbar styling */
    ::-webkit-scrollbar {
      width: 12px;
      height: 12px;
    }

    ::-webkit-scrollbar-track {
      background: var(--bg-primary);
    }

    ::-webkit-scrollbar-thumb {
      background: linear-gradient(180deg, var(--accent-primary), var(--h1-color));
      border-radius: 6px;
      border: 2px solid var(--bg-primary);
    }

    ::-webkit-scrollbar-thumb:hover {
      background: linear-gradient(180deg, #e0c9f9, #ffc9d1);
    }

    /* Comment Panel Styles */
    #comment-fab {
      position: fixed;
      bottom: 2rem;
      right: 2rem;
      width: 56px;
      height: 56px;
      background: linear-gradient(135deg, var(--accent-primary), var(--h1-color));
      border: none;
      border-radius: 50%;
      cursor: pointer;
      box-shadow: 0 4px 12px rgba(212, 181, 247, 0.3);
      transition: all 0.3s;
      display: flex;
      align-items: center;
      justify-content: center;
      font-size: 1.5rem;
      z-index: 1000;
    }

    #comment-fab:hover {
      transform: scale(1.1);
      box-shadow: 0 6px 16px rgba(212, 181, 247, 0.5);
    }

    #comment-fab .badge {
      position: absolute;
      top: -4px;
      right: -4px;
      background: var(--error-color);
      color: white;
      font-size: 0.75rem;
      font-weight: 600;
      padding: 0.25rem 0.5rem;
      border-radius: 10px;
      min-width: 20px;
      text-align: center;
      display: none;
    }

    #comment-fab .badge.show {
      display: block;
    }

    #comment-panel {
      position: fixed;
      top: 0;
      right: -400px;
      width: 400px;
      height: 100vh;
      background: var(--bg-secondary);
      border-left: 1px solid var(--bg-border);
      box-shadow: -4px 0 12px rgba(0, 0, 0, 0.3);
      transition: right 0.3s ease;
      z-index: 999;
      display: flex;
      flex-direction: column;
    }

    #comment-panel.open {
      right: 0;
    }

    .comment-panel-header {
      padding: 1.5rem;
      border-bottom: 1px solid var(--bg-border);
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .comment-panel-header h3 {
      color: var(--h1-color);
      font-size: 1.25rem;
      margin: 0;
    }

    .comment-panel-header button {
      background: none;
      border: none;
      color: var(--text-secondary);
      font-size: 1.5rem;
      cursor: pointer;
      padding: 0;
      width: 32px;
      height: 32px;
      display: flex;
      align-items: center;
      justify-content: center;
      border-radius: 4px;
      transition: all 0.2s;
    }

    .comment-panel-header button:hover {
      background: rgba(212, 181, 247, 0.1);
      color: var(--accent-primary);
    }

    .comment-list {
      flex: 1;
      overflow-y: auto;
      padding: 1rem;
    }

    .comment-item {
      background: rgba(33, 32, 46, 0.6);
      border: 1px solid var(--bg-border);
      border-radius: 8px;
      padding: 1rem;
      margin-bottom: 0.75rem;
      transition: all 0.2s;
    }

    .comment-item:hover {
      border-color: var(--accent-primary);
      background: rgba(212, 181, 247, 0.05);
    }

    .comment-header {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 0.5rem;
    }

    .comment-timestamp {
      font-size: 0.75rem;
      color: var(--text-tertiary);
    }

    .comment-actions {
      display: flex;
      gap: 0.25rem;
    }

    .comment-action-btn {
      background: none;
      border: none;
      cursor: pointer;
      font-size: 0.875rem;
      padding: 0.25rem 0.5rem;
      border-radius: 4px;
      transition: all 0.2s;
    }

    .comment-submit {
      color: var(--accent-link);
    }

    .comment-submit:hover {
      background: rgba(138, 208, 199, 0.1);
    }

    .comment-edit {
      color: var(--accent-primary);
    }

    .comment-edit:hover {
      background: rgba(212, 181, 247, 0.1);
    }

    .comment-delete {
      color: var(--error-color);
    }

    .comment-delete:hover {
      background: rgba(255, 107, 107, 0.1);
    }

    .shortcuts-grid {
      display: grid;
      grid-template-columns: auto 1fr;
      gap: 0.5rem 1rem;
      margin: 1rem 0;
    }

    .shortcut-key {
      display: inline-block;
      background: var(--bg-tertiary);
      border: 1px solid var(--bg-border);
      border-radius: 4px;
      padding: 0.15rem 0.5rem;
      font-family: 'SF Mono', 'Fira Code', monospace;
      font-size: 0.8rem;
      color: var(--h2-color);
      text-align: center;
      min-width: 2rem;
    }

    .shortcut-desc {
      color: var(--text-secondary);
      font-size: 0.875rem;
      line-height: 1.8;
    }

    .shortcuts-section-label {
      grid-column: 1 / -1;
      color: var(--accent-primary);
      font-size: 0.7rem;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      font-weight: 600;
      margin-top: 0.75rem;
      padding-bottom: 0.25rem;
      border-bottom: 1px solid var(--bg-border);
    }

    .shortcuts-section-label:first-child {
      margin-top: 0;
    }

    #sidebar-search {
      width: 100%;
      padding: 0.5rem 0.75rem;
      background: var(--bg-tertiary);
      border: 1px solid var(--bg-border);
      border-radius: 6px;
      color: var(--text-primary);
      font-family: inherit;
      font-size: 0.8rem;
      margin-bottom: 0.75rem;
      transition: all 0.2s;
    }

    #sidebar-search:focus {
      outline: none;
      border-color: var(--accent-primary);
      box-shadow: 0 0 0 2px rgba(212, 181, 247, 0.1);
    }

    #sidebar-search::placeholder {
      color: var(--text-tertiary);
    }

    .comment-roadmap {
      color: var(--accent-secondary);
    }

    .comment-roadmap:hover {
      background: rgba(255, 199, 153, 0.1);
    }

    .comment-item.submitted {
      opacity: 0.5;
    }

    .comment-item.submitted .comment-text::after {
      content: ' — sent to Claude';
      color: var(--accent-link);
      font-style: italic;
      font-size: 0.75rem;
    }

    .comment-action-btn:disabled {
      opacity: 0.25;
      cursor: default;
      pointer-events: none;
    }

    #submit-to-claude:disabled {
      opacity: 0.4;
      cursor: default;
    }

    .comment-text {
      color: var(--text-primary);
      font-size: 0.875rem;
      line-height: 1.5;
      white-space: pre-wrap;
      word-break: break-word;
    }

    .comment-edit-form {
      margin-top: 0.5rem;
    }

    .comment-edit-textarea {
      width: 100%;
      min-height: 80px;
      padding: 0.75rem;
      background: var(--bg-secondary);
      border: 1px solid var(--accent-primary);
      border-radius: 8px;
      color: var(--text-primary);
      font-family: inherit;
      font-size: 0.875rem;
      resize: vertical;
      margin-bottom: 0.5rem;
    }

    .comment-edit-textarea:focus {
      outline: none;
      border-color: var(--accent-primary);
      box-shadow: 0 0 0 2px rgba(212, 181, 247, 0.1);
    }

    .comment-edit-buttons {
      display: flex;
      gap: 0.5rem;
    }

    .comment-edit-buttons button {
      flex: 1;
      padding: 0.5rem;
      border: none;
      border-radius: 6px;
      font-weight: 600;
      font-size: 0.75rem;
      cursor: pointer;
      transition: all 0.2s;
    }

    .comment-form {
      padding: 1rem;
      border-top: 1px solid var(--bg-border);
      background: var(--bg-primary);
    }

    .comment-form textarea {
      width: 100%;
      min-height: 100px;
      padding: 0.75rem;
      background: var(--bg-secondary);
      border: 1px solid var(--bg-border);
      border-radius: 8px;
      color: var(--text-primary);
      font-family: inherit;
      font-size: 0.875rem;
      resize: vertical;
      margin-bottom: 0.75rem;
      transition: all 0.2s;
    }

    .comment-form textarea:focus {
      outline: none;
      border-color: var(--accent-primary);
      box-shadow: 0 0 0 2px rgba(212, 181, 247, 0.1);
    }

    /* TipTap Editor Styles */
    .tiptap-editor {
      width: 100%;
      min-height: 100px;
      padding: 0.75rem;
      background: var(--bg-secondary);
      border: 1px solid var(--bg-border);
      border-radius: 8px;
      color: var(--text-primary);
      font-family: inherit;
      font-size: 0.875rem;
      margin-bottom: 0.75rem;
      transition: all 0.2s;
      overflow-y: auto;
      max-height: 300px;
    }

    .tiptap-editor:focus-within {
      outline: none;
      border-color: var(--accent-primary);
      box-shadow: 0 0 0 2px rgba(212, 181, 247, 0.1);
    }

    .tiptap-editor .ProseMirror {
      outline: none;
      min-height: 60px;
    }

    .tiptap-editor .ProseMirror p {
      margin: 0 0 0.5em 0;
    }

    .tiptap-editor .ProseMirror p:last-child {
      margin-bottom: 0;
    }

    .tiptap-editor .ProseMirror strong {
      color: var(--accent-primary);
      font-weight: 600;
    }

    .tiptap-editor .ProseMirror em {
      color: var(--text-secondary);
      font-style: italic;
    }

    .tiptap-editor .ProseMirror code {
      background: rgba(255, 199, 153, 0.15);
      color: var(--accent-secondary);
      padding: 0.15em 0.3em;
      border-radius: 3px;
      font-family: 'SF Mono', 'Fira Code', monospace;
      font-size: 0.85em;
    }

    .tiptap-editor .ProseMirror ul,
    .tiptap-editor .ProseMirror ol {
      padding-left: 1.5rem;
      margin: 0.5em 0;
    }

    .tiptap-editor .ProseMirror li {
      margin: 0.25em 0;
    }

    .tiptap-editor .ProseMirror hr {
      border: none;
      border-top: 1px solid var(--bg-border);
      margin: 1em 0;
    }

    .tiptap-editor .ProseMirror h1 {
      color: var(--h1-color);
      font-size: 1.5em;
      font-weight: 700;
      margin: 0.5em 0;
    }

    .tiptap-editor .ProseMirror h2 {
      color: var(--accent-secondary);
      font-size: 1.25em;
      font-weight: 600;
      margin: 0.5em 0;
    }

    .tiptap-editor .ProseMirror h3 {
      color: var(--accent-link);
      font-size: 1.1em;
      font-weight: 600;
      margin: 0.5em 0;
    }

    .tiptap-editor .ProseMirror a {
      color: var(--accent-link);
      text-decoration: underline;
    }

    .tiptap-editor .ProseMirror blockquote {
      border-left: 3px solid var(--accent-primary);
      padding-left: 1em;
      margin: 0.5em 0;
      font-style: italic;
      opacity: 0.9;
    }

    .tiptap-editor .ProseMirror pre {
      background: rgba(0, 0, 0, 0.3);
      border-radius: 4px;
      padding: 0.75em;
      overflow-x: auto;
      margin: 0.5em 0;
    }

    .tiptap-editor .ProseMirror pre code {
      background: none;
      padding: 0;
      color: var(--text-primary);
    }

    .comment-form-buttons {
      display: flex;
      gap: 0.5rem;
    }

    .comment-form button {
      flex: 1;
      padding: 0.75rem;
      border: none;
      border-radius: 6px;
      font-weight: 600;
      font-size: 0.875rem;
      cursor: pointer;
      transition: all 0.2s;
    }

    .btn-primary {
      background: linear-gradient(135deg, var(--accent-primary), var(--h1-color));
      color: var(--bg-primary);
    }

    .btn-primary:hover {
      transform: translateY(-1px);
      box-shadow: 0 4px 8px rgba(212, 181, 247, 0.3);
    }

    .btn-secondary {
      background: rgba(138, 208, 199, 0.15);
      color: var(--accent-link);
      border: 1px solid var(--accent-link);
    }

    .btn-secondary:hover {
      background: rgba(138, 208, 199, 0.25);
    }

    .btn-danger {
      background: rgba(255, 107, 107, 0.15);
      color: var(--error-color);
      border: 1px solid var(--error-color);
    }

    .btn-danger:hover {
      background: rgba(255, 107, 107, 0.25);
    }

    .empty-state {
      text-align: center;
      padding: 3rem 1.5rem;
      color: var(--text-tertiary);
    }

    .empty-state-icon {
      font-size: 3rem;
      margin-bottom: 1rem;
      opacity: 0.3;
    }

    .empty-state-text {
      font-size: 0.875rem;
    }

    /* Modal Styles */
    .modal-overlay {
      position: fixed;
      top: 0;
      left: 0;
      right: 0;
      bottom: 0;
      background: rgba(0, 0, 0, 0.7);
      display: none;
      align-items: center;
      justify-content: center;
      z-index: 2000;
    }

    .modal-overlay.show {
      display: flex;
    }

    .modal {
      background: var(--bg-secondary);
      border: 1px solid var(--bg-border);
      border-radius: 12px;
      padding: 2rem;
      max-width: 600px;
      width: 90%;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
    }

    .modal h3 {
      color: var(--h1-color);
      font-size: 1.5rem;
      margin: 0 0 1.5rem 0;
    }

    .modal-section {
      margin-bottom: 1.5rem;
    }

    .modal-section label {
      display: block;
      color: var(--accent-primary);
      font-size: 0.875rem;
      font-weight: 600;
      margin-bottom: 0.5rem;
    }

    .modal-section input,
    .modal-section textarea {
      width: 100%;
      padding: 0.75rem;
      background: var(--bg-primary);
      border: 1px solid var(--bg-border);
      border-radius: 6px;
      color: var(--text-primary);
      font-family: 'SF Mono', monospace;
      font-size: 0.875rem;
    }

    .modal-section input:focus,
    .modal-section textarea:focus {
      outline: none;
      border-color: var(--accent-primary);
    }

    .modal-section .copy-btn {
      margin-top: 0.5rem;
      padding: 0.5rem 1rem;
      background: rgba(138, 208, 199, 0.15);
      border: 1px solid var(--accent-link);
      color: var(--accent-link);
      border-radius: 6px;
      cursor: pointer;
      font-size: 0.875rem;
      transition: all 0.2s;
    }

    .modal-section .copy-btn:hover {
      background: rgba(138, 208, 199, 0.25);
    }

    .modal-buttons {
      display: flex;
      gap: 0.75rem;
      justify-content: flex-end;
      margin-top: 2rem;
    }

    .modal-buttons button {
      padding: 0.75rem 1.5rem;
      border: none;
      border-radius: 6px;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.2s;
    }

    /* Preview Modal */
    .modal.preview-modal {
      max-width: 900px;
    }

    .diff-viewer {
      background: var(--bg-primary);
      border: 1px solid var(--bg-border);
      border-radius: 8px;
      max-height: 60vh;
      overflow-y: auto;
      font-family: 'SF Mono', monospace;
      font-size: 0.875rem;
      line-height: 1.6;
    }

    .diff-line {
      padding: 0.25rem 1rem;
      white-space: pre-wrap;
      word-break: break-all;
    }

    .diff-line-same {
      color: var(--text-secondary);
    }

    .diff-line-add {
      background: rgba(138, 208, 199, 0.15);
      color: var(--accent-link);
    }

    .diff-line-remove {
      background: rgba(255, 107, 107, 0.15);
      color: var(--error-color);
      text-decoration: line-through;
    }

    .preview-tabs {
      display: flex;
      gap: 0.5rem;
      margin-bottom: 1rem;
      border-bottom: 1px solid var(--bg-border);
    }

    .preview-tab {
      padding: 0.75rem 1.5rem;
      background: none;
      border: none;
      color: var(--text-secondary);
      cursor: pointer;
      border-bottom: 2px solid transparent;
      transition: all 0.2s;
      font-weight: 600;
    }

    .preview-tab:hover {
      color: var(--accent-primary);
    }

    .preview-tab.active {
      color: var(--h1-color);
      border-bottom-color: var(--h1-color);
    }

    .preview-content {
      display: none;
    }

    .preview-content.active {
      display: block;
    }

    .full-preview {
      background: var(--bg-primary);
      border: 1px solid var(--bg-border);
      border-radius: 8px;
      padding: 1rem;
      max-height: 60vh;
      overflow-y: auto;
      font-family: 'SF Mono', monospace;
      font-size: 0.875rem;
      line-height: 1.6;
      white-space: pre-wrap;
      color: var(--text-primary);
    }

    .paste-instructions {
      background: rgba(212, 181, 247, 0.1);
      border: 1px solid var(--accent-primary);
      border-radius: 8px;
      padding: 1rem;
      margin-bottom: 1rem;
    }

    .paste-instructions h4 {
      color: var(--accent-primary);
      font-size: 0.875rem;
      margin: 0 0 0.5rem 0;
    }

    .paste-instructions p {
      color: var(--text-secondary);
      font-size: 0.875rem;
      margin: 0;
    }

    .paste-area {
      width: 100%;
      min-height: 200px;
      padding: 1rem;
      background: var(--bg-primary);
      border: 2px dashed var(--bg-border);
      border-radius: 8px;
      color: var(--text-primary);
      font-family: 'SF Mono', monospace;
      font-size: 0.875rem;
      resize: vertical;
      margin-bottom: 1rem;
    }

    .paste-area:focus {
      outline: none;
      border-color: var(--accent-primary);
    }

    /* Loading States */
    .btn-loading {
      position: relative;
      pointer-events: none;
      opacity: 0.6;
    }

    .btn-loading::after {
      content: '';
      position: absolute;
      width: 16px;
      height: 16px;
      top: 50%;
      left: 50%;
      margin-left: -8px;
      margin-top: -8px;
      border: 2px solid #ffffff;
      border-radius: 50%;
      border-top-color: transparent;
      animation: spinner 0.6s linear infinite;
    }

    @keyframes spinner {
      to { transform: rotate(360deg); }
    }

    /* Notification */
    .notification {
      position: fixed;
      top: 50%;
      left: 50%;
      transform: translate(-50%, -50%);
      background: var(--bg-secondary);
      border: 1px solid var(--bg-border);
      border-radius: 12px;
      padding: 1.5rem 2rem;
      box-shadow: 0 8px 32px rgba(0, 0, 0, 0.5);
      z-index: 3000;
      display: none;
    }

    .notification.show {
      display: block;
      animation: fadeIn 0.3s;
    }

    @keyframes fadeIn {
      from { opacity: 0; transform: translate(-50%, -60%); }
      to { opacity: 1; transform: translate(-50%, -50%); }
    }

    .notification.success {
      border-color: var(--accent-link);
    }

    .notification.error {
      border-color: var(--error-color);
    }

    .notification-content {
      display: flex;
      align-items: center;
      gap: 1rem;
    }

    .notification-icon {
      font-size: 2rem;
    }

    .notification-text {
      color: var(--text-primary);
    }

    .notification-title {
      font-weight: 600;
      margin-bottom: 0.25rem;
      font-size: 1rem;
    }

    .notification-message {
      font-size: 0.875rem;
      color: var(--text-secondary);
    }

    /* Theme Switcher */
    .theme-card {
      padding: 1rem;
      border: 2px solid var(--bg-border);
      border-radius: 8px;
      cursor: pointer;
      transition: all 0.2s;
      background: var(--bg-primary);
    }

    .theme-card:hover {
      border-color: var(--accent-primary);
      transform: translateY(-2px);
    }

    .theme-card.active {
      border-color: var(--h1-color);
      background: rgba(255, 182, 193, 0.08);
    }

    .theme-card-name {
      font-weight: 600;
      color: var(--accent-primary);
      margin-bottom: 0.25rem;
      font-size: 0.9rem;
    }

    .theme-card-desc {
      font-size: 0.75rem;
      color: var(--text-secondary);
      line-height: 1.4;
    }

    .theme-card-preview {
      display: flex;
      gap: 0.25rem;
      margin-top: 0.5rem;
      height: 24px;
    }

    .theme-color-swatch {
      flex: 1;
      border-radius: 3px;
    }

    /* Widget System Styles */
    .widgets {
      margin-top: 2rem;
      display: flex;
      flex-direction: column;
      gap: 1rem;
    }

    .widget-loading {
      color: var(--text-tertiary);
      font-style: italic;
      padding: 1rem;
      text-align: center;
    }

    .widget-error {
      background: var(--bg-secondary);
      border: 1px solid var(--error-color);
      border-radius: 4px;
      padding: 1rem;
      color: var(--error-color);
    }

    .widget-card {
      background: var(--bg-secondary);
      border: 1px solid var(--bg-border);
      border-radius: 8px;
      padding: 1rem;
    }

    .widget-file-tree {
      background: var(--bg-secondary);
      border: 1px solid var(--bg-border);
      border-radius: 8px;
      overflow: hidden;
    }

    .widget-file-tree .widget-header {
      padding: 1rem;
      border-bottom: 1px solid var(--bg-border);
      background: var(--bg-tertiary);
    }

    .widget-file-tree .widget-header h3 {
      margin: 0;
      color: var(--text-primary);
      font-size: 1rem;
    }

    .widget-file-tree .widget-body {
      padding: 0.5rem;
      max-height: 400px;
      overflow-y: auto;
    }

    .file-item {
      padding: 0.5rem;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.5rem;
      border-radius: 4px;
      transition: background 0.2s;
    }

    .file-item:hover {
      background: var(--bg-tertiary);
    }

    .file-icon {
      font-size: 1.2rem;
    }

    .file-name {
      color: var(--text-primary);
      font-size: 0.9rem;
    }

    /* Recent Files Widget */
    .widget-recent-files {
      background: var(--bg-secondary);
      border: 1px solid var(--bg-border);
      border-radius: 8px;
      overflow: hidden;
    }

    .widget-recent-files .widget-header {
      padding: 1rem;
      border-bottom: 1px solid var(--bg-border);
      background: var(--bg-tertiary);
    }

    .widget-recent-files .widget-header h3 {
      margin: 0;
      color: var(--text-primary);
      font-size: 1rem;
    }

    .widget-recent-files .widget-body {
      padding: 0.5rem;
    }

    .recent-file-item {
      padding: 0.75rem;
      cursor: pointer;
      display: flex;
      align-items: center;
      gap: 0.75rem;
      border-radius: 4px;
      transition: background 0.2s;
    }

    .recent-file-item:hover {
      background: var(--bg-tertiary);
    }

    .recent-file-item .file-info {
      flex: 1;
      display: flex;
      flex-direction: column;
      gap: 0.25rem;
    }

    .recent-file-item .file-name {
      color: var(--text-primary);
      font-size: 0.9rem;
    }

    .recent-file-item .file-time {
      color: var(--text-tertiary);
      font-size: 0.75rem;
    }

    /* Document Stats Widget */
    .widget-document-stats {
      background: var(--bg-secondary);
      border: 1px solid var(--bg-border);
      border-radius: 8px;
      overflow: hidden;
    }

    .widget-document-stats .widget-header {
      padding: 1rem;
      border-bottom: 1px solid var(--bg-border);
      background: var(--bg-tertiary);
    }

    .widget-document-stats .widget-header h3 {
      margin: 0;
      color: var(--text-primary);
      font-size: 1rem;
    }

    .widget-document-stats .widget-body {
      padding: 1rem;
    }

    .stats-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(120px, 1fr));
      gap: 1rem;
    }

    .stat-item {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 0.25rem;
      padding: 0.75rem;
      background: var(--bg-tertiary);
      border-radius: 6px;
    }

    .stat-value {
      font-size: 1.5rem;
      font-weight: 600;
      color: var(--accent-primary);
    }

    .stat-label {
      font-size: 0.75rem;
      color: var(--text-secondary);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    /* Tab Navigation Bar */
    .tab-bar {
      display: flex;
      background: var(--bg-secondary);
      border-bottom: 2px solid var(--bg-border);
      padding: 0.5rem 1rem;
      gap: 0.5rem;
      flex-shrink: 0;
      height: 60px;
      align-items: center;
    }

    .tab-button {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      padding: 0.75rem 1.5rem;
      border: none;
      background: transparent;
      color: var(--text-secondary);
      cursor: pointer;
      border-radius: 8px;
      transition: all 0.2s ease;
      font-size: 1rem;
      font-weight: 500;
      position: relative;
    }

    .tab-button:hover {
      background: var(--bg-tertiary);
      color: var(--text-primary);
    }

    .tab-button.active {
      background: var(--bg-tertiary);
      color: var(--accent-primary);
      font-weight: 600;
    }

    .tab-button.active::after {
      content: '';
      position: absolute;
      bottom: -0.5rem;
      left: 50%;
      transform: translateX(-50%);
      width: 60%;
      height: 2px;
      background: var(--accent-primary);
    }

    .tab-icon {
      font-size: 1.2rem;
      line-height: 1;
    }

    .tab-label {
      line-height: 1;
    }

    /* Tab Content Wrapper */
    .tab-content-wrapper {
      flex: 1;
      overflow: hidden;
      position: relative;
    }

    .tab-content {
      display: none;
      width: 100%;
      height: 100%;
      position: absolute;
      top: 0;
      left: 0;
    }

    .tab-content.active {
      display: flex;
    }

    /* Notes Tab Layout - 3 columns */
    #tab-notes-content {
      flex-direction: row;
    }

    #tab-notes-content #sidebar {
      width: 360px;
      flex-shrink: 0;
    }

    #tab-notes-content #content {
      flex: 1;
    }

    #tab-notes-content #outline {
      width: 280px;
      flex-shrink: 0;
    }

    /* Tutorial Tab Layout - Sidebar + Main */
    #tab-tutorial-content {
      flex-direction: row;
    }

    .tutorial-sidebar {
      width: 300px;
      background: var(--bg-secondary);
      border-right: 1px solid var(--bg-border);
      overflow-y: auto;
      flex-shrink: 0;
      padding: 1rem;
    }

    .badge-display {
      margin-bottom: 2rem;
    }

    .badge-display h3 {
      color: var(--text-primary);
      font-size: 1.2rem;
      margin-bottom: 1rem;
    }

    .badges {
      display: flex;
      gap: 1rem;
      flex-wrap: wrap;
    }

    .badge {
      font-size: 3rem;
      opacity: 1;
      transition: transform 0.2s;
    }

    .badge.locked {
      opacity: 0.3;
      filter: grayscale(100%);
    }

    .badge:not(.locked):hover {
      transform: scale(1.1);
    }

    .lesson-navigation {
      margin-top: 1.5rem;
    }

    .tutorial-main {
      flex: 1;
      overflow-y: auto;
      padding: 2rem;
    }

    .tutorial-welcome {
      max-width: 800px;
      margin: 0 auto;
    }

    .tutorial-welcome h1 {
      color: var(--heading-h1);
      font-size: 2.5rem;
      margin-bottom: 1rem;
    }

    .tutorial-welcome p {
      color: var(--text-secondary);
      font-size: 1.1rem;
    }

    /* System Tab Layout - 3-Panel Documentation Hub */
    #tab-system-content {
      flex-direction: row;
    }

    /* ===== LEFT PANEL ===== */
    .system-left-panel {
      width: 300px;
      flex-shrink: 0;
      background: var(--bg-secondary);
      border-right: 1px solid var(--bg-border);
      overflow-y: auto;
      display: flex;
      flex-direction: column;
    }

    .system-accordion-section {
      border-bottom: 1px solid var(--bg-border);
    }

    .system-accordion-header {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      width: 100%;
      padding: 0.75rem 1rem;
      background: none;
      border: none;
      color: var(--text-secondary);
      font-size: 0.7rem;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      font-weight: 600;
      cursor: pointer;
      transition: all 0.15s;
      min-height: 44px;
    }

    .system-accordion-header:hover {
      background: var(--bg-tertiary);
      color: var(--text-primary);
    }

    .system-accordion-header:focus-visible {
      outline: 2px solid var(--accent-primary);
      outline-offset: -2px;
    }

    .system-accordion-header[aria-expanded="true"] {
      color: var(--accent-primary);
    }

    .system-accordion-chevron {
      width: 0;
      height: 0;
      border-left: 5px solid currentColor;
      border-top: 4px solid transparent;
      border-bottom: 4px solid transparent;
      transition: transform 0.2s;
      flex-shrink: 0;
    }

    .system-accordion-header[aria-expanded="true"] .system-accordion-chevron {
      transform: rotate(90deg);
    }

    .system-accordion-body {
      padding: 0 1rem 1rem;
    }

    .system-accordion-body[hidden] {
      display: none;
    }

    /* System Health dashboard */
    .health-preview-grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 0.5rem;
    }

    .health-preview-card {
      background: var(--bg-tertiary);
      border: 1px solid var(--bg-border);
      border-radius: 6px;
      padding: 0.5rem;
      text-align: center;
    }

    .health-preview-value {
      font-size: 1.25rem;
      font-weight: 700;
      color: var(--accent-primary);
      opacity: 0.3;
    }

    .health-preview-label {
      font-size: 0.65rem;
      color: var(--text-tertiary);
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }

    .system-health-hint {
      color: var(--text-tertiary);
      font-size: 0.8rem;
      text-align: center;
      margin-top: 0.75rem;
    }

    /* Documentation nav */
    .system-nav-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }

    .system-nav-item {
      display: flex;
      align-items: center;
      gap: 0.5rem;
      width: 100%;
      padding: 0.5rem 0.75rem;
      background: none;
      border: none;
      border-radius: 6px;
      color: var(--text-secondary);
      font-size: 0.9rem;
      cursor: pointer;
      text-align: left;
      transition: all 0.15s;
      min-height: 36px;
      border-left: 2px solid transparent;
    }

    .system-nav-item:hover {
      background: var(--bg-tertiary);
      color: var(--text-primary);
    }

    .system-nav-item:focus-visible {
      outline: 2px solid var(--accent-primary);
      outline-offset: -2px;
    }

    .system-nav-item[aria-current="true"] {
      background: rgba(212, 181, 247, 0.12);
      color: var(--accent-primary);
      font-weight: 600;
      border-left-color: var(--accent-primary);
    }

    .system-nav-icon {
      flex-shrink: 0;
      width: 1.2em;
      text-align: center;
    }

    /* Features folder */
    .system-nav-folder {
      margin-top: 0.25rem;
    }

    .system-nav-folder-header {
      display: flex;
      align-items: center;
      gap: 0.4rem;
      width: 100%;
      padding: 0.5rem 0.5rem;
      background: none;
      border: none;
      border-radius: 6px;
      color: var(--text-secondary);
      font-size: 0.9rem;
      font-weight: 500;
      cursor: pointer;
      text-align: left;
      transition: all 0.15s;
      min-height: 36px;
    }

    .system-nav-folder-header:hover {
      background: var(--bg-tertiary);
      color: var(--text-primary);
    }

    .system-nav-folder-header:focus-visible {
      outline: 2px solid var(--accent-primary);
      outline-offset: -2px;
    }

    .system-nav-folder-chevron {
      width: 0;
      height: 0;
      border-left: 5px solid var(--text-tertiary);
      border-top: 4px solid transparent;
      border-bottom: 4px solid transparent;
      transition: transform 0.15s;
      flex-shrink: 0;
    }

    .system-nav-folder-header[aria-expanded="true"] .system-nav-folder-chevron {
      transform: rotate(90deg);
    }

    .system-nav-count {
      margin-left: auto;
      font-size: 0.75rem;
      color: var(--text-tertiary);
      background: var(--bg-tertiary);
      padding: 0.1rem 0.4rem;
      border-radius: 8px;
    }

    .system-nav-folder-items {
      list-style: none;
      padding: 0 0 0 1.5rem;
      margin: 0.25rem 0 0 0;
    }

    .system-nav-folder-items[hidden] {
      display: none;
    }

    .system-nav-folder-items .system-nav-item {
      font-size: 0.85rem;
      padding: 0.35rem 0.5rem;
    }

    /* ===== CENTER PANEL ===== */
    .system-center-panel {
      flex: 1;
      display: flex;
      flex-direction: column;
      overflow: hidden;
      min-width: 0;
      position: relative;
    }

    .system-content-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.75rem 1.5rem;
      border-bottom: 1px solid var(--bg-border);
      background: var(--bg-secondary);
      flex-shrink: 0;
    }

    .system-doc-title {
      font-size: 0.85rem;
      color: var(--text-tertiary);
      font-weight: 500;
    }

    .system-view-toggle {
      display: none;
      border: 1px solid var(--bg-border);
      border-radius: 6px;
      overflow: hidden;
    }

    .system-view-toggle.visible {
      display: flex;
    }

    .system-toggle-btn {
      padding: 0.35rem 0.75rem;
      background: none;
      border: none;
      color: var(--text-secondary);
      font-size: 0.8rem;
      cursor: pointer;
      transition: all 0.15s;
    }

    .system-toggle-btn:hover {
      background: var(--bg-tertiary);
    }

    .system-toggle-btn:focus-visible {
      outline: 2px solid var(--accent-primary);
      outline-offset: -2px;
    }

    .system-toggle-btn[aria-selected="true"] {
      background: var(--accent-primary);
      color: var(--bg-primary);
      font-weight: 600;
    }

    .system-doc-body {
      flex: 1;
      overflow-y: auto;
      padding: 0;
    }

    .system-doc-body .prose {
      max-width: 80ch;
      margin: 0 auto;
      padding: 2rem 2rem 4rem;
    }

    /* System tab empty state */
    .system-empty-state {
      display: flex;
      flex-direction: column;
      align-items: center;
      justify-content: center;
      height: 100%;
      color: var(--text-tertiary);
      text-align: center;
      padding: 2rem;
    }

    .system-empty-icon {
      font-size: 3rem;
      margin-bottom: 1rem;
      opacity: 0.5;
    }

    .system-empty-state h2 {
      color: var(--h2-color);
      font-size: 1.5rem;
      margin-bottom: 0.5rem;
    }

    .system-empty-state p {
      font-size: 0.95rem;
      max-width: 40ch;
    }

    /* System comment FAB */
    .system-comment-fab {
      position: absolute;
      bottom: 1.5rem;
      right: 1.5rem;
      width: 48px;
      height: 48px;
      border-radius: 50%;
      background: var(--accent-primary);
      color: var(--bg-primary);
      border: none;
      font-size: 1.25rem;
      cursor: pointer;
      display: none;
      align-items: center;
      justify-content: center;
      box-shadow: 0 4px 12px rgba(0,0,0,0.3);
      transition: all 0.2s;
      z-index: 10;
    }

    .system-comment-fab.visible {
      display: flex;
    }

    .system-comment-fab:hover {
      transform: scale(1.1);
      box-shadow: 0 6px 16px rgba(0,0,0,0.4);
    }

    .system-comment-fab:focus-visible {
      outline: 2px solid var(--accent-primary);
      outline-offset: 4px;
    }

    .system-comment-fab .badge {
      position: absolute;
      top: -4px;
      right: -4px;
      background: var(--error-color);
      color: white;
      font-size: 0.65rem;
      font-weight: 700;
      width: 18px;
      height: 18px;
      border-radius: 50%;
      display: none;
      align-items: center;
      justify-content: center;
    }

    .system-comment-fab .badge.show {
      display: flex;
    }

    /* System comment panel (slide-in) */
    .system-comment-panel {
      position: absolute;
      top: 0;
      right: 0;
      width: 400px;
      height: 100%;
      background: var(--bg-secondary);
      border-left: 1px solid var(--bg-border);
      z-index: 20;
      display: flex;
      flex-direction: column;
      box-shadow: -4px 0 24px rgba(0,0,0,0.3);
      transform: translateX(100%);
      transition: transform 0.25s ease;
    }

    .system-comment-panel.open {
      transform: translateX(0);
    }

    .system-comment-panel-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 1rem;
      border-bottom: 1px solid var(--bg-border);
      flex-shrink: 0;
    }

    .system-comment-panel-header h3 {
      font-size: 0.9rem;
      color: var(--text-primary);
    }

    .system-comment-close {
      background: none;
      border: none;
      color: var(--text-tertiary);
      cursor: pointer;
      font-size: 1.25rem;
      padding: 0.25rem;
      border-radius: 4px;
    }

    .system-comment-close:hover {
      color: var(--text-primary);
      background: var(--bg-tertiary);
    }

    .system-comment-close:focus-visible {
      outline: 2px solid var(--accent-primary);
      outline-offset: -2px;
    }

    .system-comment-list {
      flex: 1;
      overflow-y: auto;
      padding: 1rem;
    }

    .system-comment-item {
      background: var(--bg-tertiary);
      border: 1px solid var(--bg-border);
      border-radius: 8px;
      padding: 0.75rem;
      margin-bottom: 0.75rem;
    }

    .system-comment-item.submitted {
      opacity: 0.5;
    }

    .system-comment-meta {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-bottom: 0.5rem;
      font-size: 0.75rem;
      color: var(--text-tertiary);
    }

    .system-comment-text {
      font-size: 0.9rem;
      line-height: 1.5;
      color: var(--text-primary);
      white-space: pre-wrap;
    }

    .system-comment-actions {
      display: flex;
      gap: 0.5rem;
      margin-top: 0.5rem;
    }

    .system-comment-action-btn {
      background: none;
      border: none;
      color: var(--text-tertiary);
      font-size: 0.75rem;
      cursor: pointer;
      padding: 0.2rem 0.4rem;
      border-radius: 4px;
    }

    .system-comment-action-btn:hover {
      color: var(--accent-primary);
      background: var(--bg-secondary);
    }

    .system-comment-action-btn:focus-visible {
      outline: 2px solid var(--accent-primary);
      outline-offset: -2px;
    }

    .system-comment-action-btn.submit-btn {
      color: var(--success-color);
    }

    .system-comment-action-btn.submit-btn:hover {
      color: var(--bg-primary);
      background: var(--success-color);
    }

    .system-comment-input-area {
      border-top: 1px solid var(--bg-border);
      padding: 1rem;
      flex-shrink: 0;
    }

    .system-comment-editor {
      width: 100%;
      min-height: 60px;
      max-height: 150px;
      padding: 0.5rem;
      background: var(--bg-tertiary);
      border: 1px solid var(--bg-border);
      border-radius: 6px;
      color: var(--text-primary);
      font-size: 0.9rem;
      resize: vertical;
      font-family: inherit;
    }

    .system-comment-editor:focus {
      outline: none;
      border-color: var(--accent-primary);
    }

    .system-comment-submit-row {
      display: flex;
      justify-content: space-between;
      align-items: center;
      margin-top: 0.5rem;
    }

    .system-comment-add-btn {
      padding: 0.4rem 1rem;
      background: var(--accent-primary);
      color: var(--bg-primary);
      border: none;
      border-radius: 6px;
      font-size: 0.85rem;
      font-weight: 600;
      cursor: pointer;
    }

    .system-comment-add-btn:hover {
      opacity: 0.9;
    }

    .system-comment-add-btn:focus-visible {
      outline: 2px solid var(--accent-primary);
      outline-offset: 4px;
    }

    .system-comment-claude-btn {
      padding: 0.4rem 0.75rem;
      background: none;
      border: 1px solid var(--accent-link);
      color: var(--accent-link);
      border-radius: 6px;
      font-size: 0.8rem;
      cursor: pointer;
    }

    .system-comment-claude-btn:hover {
      background: rgba(138, 208, 199, 0.1);
    }

    .system-comment-claude-btn:focus-visible {
      outline: 2px solid var(--accent-link);
      outline-offset: 2px;
    }

    /* ===== RIGHT PANEL ===== */
    .system-right-panel {
      width: 260px;
      flex-shrink: 0;
      background: var(--bg-secondary);
      border-left: 1px solid var(--bg-border);
      overflow-y: auto;
      display: flex;
      flex-direction: column;
    }

    .system-right-section {
      padding: 1.25rem 1rem;
      border-bottom: 1px solid var(--bg-border);
    }

    .system-right-section:last-child {
      border-bottom: none;
    }

    .system-right-section-header {
      font-size: 0.7rem;
      text-transform: uppercase;
      letter-spacing: 0.1em;
      color: var(--accent-primary);
      margin-bottom: 0.75rem;
      font-weight: 600;
    }

    .system-right-panel .setting-item {
      margin-bottom: 0.75rem;
    }

    .system-right-panel .setting-item:last-child {
      margin-bottom: 0;
    }

    .system-right-panel .setting-item label {
      display: block;
      color: var(--text-secondary);
      font-size: 0.85rem;
      margin-bottom: 0.35rem;
      font-weight: 500;
    }

    .system-right-panel .setting-item select {
      width: 100%;
      padding: 0.4rem 0.5rem;
      background: var(--bg-tertiary);
      border: 1px solid var(--bg-border);
      border-radius: 4px;
      color: var(--text-primary);
      font-size: 0.9rem;
      cursor: pointer;
    }

    .system-right-panel .setting-item select:hover {
      border-color: var(--accent-primary);
    }

    /* System outline */
    .system-outline-section {
      flex: 1;
    }

    #system-outline-content .outline-list {
      list-style: none;
      padding: 0;
      margin: 0;
    }

    #system-outline-content .outline-link {
      display: block;
      padding: 0.3rem 0.5rem;
      color: var(--text-secondary);
      text-decoration: none;
      font-size: 0.8rem;
      border-radius: 4px;
      transition: all 0.15s;
      border-left: 2px solid transparent;
      cursor: pointer;
    }

    #system-outline-content .outline-link:hover {
      color: var(--text-primary);
      background: var(--bg-tertiary);
    }

    #system-outline-content .outline-link.active {
      color: var(--accent-primary);
      border-left-color: var(--accent-primary);
      font-weight: 500;
    }

    #system-outline-content .outline-link.level-1 { padding-left: 0.5rem; font-weight: 500; }
    #system-outline-content .outline-link.level-2 { padding-left: 1rem; }
    #system-outline-content .outline-link.level-3 { padding-left: 1.5rem; font-size: 0.78rem; opacity: 0.85; }
    #system-outline-content .outline-link.level-4 { padding-left: 2rem; font-size: 0.75rem; opacity: 0.7; }

    .system-outline-empty {
      color: var(--text-tertiary);
      font-size: 0.85rem;
      text-align: center;
      padding: 1rem 0;
    }

    /* ===== GHERKIN CARDS ===== */
    .gherkin-container {
      max-width: 80ch;
      margin: 0 auto;
      padding: 2rem 2rem 4rem;
    }

    .gherkin-feature-header {
      margin-bottom: 2rem;
    }

    .gherkin-feature-title {
      font-size: 1.75rem;
      font-weight: 700;
      color: var(--h1-color);
      margin-bottom: 0.5rem;
    }

    .gherkin-feature-desc {
      color: var(--text-secondary);
      font-size: 0.95rem;
      line-height: 1.6;
    }

    .gherkin-card {
      background: var(--bg-secondary);
      border: 1px solid var(--bg-border);
      border-radius: 8px;
      margin-bottom: 1rem;
      overflow: hidden;
      transition: border-color 0.2s;
    }

    .gherkin-card:hover {
      border-color: var(--accent-primary);
    }

    .gherkin-card-header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      padding: 0.75rem 1rem;
      cursor: pointer;
      user-select: none;
      min-height: 44px;
    }

    .gherkin-card-header:focus-visible {
      outline: 2px solid var(--accent-primary);
      outline-offset: -2px;
    }

    .gherkin-card-title {
      font-size: 0.95rem;
      font-weight: 600;
    }

    .gherkin-card-chevron {
      font-size: 0.75rem;
      color: var(--text-tertiary);
      transition: transform 0.15s;
    }

    .gherkin-card[aria-expanded="false"] .gherkin-card-chevron {
      transform: rotate(-90deg);
    }

    .gherkin-card[aria-expanded="false"] .gherkin-card-body {
      display: none;
    }

    .gherkin-card-body {
      padding: 0.5rem 1rem 1rem;
      border-top: 1px solid var(--bg-border);
    }

    .gherkin-card.background .gherkin-card-header {
      background: rgba(138, 208, 199, 0.06);
    }

    .gherkin-card.background .gherkin-card-title {
      color: var(--accent-link);
    }

    .gherkin-card.scenario .gherkin-card-title {
      color: var(--h2-color);
    }

    .gherkin-card.scenario-outline .gherkin-card-title {
      color: var(--h4-color);
    }

    .gherkin-step {
      display: flex;
      gap: 0.5rem;
      padding: 0.3rem 0;
      font-size: 0.875rem;
      font-family: 'SF Mono', 'Monaco', 'Inconsolata', 'Roboto Mono', monospace;
      line-height: 1.5;
    }

    .gherkin-keyword {
      flex-shrink: 0;
      font-weight: 600;
      min-width: 4.5em;
      text-align: right;
    }

    .gherkin-keyword.given { color: var(--h3-color); }
    .gherkin-keyword.when { color: var(--h2-color); }
    .gherkin-keyword.then { color: var(--success-color); }
    .gherkin-keyword.and { color: var(--accent-primary); }
    .gherkin-keyword.but { color: var(--warning-color); }

    .gherkin-step-text {
      color: var(--text-primary);
    }

    .gherkin-comment {
      color: var(--text-tertiary);
      font-style: italic;
      padding: 0.25rem 0;
      font-size: 0.85rem;
    }

    .gherkin-examples-table {
      width: 100%;
      border-collapse: collapse;
      margin: 0.75rem 0 0.5rem;
      font-size: 0.85rem;
      font-family: 'SF Mono', 'Monaco', 'Inconsolata', 'Roboto Mono', monospace;
    }

    .gherkin-examples-table th {
      text-align: left;
      padding: 0.4rem 0.75rem;
      background: var(--bg-tertiary);
      color: var(--warning-color);
      font-size: 0.8rem;
      border-bottom: 2px solid var(--bg-border);
    }

    .gherkin-examples-table td {
      padding: 0.35rem 0.75rem;
      border-bottom: 1px solid var(--bg-border);
    }
  </style>
</head>
<body>
  <!-- Tab Navigation Bar -->
  <div class="tab-bar">
    <button class="tab-button active" data-tab="notes">
      <span class="tab-icon">📝</span>
      <span class="tab-label">Notes</span>
    </button>
    <button class="tab-button" data-tab="tutorial">
      <span class="tab-icon">🎓</span>
      <span class="tab-label">Tutorial</span>
    </button>
    <button class="tab-button" data-tab="system">
      <span class="tab-icon">⚙️</span>
      <span class="tab-label">System</span>
    </button>
  </div>

  <!-- Tab Content Wrapper -->
  <div class="tab-content-wrapper">
    <!-- Notes Tab: Existing 3-column layout -->
    <div id="tab-notes-content" class="tab-content active">
      <div id="sidebar">
        <!-- Command Center section removed - now in System tab -->
        <h2 class="sidebar-header files-header">Files</h2>
        <input type="text" id="sidebar-search" placeholder="Filter files... ( / )">
        <div id="file-tree"></div>
      </div>
      <div id="content">
        <div id="markdown-content">
          <div class="prose">
            <h1>Select a file to view</h1>
            <p>Choose a markdown file from the sidebar to get started.</p>
          </div>
        </div>

        <!-- Widget Container -->
        <div id="widget-container" class="widgets">
          <div class="widget-loading">
            Loading widgets...
          </div>
        </div>
      </div>
      <div id="outline">
        <h2>Outline</h2>
        <div id="outline-content">
          <div class="outline-empty">No headings</div>
        </div>
      </div>
    </div>

    <!-- Tutorial Tab: Sidebar + Main content -->
    <div id="tab-tutorial-content" class="tab-content">
      <div class="tutorial-sidebar">
        <!-- Badge display at top -->
        <div class="badge-display">
          <h3>Your Progress</h3>
          <div class="badges">
            <div class="badge locked">🏆</div>
            <div class="badge locked">⭐</div>
            <div class="badge locked">🎯</div>
          </div>
        </div>
        <!-- Lesson navigation -->
        <div class="lesson-navigation">
          <p style="color: var(--text-tertiary); padding: 1rem;">
            Lessons coming soon...
          </p>
        </div>
      </div>
      <div class="tutorial-main">
        <div class="tutorial-welcome">
          <h1>Welcome to Console Tutorial</h1>
          <p>Interactive lessons and guided learning will appear here.</p>
        </div>
      </div>
    </div>

    <!-- System Tab: 3-Panel Documentation Hub -->
    <div id="tab-system-content" class="tab-content">

      <!-- LEFT PANEL: Accordion (Health / Documentation) -->
      <div class="system-left-panel" role="navigation" aria-label="System documentation navigation">

        <!-- System Health accordion -->
        <div class="system-accordion-section">
          <button class="system-accordion-header" id="system-accordion-health" aria-expanded="false" aria-controls="system-body-health">
            <span class="system-accordion-chevron" aria-hidden="true"></span>
            <span>System Health</span>
          </button>
          <div class="system-accordion-body" id="system-body-health" hidden>
            <div class="health-preview-grid">
              <div class="health-preview-card">
                <div class="health-preview-value">--</div>
                <div class="health-preview-label">SSE Clients</div>
              </div>
              <div class="health-preview-card">
                <div class="health-preview-value">--</div>
                <div class="health-preview-label">Errors</div>
              </div>
              <div class="health-preview-card">
                <div class="health-preview-value">--</div>
                <div class="health-preview-label">Watchers</div>
              </div>
              <div class="health-preview-card">
                <div class="health-preview-value">--</div>
                <div class="health-preview-label">Uptime</div>
              </div>
            </div>
            <p class="system-health-hint">Coming soon</p>
          </div>
        </div>

        <!-- Documentation accordion -->
        <div class="system-accordion-section" style="flex: 1; display: flex; flex-direction: column;">
          <button class="system-accordion-header" id="system-accordion-docs" aria-expanded="true" aria-controls="system-body-docs">
            <span class="system-accordion-chevron" aria-hidden="true"></span>
            <span>Documentation</span>
          </button>
          <div class="system-accordion-body" id="system-body-docs" style="flex: 1; overflow-y: auto;">
            <!-- Documentation -->
            <ul class="system-nav-list">
              <li>
                <button class="system-nav-item" data-doc=".self/product/prd.md" aria-current="false">
                  <span class="system-nav-icon" aria-hidden="true">📋</span>
                  <span>Overview (PRD)</span>
                </button>
              </li>
              <li>
                <button class="system-nav-item" data-doc=".self/product/architecture.md" aria-current="false">
                  <span class="system-nav-icon" aria-hidden="true">🏗️</span>
                  <span>Architecture</span>
                </button>
              </li>
              <li>
                <button class="system-nav-item" data-doc=".self/product/product-roadmap.md" aria-current="false">
                  <span class="system-nav-icon" aria-hidden="true">🗺️</span>
                  <span>Roadmap</span>
                </button>
              </li>
              <li>
                <button class="system-nav-item" data-doc=".self/product/vision/console-platform.md" aria-current="false">
                  <span class="system-nav-icon" aria-hidden="true">🔭</span>
                  <span>Vision</span>
                </button>
              </li>
            </ul>

            <!-- Product Areas (nested folders) -->
            <div class="system-nav-folder">
              <button class="system-nav-folder-header" id="system-areas-toggle" aria-expanded="true" aria-controls="system-areas-list">
                <span class="system-nav-folder-chevron" aria-hidden="true"></span>
                <span class="system-nav-icon" aria-hidden="true">🎯</span>
                <span>Product Areas</span>
                <span class="system-nav-count">5</span>
              </button>
              <ul class="system-nav-folder-items" id="system-areas-list">
                <!-- Navigation & Discovery -->
                <li>
                  <div class="system-nav-folder">
                    <button class="system-nav-folder-header" id="system-nav-discovery-toggle" aria-expanded="false" aria-controls="system-nav-discovery-list">
                      <span class="system-nav-folder-chevron" aria-hidden="true"></span>
                      <span class="system-nav-icon" aria-hidden="true">🧭</span>
                      <span>Navigation & Discovery</span>
                      <span class="system-nav-count">4</span>
                    </button>
                    <ul class="system-nav-folder-items" id="system-nav-discovery-list" hidden>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/navigation-discovery/file-tree.md" data-feature="file-tree" aria-current="false">File Tree</button></li>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/navigation-discovery/outline-panel.md" data-feature="outline-panel" aria-current="false">Outline Panel</button></li>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/navigation-discovery/recent-files.md" data-feature="recent-files" aria-current="false">Recent Files</button></li>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/navigation-discovery/keyboard-shortcuts.md" data-feature="keyboard-shortcuts" aria-current="false">Keyboard Shortcuts</button></li>
                    </ul>
                  </div>
                </li>

                <!-- Feedback & Collaboration -->
                <li>
                  <div class="system-nav-folder">
                    <button class="system-nav-folder-header" id="system-feedback-toggle" aria-expanded="false" aria-controls="system-feedback-list">
                      <span class="system-nav-folder-chevron" aria-hidden="true"></span>
                      <span class="system-nav-icon" aria-hidden="true">💬</span>
                      <span>Feedback & Collaboration</span>
                      <span class="system-nav-count">1</span>
                    </button>
                    <ul class="system-nav-folder-items" id="system-feedback-list" hidden>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/feedback-collaboration/commenting.md" data-feature="commenting" aria-current="false">Commenting</button></li>
                    </ul>
                  </div>
                </li>

                <!-- AI-Assisted Editing -->
                <li>
                  <div class="system-nav-folder">
                    <button class="system-nav-folder-header" id="system-ai-toggle" aria-expanded="false" aria-controls="system-ai-list">
                      <span class="system-nav-folder-chevron" aria-hidden="true"></span>
                      <span class="system-nav-icon" aria-hidden="true">🤖</span>
                      <span>AI-Assisted Editing</span>
                      <span class="system-nav-count">1</span>
                    </button>
                    <ul class="system-nav-folder-items" id="system-ai-list" hidden>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/ai-assisted-editing/claude-integration.md" data-feature="claude-integration" aria-current="false">Claude Integration</button></li>
                    </ul>
                  </div>
                </li>

                <!-- Customization & Settings -->
                <li>
                  <div class="system-nav-folder">
                    <button class="system-nav-folder-header" id="system-custom-toggle" aria-expanded="false" aria-controls="system-custom-list">
                      <span class="system-nav-folder-chevron" aria-hidden="true"></span>
                      <span class="system-nav-icon" aria-hidden="true">🎨</span>
                      <span>Customization & Settings</span>
                      <span class="system-nav-count">4</span>
                    </button>
                    <ul class="system-nav-folder-items" id="system-custom-list" hidden>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/customization-settings/theme-system.md" data-feature="theme-system" aria-current="false">Theme System</button></li>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/customization-settings/tab-navigation.md" data-feature="tab-navigation" aria-current="false">Tab Navigation</button></li>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/customization-settings/widget-system.md" data-feature="widget-system" aria-current="false">Widget System</button></li>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/customization-settings/system-tab.md" data-feature="system-tab" aria-current="false">System Tab</button></li>
                    </ul>
                  </div>
                </li>

                <!-- Content Infrastructure -->
                <li>
                  <div class="system-nav-folder">
                    <button class="system-nav-folder-header" id="system-infra-toggle" aria-expanded="false" aria-controls="system-infra-list">
                      <span class="system-nav-folder-chevron" aria-hidden="true"></span>
                      <span class="system-nav-icon" aria-hidden="true">⚡</span>
                      <span>Content Infrastructure</span>
                      <span class="system-nav-count">3</span>
                    </button>
                    <ul class="system-nav-folder-items" id="system-infra-list" hidden>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/content-infrastructure/hot-reload.md" data-feature="hot-reload" aria-current="false">Hot Reload</button></li>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/content-infrastructure/mermaid-support.md" data-feature="mermaid-support" aria-current="false">Mermaid Support</button></li>
                      <li><button class="system-nav-item" data-doc=".self/product/areas/content-infrastructure/document-stats.md" data-feature="document-stats" aria-current="false">Document Stats</button></li>
                    </ul>
                  </div>
                </li>
              </ul>
            </div>
          </div>
        </div>
      </div>

      <!-- CENTER PANEL: Doc viewer + comments -->
      <div class="system-center-panel" role="main">
        <div class="system-content-header">
          <div class="system-doc-title" id="system-doc-title">Select a document</div>
          <div class="system-view-toggle" id="system-view-toggle" role="tablist" aria-label="View toggle">
            <button class="system-toggle-btn" id="system-btn-spec" role="tab" aria-selected="true" aria-controls="system-doc-body">Spec</button>
            <button class="system-toggle-btn" id="system-btn-test" role="tab" aria-selected="false" aria-controls="system-doc-body">Test Scenarios</button>
          </div>
        </div>

        <div class="system-doc-body" id="system-doc-body">
          <div class="system-empty-state" id="system-empty-state">
            <div class="system-empty-icon" aria-hidden="true">📖</div>
            <h2>Command Center</h2>
            <p>Select a document from the left panel to view specs, Gherkin scenarios, and add comments.</p>
          </div>
        </div>

        <!-- Comment FAB -->
        <button class="system-comment-fab" id="system-comment-fab" title="Toggle comments" aria-label="Toggle comment panel">
          💬
          <span class="badge" id="system-comment-badge">0</span>
        </button>

        <!-- Comment Panel (slide-in) -->
        <div class="system-comment-panel" id="system-comment-panel" aria-label="Comments panel">
          <div class="system-comment-panel-header">
            <h3 id="system-comment-panel-title">Comments</h3>
            <button class="system-comment-close" id="system-comment-close" title="Close comments" aria-label="Close comment panel">&times;</button>
          </div>
          <div class="system-comment-list" id="system-comment-list">
            <div class="system-empty-state" style="height: auto; padding: 2rem 1rem;">
              <div style="font-size: 1.5rem; margin-bottom: 0.5rem; opacity: 0.5;">💬</div>
              <p style="font-size: 0.85rem;">No comments yet</p>
            </div>
          </div>
          <div class="system-comment-input-area">
            <textarea class="system-comment-editor" id="system-comment-input" placeholder="Add a comment..." rows="3"></textarea>
            <div class="system-comment-submit-row">
              <button class="system-comment-claude-btn" id="system-send-to-claude" title="Send all comments to Claude for processing">Send to Claude</button>
              <button class="system-comment-add-btn" id="system-add-comment">Add Comment</button>
            </div>
          </div>
        </div>
      </div>

      <!-- RIGHT PANEL: Settings + Outline -->
      <div class="system-right-panel" role="complementary" aria-label="Settings and outline">
        <div class="system-right-section">
          <h3 class="system-right-section-header">Settings</h3>
          <div class="setting-item">
            <label for="theme-select">Theme</label>
            <select id="theme-select" onchange="switchTheme(this.value)">
              <!-- Themes populated by JavaScript -->
            </select>
          </div>
        </div>

        <div class="system-right-section system-outline-section">
          <h3 class="system-right-section-header">Outline</h3>
          <div id="system-outline-content">
            <div class="system-outline-empty">Select a document</div>
          </div>
        </div>
      </div>

    </div>
  </div>

  <div id="status">Reloaded</div>

  <!-- Comment Panel -->
  <button id="comment-fab" title="Toggle comments">
    💬
    <span class="badge" id="comment-badge">0</span>
  </button>

  <div id="comment-panel">
    <div class="comment-panel-header">
      <h3>Comments</h3>
      <button id="close-panel" title="Close">&times;</button>
    </div>
    <div class="comment-list" id="comment-list">
      <div class="empty-state">
        <div class="empty-state-icon">💬</div>
        <div class="empty-state-text">No comments yet<br>Add your first comment below</div>
      </div>
    </div>
    <div class="comment-form">
      <textarea id="comment-input" class="tiptap-editor" placeholder="Add your comment here..."></textarea>
      <div class="comment-form-buttons">
        <button id="add-comment" class="btn-primary">Add Comment</button>
      </div>
      <div class="comment-form-buttons" style="margin-top: 0.5rem;">
        <button id="submit-to-claude" class="btn-secondary">Submit to Claude</button>
        <button id="clear-all-comments" class="btn-danger">Clear All</button>
      </div>
    </div>
  </div>

  <!-- Claude Prompt Modal -->
  <div class="modal-overlay" id="prompt-modal">
    <div class="modal">
      <h3>Claude Prompt Generated</h3>
      <div class="modal-section">
        <label for="prompt-file-path">Prompt File Location</label>
        <input type="text" id="prompt-file-path" readonly>
        <button class="copy-btn" id="copy-path">Copy Path</button>
      </div>
      <div class="modal-section">
        <label for="prompt-command">Command to Run</label>
        <input type="text" id="prompt-command" readonly>
        <button class="copy-btn" id="copy-command">Copy Command</button>
      </div>
      <div class="modal-section">
        <p style="color: var(--text-secondary); font-size: 0.875rem; margin: 0;">
          Run the command above in your terminal to process this file with Claude.
        </p>
      </div>
      <div class="modal-buttons">
        <button class="btn-secondary" id="close-prompt-modal">Close</button>
      </div>
    </div>
  </div>

  <!-- Preview Changes Modal -->
  <div class="modal-overlay" id="preview-modal">
    <div class="modal preview-modal">
      <h3>Preview Changes</h3>

      <div class="paste-instructions">
        <h4>Paste Claude's Response</h4>
        <p>Copy the updated markdown content from Claude's response and paste it below.</p>
      </div>

      <textarea class="paste-area" id="paste-area" placeholder="Paste the updated markdown content here..."></textarea>

      <button class="btn-primary" id="load-preview" style="margin-bottom: 1.5rem;">Load Preview</button>

      <div id="preview-container" style="display: none;">
        <div class="preview-tabs">
          <button class="preview-tab active" data-tab="diff">Diff</button>
          <button class="preview-tab" data-tab="full">Full Content</button>
        </div>

        <div class="preview-content active" id="preview-diff">
          <div class="diff-viewer" id="diff-content"></div>
        </div>

        <div class="preview-content" id="preview-full">
          <div class="full-preview" id="full-content"></div>
        </div>

        <div class="modal-buttons">
          <button class="btn-secondary" id="close-preview-modal">Cancel</button>
          <button class="btn-primary" id="apply-changes">Apply Changes</button>
        </div>
      </div>
    </div>
  </div>

  <!-- Claude Response Modal -->
  <div class="modal-overlay" id="claude-response-modal">
    <div class="modal">
      <h3>Claude's Response</h3>
      <div class="modal-section">
        <div id="claude-response-text" style="
          background: var(--bg-primary);
          border: 1px solid var(--bg-border);
          border-radius: 8px;
          padding: 1rem;
          max-height: 400px;
          overflow-y: auto;
          font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
          font-size: 0.875rem;
          line-height: 1.6;
          white-space: pre-wrap;
          color: var(--text-primary);
        "></div>
      </div>
      <div class="modal-section">
        <label for="claude-followup-input">Continue the conversation:</label>
        <textarea
          id="claude-followup-input"
          placeholder="Type your response to Claude..."
          style="
            width: 100%;
            min-height: 100px;
            padding: 0.75rem;
            background: var(--bg-secondary);
            border: 1px solid var(--bg-border);
            border-radius: 8px;
            color: var(--text-primary);
            font-family: inherit;
            font-size: 0.875rem;
            resize: vertical;
          "
        ></textarea>
      </div>
      <div class="modal-buttons">
        <button class="btn-secondary" id="close-claude-response-modal">Close</button>
        <button class="btn-primary" id="send-followup">Send</button>
      </div>
    </div>
  </div>

  <!-- Keyboard Shortcuts Modal -->
  <div class="modal-overlay" id="shortcuts-modal">
    <div class="modal" style="max-width: 420px;">
      <h3>Keyboard Shortcuts</h3>
      <div class="shortcuts-grid">
        <div class="shortcuts-section-label">Navigation</div>
        <span class="shortcut-key">J</span><span class="shortcut-desc">Next file</span>
        <span class="shortcut-key">K</span><span class="shortcut-desc">Previous file</span>
        <span class="shortcut-key">/</span><span class="shortcut-desc">Filter files</span>

        <div class="shortcuts-section-label">Comments</div>
        <span class="shortcut-key">C</span><span class="shortcut-desc">Toggle comment panel (with selected text: quote it)</span>
        <span class="shortcut-key">⌘↵</span><span class="shortcut-desc">Add comment (when typing)</span>

        <div class="shortcuts-section-label">General</div>
        <span class="shortcut-key">?</span><span class="shortcut-desc">Show this help</span>
        <span class="shortcut-key">Esc</span><span class="shortcut-desc">Close panel / modal</span>
      </div>
      <div class="modal-buttons">
        <button class="btn-secondary" id="close-shortcuts-modal">Close</button>
      </div>
    </div>
  </div>

  <!-- Theme Switcher Modal -->
  <div class="modal-overlay" id="theme-switcher-modal">
    <div class="modal" style="max-width: 500px;">
      <h3>Choose Theme</h3>
      <div class="modal-section">
        <div id="theme-grid" style="display: grid; grid-template-columns: 1fr 1fr; gap: 1rem;">
          <!-- Themes will be populated here -->
        </div>
      </div>
      <div class="modal-buttons">
        <button class="btn-secondary" id="close-theme-modal">Cancel</button>
      </div>
    </div>
  </div>

  <!-- Notification -->
  <div class="notification" id="notification">
    <div class="notification-content">
      <div class="notification-icon" id="notification-icon"></div>
      <div class="notification-text">
        <div class="notification-title" id="notification-title"></div>
        <div class="notification-message" id="notification-message"></div>
      </div>
    </div>
  </div>

  <script>
    // Configure marked.js
    marked.setOptions({
      breaks: true,
      gfm: true,
      headerIds: true,
      mangle: false
    });

    // Check if theme preference matches current theme
    (function() {
      const urlParams = new URLSearchParams(window.location.search);
      const currentTheme = urlParams.get('theme') || 'cyberpunk-pastel';
      const preferredTheme = localStorage.getItem('consoleTheme') || 'cyberpunk-pastel';

      if (currentTheme !== preferredTheme) {
        window.location.href = \`?theme=\${preferredTheme}\`;
      }
    })();

    // Widget Event System
    // =====================================================
    // SystemTab: 3-Panel Documentation Hub
    // =====================================================
    const SystemTab = {
      initialized: false,
      currentDoc: null,
      currentFeature: null,
      currentView: 'spec', // 'spec' or 'test'
      scrollHandler: null,
      comments: [],
      submittedCommentIds: new Set(),

      // --- Initialization ---
      init() {
        if (this.initialized) return;
        this.initialized = true;

        this.bindAccordion();
        this.bindNavigation();
        this.bindProductAreaFolders();
        this.bindFeaturesFolder();
        this.bindViewToggle();
        this.bindCommentFAB();
        this.bindCommentActions();

        // Restore persisted state
        this.restoreState();

        console.log('SystemTab initialized');
      },

      restoreState() {
        // Restore accordion
        const savedAccordion = localStorage.getItem('system:accordion') || 'docs';
        this.toggleAccordion(savedAccordion);

        // Restore last doc
        const savedDoc = localStorage.getItem('system:lastDoc');
        const savedView = localStorage.getItem('system:lastView') || 'spec';
        if (savedDoc) {
          const featureAttr = this.getFeatureForDoc(savedDoc);
          this.currentView = savedView;
          this.selectDoc(savedDoc, featureAttr);
        }
      },

      getFeatureForDoc(docPath) {
        const btn = document.querySelector('.system-nav-item[data-doc="' + docPath + '"]');
        return btn ? btn.dataset.feature || null : null;
      },

      // --- Accordion ---
      bindAccordion() {
        const headers = document.querySelectorAll('.system-accordion-header');
        headers.forEach(header => {
          header.addEventListener('click', () => {
            const sectionId = header.id.replace('system-accordion-', '');
            this.toggleAccordion(sectionId);
          });
        });
      },

      toggleAccordion(section) {
        const sections = ['health', 'docs'];
        sections.forEach(s => {
          const header = document.getElementById('system-accordion-' + s);
          const body = document.getElementById('system-body-' + s);
          if (!header || !body) return;

          if (s === section) {
            header.setAttribute('aria-expanded', 'true');
            body.removeAttribute('hidden');
          } else {
            header.setAttribute('aria-expanded', 'false');
            body.setAttribute('hidden', '');
          }
        });
        localStorage.setItem('system:accordion', section);
      },

      // --- Navigation ---
      bindNavigation() {
        const navItems = document.querySelectorAll('#tab-system-content .system-nav-item');
        navItems.forEach(item => {
          item.addEventListener('click', () => {
            const docPath = item.dataset.doc;
            const featurePath = item.dataset.feature || null;
            if (docPath) {
              this.selectDoc(docPath, featurePath);
            }
          });
        });
      },

      // --- Product Area Folders ---
      bindProductAreaFolders() {
        const areaIds = [
          'system-areas-toggle',
          'system-nav-discovery-toggle',
          'system-feedback-toggle',
          'system-ai-toggle',
          'system-custom-toggle',
          'system-infra-toggle'
        ];

        areaIds.forEach(id => {
          const toggle = document.getElementById(id);
          if (!toggle) return;

          const listId = id.replace('-toggle', '-list');
          const list = document.getElementById(listId);
          if (!list) return;

          toggle.addEventListener('click', () => {
            const isExpanded = toggle.getAttribute('aria-expanded') === 'true';
            toggle.setAttribute('aria-expanded', !isExpanded);
            list.hidden = isExpanded;
          });
        });
      },

      // --- Features Folder (deprecated, kept for backward compatibility) ---
      bindFeaturesFolder() {
        const toggle = document.getElementById('system-features-toggle');
        const list = document.getElementById('system-features-list');
        if (!toggle || !list) return;

        toggle.addEventListener('click', () => {
          const expanded = toggle.getAttribute('aria-expanded') === 'true';
          toggle.setAttribute('aria-expanded', String(!expanded));
          if (expanded) {
            list.setAttribute('hidden', '');
          } else {
            list.removeAttribute('hidden');
          }
        });
      },

      // --- View Toggle (Spec/Test) ---
      bindViewToggle() {
        const specBtn = document.getElementById('system-btn-spec');
        const testBtn = document.getElementById('system-btn-test');
        if (!specBtn || !testBtn) return;

        specBtn.addEventListener('click', () => {
          this.currentView = 'spec';
          this.updateToggleState();
          this.renderCurrentView();
          localStorage.setItem('system:lastView', 'spec');
        });

        testBtn.addEventListener('click', () => {
          this.currentView = 'test';
          this.updateToggleState();
          this.renderCurrentView();
          localStorage.setItem('system:lastView', 'test');
        });
      },

      updateToggleState() {
        const specBtn = document.getElementById('system-btn-spec');
        const testBtn = document.getElementById('system-btn-test');
        specBtn.setAttribute('aria-selected', String(this.currentView === 'spec'));
        testBtn.setAttribute('aria-selected', String(this.currentView === 'test'));
      },

      // --- Doc Selection & Rendering ---
      selectDoc(docPath, featurePath) {
        this.currentDoc = docPath;
        this.currentFeature = featurePath || null;

        // Update active nav state
        document.querySelectorAll('#tab-system-content .system-nav-item').forEach(item => {
          item.setAttribute('aria-current', String(item.dataset.doc === docPath));
        });

        // Show/hide view toggle for features
        const toggle = document.getElementById('system-view-toggle');
        if (featurePath) {
          toggle.classList.add('visible');
        } else {
          toggle.classList.remove('visible');
          this.currentView = 'spec';
        }

        this.updateToggleState();

        // Update title
        const titleEl = document.getElementById('system-doc-title');
        titleEl.textContent = docPath.replace('.self/product/', '');

        // Show comment FAB
        document.getElementById('system-comment-fab').classList.add('visible');

        // Persist
        localStorage.setItem('system:lastDoc', docPath);
        localStorage.setItem('system:lastView', this.currentView);

        // Render content
        this.renderCurrentView();

        // Load comments
        this.loadComments();
      },

      async renderCurrentView() {
        if (!this.currentDoc) return;

        const docBody = document.getElementById('system-doc-body');
        const emptyState = document.getElementById('system-empty-state');
        if (emptyState) emptyState.remove();

        if (this.currentView === 'test' && this.currentFeature) {
          // Load and render Gherkin
          // Look up feature path from button's data-doc attribute
          const featureButton = document.querySelector('[data-feature="' + this.currentFeature + '"]');
          if (!featureButton) {
            docBody.innerHTML = '<div class="system-empty-state"><div class="system-empty-icon">⚠️</div><h2>Error</h2><p>Feature not found.</p></div>';
            return;
          }
          const specPath = featureButton.dataset.doc;
          const featurePath = specPath.replace('.md', '.feature');
          try {
            const res = await fetch('/api/file?path=' + encodeURIComponent(featurePath));
            if (!res.ok) {
              docBody.innerHTML = '<div class="system-empty-state"><div class="system-empty-icon">📄</div><h2>No test scenarios</h2><p>No .feature file found for this spec.</p></div>';
              this.clearOutline();
              return;
            }
            const text = await res.text();
            const parsed = this.parseGherkin(text);
            docBody.innerHTML = this.renderGherkinCards(parsed);
            this.bindGherkinCards();
            this.clearOutline();

            // Update title
            document.getElementById('system-doc-title').textContent =
              featurePath.replace('.self/product/', '');
          } catch (err) {
            console.error('Failed to load Gherkin:', err);
            docBody.innerHTML = '<div class="system-empty-state"><div class="system-empty-icon">⚠️</div><h2>Error</h2><p>Failed to load test scenarios.</p></div>';
            this.clearOutline();
          }
        } else {
          // Load and render Markdown spec
          try {
            const res = await fetch('/api/file?path=' + encodeURIComponent(this.currentDoc));
            if (!res.ok) {
              docBody.innerHTML = '<div class="system-empty-state"><div class="system-empty-icon">📄</div><h2>Not found</h2><p>Could not load this document.</p></div>';
              this.clearOutline();
              return;
            }
            const markdown = await res.text();
            const html = marked.parse(markdown);
            docBody.innerHTML = '<div class="prose">' + html + '</div>';
            this.buildOutline();

            // Update title
            document.getElementById('system-doc-title').textContent =
              this.currentDoc.replace('.self/product/', '');
          } catch (err) {
            console.error('Failed to load doc:', err);
            docBody.innerHTML = '<div class="system-empty-state"><div class="system-empty-icon">⚠️</div><h2>Error</h2><p>Failed to load document.</p></div>';
            this.clearOutline();
          }
        }
      },

      // --- Gherkin Parser ---
      parseGherkin(text) {
        const lines = text.split('\\n');
        const result = {
          featureTitle: '',
          featureDesc: '',
          blocks: [] // { type: 'background'|'scenario'|'scenario-outline', title, steps: [], comments: [], examples: [] }
        };

        let currentBlock = null;
        let inExamples = false;
        let examplesRows = [];
        let descLines = [];
        let inFeatureDesc = false;

        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          const trimmed = line.trim();

          // Feature line
          if (trimmed.startsWith('Feature:')) {
            result.featureTitle = trimmed.replace('Feature:', '').trim();
            inFeatureDesc = true;
            continue;
          }

          // Comment
          if (trimmed.startsWith('#')) {
            inFeatureDesc = false;
            // Comments between blocks are ignored; comments inside blocks stored
            if (currentBlock) {
              currentBlock.comments.push(trimmed);
            }
            continue;
          }

          // Background
          if (trimmed.startsWith('Background:')) {
            inFeatureDesc = false;
            if (currentBlock) {
              if (inExamples && examplesRows.length > 0) {
                currentBlock.examples = examplesRows;
                examplesRows = [];
                inExamples = false;
              }
              result.blocks.push(currentBlock);
            }
            if (descLines.length > 0) {
              result.featureDesc = descLines.join(' ').trim();
              descLines = [];
            }
            currentBlock = { type: 'background', title: 'Background', steps: [], comments: [], examples: [] };
            continue;
          }

          // Scenario Outline
          if (trimmed.startsWith('Scenario Outline:')) {
            inFeatureDesc = false;
            if (currentBlock) {
              if (inExamples && examplesRows.length > 0) {
                currentBlock.examples = examplesRows;
                examplesRows = [];
                inExamples = false;
              }
              result.blocks.push(currentBlock);
            }
            if (descLines.length > 0) {
              result.featureDesc = descLines.join(' ').trim();
              descLines = [];
            }
            currentBlock = { type: 'scenario-outline', title: trimmed.replace('Scenario Outline:', '').trim(), steps: [], comments: [], examples: [] };
            continue;
          }

          // Scenario
          if (trimmed.startsWith('Scenario:')) {
            inFeatureDesc = false;
            if (currentBlock) {
              if (inExamples && examplesRows.length > 0) {
                currentBlock.examples = examplesRows;
                examplesRows = [];
                inExamples = false;
              }
              result.blocks.push(currentBlock);
            }
            if (descLines.length > 0) {
              result.featureDesc = descLines.join(' ').trim();
              descLines = [];
            }
            currentBlock = { type: 'scenario', title: trimmed.replace('Scenario:', '').trim(), steps: [], comments: [], examples: [] };
            continue;
          }

          // Examples
          if (trimmed.startsWith('Examples:')) {
            inExamples = true;
            examplesRows = [];
            continue;
          }

          // Table row (pipe-delimited)
          if (trimmed.startsWith('|') && inExamples) {
            const cells = trimmed.split('|').slice(1, -1).map(c => c.trim());
            examplesRows.push(cells);
            continue;
          }

          // Step keywords
          const stepMatch = trimmed.match(/^(Given|When|Then|And|But)\\s+(.*)/);
          if (stepMatch && currentBlock) {
            inFeatureDesc = false;
            currentBlock.steps.push({ keyword: stepMatch[1], text: stepMatch[2] });
            continue;
          }

          // Feature description lines (non-empty, non-keyword, after Feature: and before first block)
          if (inFeatureDesc && trimmed) {
            descLines.push(trimmed);
          }
        }

        // Push last block
        if (currentBlock) {
          if (inExamples && examplesRows.length > 0) {
            currentBlock.examples = examplesRows;
          }
          result.blocks.push(currentBlock);
        }

        if (descLines.length > 0) {
          result.featureDesc = descLines.join(' ').trim();
        }

        return result;
      },

      renderGherkinCards(parsed) {
        let html = '<div class="gherkin-container">';
        html += '<div class="gherkin-feature-header">';
        html += '<div class="gherkin-feature-title">Feature: ' + this.escapeHtml(parsed.featureTitle) + '</div>';
        if (parsed.featureDesc) {
          html += '<div class="gherkin-feature-desc">' + this.escapeHtml(parsed.featureDesc) + '</div>';
        }
        html += '</div>';

        parsed.blocks.forEach((block, idx) => {
          const typeClass = block.type === 'background' ? 'background' :
                           block.type === 'scenario-outline' ? 'scenario scenario-outline' : 'scenario';
          const collapsed = idx > 2 ? ' aria-expanded="false"' : ' aria-expanded="true"';

          html += '<div class="gherkin-card ' + typeClass + '"' + collapsed + '>';
          html += '<div class="gherkin-card-header" role="button" tabindex="0" aria-label="Toggle ' + this.escapeHtml(block.title) + '">';
          html += '<span class="gherkin-card-title">';
          if (block.type !== 'background') {
            html += (block.type === 'scenario-outline' ? 'Scenario Outline: ' : 'Scenario: ');
          }
          html += this.escapeHtml(block.title) + '</span>';
          html += '<span class="gherkin-card-chevron" aria-hidden="true">&#9660;</span>';
          html += '</div>';

          html += '<div class="gherkin-card-body">';
          html += this.renderSteps(block.steps);
          if (block.examples && block.examples.length > 0) {
            html += '<div style="margin-top: 0.5rem; font-size: 0.85rem; color: var(--h4-color); font-weight: 600;">Examples:</div>';
            html += this.renderExamplesTable(block.examples);
          }
          html += '</div></div>';
        });

        html += '</div>';
        return html;
      },

      renderSteps(steps) {
        return steps.map(step => {
          const kwClass = step.keyword.toLowerCase();
          return '<div class="gherkin-step">' +
            '<span class="gherkin-keyword ' + kwClass + '">' + step.keyword + '</span>' +
            '<span class="gherkin-step-text">' + this.escapeHtml(step.text) + '</span>' +
            '</div>';
        }).join('');
      },

      renderExamplesTable(rows) {
        if (rows.length === 0) return '';
        let html = '<table class="gherkin-examples-table">';
        // First row is header
        html += '<thead><tr>';
        rows[0].forEach(cell => {
          html += '<th>' + this.escapeHtml(cell) + '</th>';
        });
        html += '</tr></thead><tbody>';
        for (let i = 1; i < rows.length; i++) {
          html += '<tr>';
          rows[i].forEach(cell => {
            html += '<td>' + this.escapeHtml(cell) + '</td>';
          });
          html += '</tr>';
        }
        html += '</tbody></table>';
        return html;
      },

      bindGherkinCards() {
        document.querySelectorAll('#system-doc-body .gherkin-card-header').forEach(header => {
          const handler = (e) => {
            if (e.type === 'keydown' && e.key !== 'Enter' && e.key !== ' ') return;
            if (e.key === ' ') e.preventDefault();
            const card = header.closest('.gherkin-card');
            const expanded = card.getAttribute('aria-expanded') === 'true';
            card.setAttribute('aria-expanded', String(!expanded));
          };
          header.addEventListener('click', handler);
          header.addEventListener('keydown', handler);
        });
      },

      // --- Outline ---
      buildOutline() {
        const prose = document.querySelector('#system-doc-body .prose');
        const outlineContent = document.getElementById('system-outline-content');
        if (!prose || !outlineContent) return;

        const headings = prose.querySelectorAll('h1, h2, h3, h4');

        if (headings.length === 0) {
          outlineContent.innerHTML = '<div class="system-outline-empty">No headings</div>';
          return;
        }

        // Generate IDs for headings
        headings.forEach((heading, index) => {
          if (!heading.id) {
            const text = heading.textContent.trim();
            const id = 'sys-heading-' + text.toLowerCase()
              .replace(/[^\\w\\s-]/g, '')
              .replace(/\\s+/g, '-')
              .substring(0, 50) + '-' + index;
            heading.id = id;
          }
        });

        const list = document.createElement('ul');
        list.className = 'outline-list';

        headings.forEach(heading => {
          const level = parseInt(heading.tagName.substring(1));
          const item = document.createElement('li');
          item.className = 'outline-item';

          const link = document.createElement('a');
          link.href = '#' + heading.id;
          link.className = 'outline-link level-' + level;
          link.textContent = heading.textContent.trim();
          link.dataset.target = heading.id;

          link.addEventListener('click', (e) => {
            e.preventDefault();
            const target = document.getElementById(heading.id);
            if (target) {
              const docBody = document.getElementById('system-doc-body');
              const targetTop = target.offsetTop - 100;
              docBody.scrollTo({ top: targetTop, behavior: 'smooth' });
            }
          });

          item.appendChild(link);
          list.appendChild(item);
        });

        outlineContent.innerHTML = '';
        outlineContent.appendChild(list);

        this.setupScrollSpy();
      },

      setupScrollSpy() {
        // Clean up old handler
        if (this.scrollHandler) {
          const docBody = document.getElementById('system-doc-body');
          if (docBody) docBody.removeEventListener('scroll', this.scrollHandler);
        }

        const docBody = document.getElementById('system-doc-body');
        if (!docBody) return;

        this.scrollHandler = () => {
          const headings = document.querySelectorAll('#system-doc-body .prose h1, #system-doc-body .prose h2, #system-doc-body .prose h3, #system-doc-body .prose h4');
          const outlineLinks = document.querySelectorAll('#system-outline-content .outline-link');
          const scrollPos = docBody.scrollTop + 150;

          let activeHeading = null;
          headings.forEach(heading => {
            if (heading.offsetTop <= scrollPos) {
              activeHeading = heading;
            }
          });

          outlineLinks.forEach(link => {
            link.classList.remove('active');
            if (activeHeading && link.dataset.target === activeHeading.id) {
              link.classList.add('active');
            }
          });
        };

        docBody.addEventListener('scroll', this.scrollHandler);
      },

      clearOutline() {
        const outlineContent = document.getElementById('system-outline-content');
        if (outlineContent) {
          outlineContent.innerHTML = '<div class="system-outline-empty">No outline available</div>';
        }
        if (this.scrollHandler) {
          const docBody = document.getElementById('system-doc-body');
          if (docBody) docBody.removeEventListener('scroll', this.scrollHandler);
          this.scrollHandler = null;
        }
      },

      // --- Comments ---
      bindCommentFAB() {
        const fab = document.getElementById('system-comment-fab');
        const panel = document.getElementById('system-comment-panel');
        const closeBtn = document.getElementById('system-comment-close');

        if (fab) {
          fab.addEventListener('click', () => {
            panel.classList.toggle('open');
          });
        }

        if (closeBtn) {
          closeBtn.addEventListener('click', () => {
            panel.classList.remove('open');
          });
        }
      },

      bindCommentActions() {
        // Add comment
        const addBtn = document.getElementById('system-add-comment');
        if (addBtn) {
          addBtn.addEventListener('click', () => this.addComment());
        }

        // Send to Claude (bulk)
        const claudeBtn = document.getElementById('system-send-to-claude');
        if (claudeBtn) {
          claudeBtn.addEventListener('click', () => this.submitToClaudeSystem());
        }

        // Ctrl/Cmd+Enter in textarea
        const input = document.getElementById('system-comment-input');
        if (input) {
          input.addEventListener('keydown', (e) => {
            if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
              e.preventDefault();
              this.addComment();
            }
          });
        }
      },

      async loadComments() {
        if (!this.currentDoc) return;

        try {
          const res = await fetch('/api/comments?path=' + encodeURIComponent(this.currentDoc));
          this.comments = await res.json();
          this.renderComments();
          this.updateBadge();
        } catch (err) {
          console.error('SystemTab: Failed to load comments:', err);
        }
      },

      renderComments() {
        const listEl = document.getElementById('system-comment-list');
        const panelTitle = document.getElementById('system-comment-panel-title');

        if (panelTitle && this.currentDoc) {
          const fileName = this.currentDoc.split('/').pop();
          panelTitle.textContent = 'Comments on ' + fileName;
        }

        if (this.comments.length === 0) {
          listEl.innerHTML = '<div class="system-empty-state" style="height: auto; padding: 2rem 1rem;"><div style="font-size: 1.5rem; margin-bottom: 0.5rem; opacity: 0.5;">💬</div><p style="font-size: 0.85rem;">No comments yet<br>Add your first comment below</p></div>';
          return;
        }

        listEl.innerHTML = this.comments.map(comment => {
          const date = new Date(comment.timestamp);
          const timeStr = date.toLocaleString('en-US', {
            month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit'
          });
          const isSubmitted = this.submittedCommentIds.has(comment.id);
          const submittedClass = isSubmitted ? ' submitted' : '';
          const submittedLabel = isSubmitted ? ' <span style="opacity: 0.5; font-size: 0.7rem;">sent to Claude</span>' : '';

          return '<div class="system-comment-item' + submittedClass + '" data-id="' + comment.id + '">' +
            '<div class="system-comment-meta"><span>' + timeStr + '</span>' + submittedLabel + '</div>' +
            '<div class="system-comment-text">' + this.escapeHtml(comment.text) + '</div>' +
            '<div class="system-comment-actions">' +
            (isSubmitted ? '' : '<button class="system-comment-action-btn submit-btn" data-action="submit" data-id="' + comment.id + '" title="Submit to Claude">▶ Claude</button>') +
            '<button class="system-comment-action-btn" data-action="delete" data-id="' + comment.id + '" title="Delete">✕ Delete</button>' +
            '</div></div>';
        }).join('');

        // Bind action handlers
        listEl.querySelectorAll('.system-comment-action-btn').forEach(btn => {
          btn.addEventListener('click', () => {
            const action = btn.dataset.action;
            const id = btn.dataset.id;
            if (action === 'delete') this.deleteComment(id);
            if (action === 'submit') this.submitSingleComment(id);
          });
        });
      },

      updateBadge() {
        const badge = document.getElementById('system-comment-badge');
        if (badge) {
          badge.textContent = this.comments.length;
          badge.classList.toggle('show', this.comments.length > 0);
        }
      },

      async addComment() {
        const input = document.getElementById('system-comment-input');
        const text = input.value.trim();

        if (!text) return;
        if (!this.currentDoc) return;
        if (text.length > 5000) {
          if (typeof showNotification === 'function') {
            showNotification('Comment too long', 'Comments must be under 5000 characters', 'error');
          }
          return;
        }

        try {
          const res = await fetch('/api/comments', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: this.currentDoc, text })
          });

          if (!res.ok) throw new Error('Server error');

          const newComment = await res.json();
          this.comments.push(newComment);
          input.value = '';
          this.renderComments();
          this.updateBadge();

          if (typeof showNotification === 'function') {
            showNotification('Comment added', 'Your comment has been saved', 'success');
          }
        } catch (err) {
          console.error('SystemTab: Failed to add comment:', err);
          if (typeof showNotification === 'function') {
            showNotification('Failed to add comment', 'Please try again', 'error');
          }
        }
      },

      async deleteComment(id) {
        if (!this.currentDoc) return;

        try {
          await fetch('/api/comments?path=' + encodeURIComponent(this.currentDoc) + '&id=' + id, {
            method: 'DELETE'
          });

          this.comments = this.comments.filter(c => c.id !== id);
          this.renderComments();
          this.updateBadge();
        } catch (err) {
          console.error('SystemTab: Failed to delete comment:', err);
        }
      },

      async submitSingleComment(id) {
        if (!this.currentDoc) return;
        if (this.submittedCommentIds.has(id)) return;

        try {
          const res = await fetch('/api/submit-to-claude', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: this.currentDoc, commentId: id })
          });

          if (!res.ok) {
            const errorText = await res.text();
            throw new Error(errorText || 'Failed to submit');
          }

          this.submittedCommentIds.add(id);
          this.renderComments();

          if (typeof showNotification === 'function') {
            showNotification('Submitted to Claude', 'Claude is processing your comment', 'success');
          }
        } catch (err) {
          console.error('SystemTab: Failed to submit to Claude:', err);
          if (typeof showNotification === 'function') {
            showNotification('Failed to submit', err.message || 'Please try again', 'error');
          }
        }
      },

      async submitToClaudeSystem() {
        if (!this.currentDoc || this.comments.length === 0) return;

        const unsubmitted = this.comments.filter(c => !this.submittedCommentIds.has(c.id));
        if (unsubmitted.length === 0) {
          if (typeof showNotification === 'function') {
            showNotification('Nothing to send', 'All comments already submitted', 'info');
          }
          return;
        }

        // Submit each unsubmitted comment
        for (const comment of unsubmitted) {
          try {
            const res = await fetch('/api/submit-to-claude', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ path: this.currentDoc, commentId: comment.id })
            });

            if (res.ok) {
              this.submittedCommentIds.add(comment.id);
            }
          } catch (err) {
            console.error('SystemTab: Failed to submit comment ' + comment.id, err);
          }
        }

        this.renderComments();

        if (typeof showNotification === 'function') {
          showNotification('Submitted to Claude', unsubmitted.length + ' comment(s) sent', 'success');
        }
      },

      // --- Utility ---
      escapeHtml(str) {
        const div = document.createElement('div');
        div.textContent = str;
        return div.innerHTML;
      }
    };

    const WidgetEvents = {
      listeners: {},

      on(eventName, widgetId, callback) {
        if (!this.listeners[eventName]) {
          this.listeners[eventName] = [];
        }
        this.listeners[eventName].push({ widgetId, callback });
      },

      emit(eventName, data) {
        if (!this.listeners[eventName]) return;
        this.listeners[eventName].forEach(({ callback }) => {
          try {
            callback(data);
          } catch (error) {
            console.error(\`Widget event error (\${eventName}):\`, error);
          }
        });
      },

      off(eventName, widgetId) {
        if (!this.listeners[eventName]) return;
        this.listeners[eventName] = this.listeners[eventName].filter(
          l => l.widgetId !== widgetId
        );
      }
    };

    // Widget Loading System
    const WidgetLoader = {
      loadedWidgets: new Map(), // widgetId -> { widget, element, context }

      async loadWidget(widgetId, tabId) {
        try {
          // Import the widget module
          const widgetName = widgetId.split('/')[1];
          const widgetPath = \`/tabs/\${tabId}/widgets/\${widgetName}.js\`;
          const module = await import(widgetPath);
          const widget = module.default;

          // Create context (client-side simplified version)
          const context = this.createWidgetContext(widgetId);

          // Call onLoad lifecycle hook
          if (widget.onLoad) {
            await widget.onLoad(context);
          }

          // Render widget
          const html = await widget.render(context);

          // Store widget instance
          this.loadedWidgets.set(widgetId, { widget, context });

          return { success: true, html, widget, context };
        } catch (error) {
          console.error(\`Failed to load widget \${widgetId}:\`, error);
          return {
            success: false,
            html: \`
              <div class="widget-error">
                <h3>Widget Error: \${widgetId}</h3>
                <p>\${error.message}</p>
              </div>
            \`
          };
        }
      },

      createWidgetContext(widgetId) {
        const platformAPI = this.createPlatformAPI(widgetId);

        return {
          cwd: window.location.pathname,
          theme: {},
          widgetId,
          platform: platformAPI,

          // Event system for widget communication
          on: (eventName, callback) => {
            WidgetEvents.on(eventName, widgetId, callback);
          },

          emit: (eventName, data) => {
            WidgetEvents.emit(eventName, data);
          },

          // Request re-render
          refresh: async () => {
            await this.refreshWidget(widgetId);
          }
        };
      },

      createPlatformAPI(widgetId) {
        return {
          async listFiles(pattern) {
            const response = await fetch('/api/files');
            const data = await response.json();
            return data || [];
          },

          async readFile(path) {
            const response = await fetch(\`/api/file?path=\${encodeURIComponent(path)}\`);
            if (!response.ok) throw new Error(\`Failed to read file: \${path}\`);
            return await response.text();
          },

          log(message) {
            console.log(\`[Widget \${widgetId}]\`, message);
          },

          error(message) {
            console.error(\`[Widget \${widgetId}]\`, message);
          }
        };
      },

      async refreshWidget(widgetId) {
        const widgetData = this.loadedWidgets.get(widgetId);
        if (!widgetData) return;

        const { widget, context } = widgetData;
        const element = document.querySelector(\`[data-widget-id="\${widgetId}"]\`);
        if (!element) return;

        try {
          const html = await widget.render(context);
          element.innerHTML = html;
        } catch (error) {
          console.error(\`Failed to refresh widget \${widgetId}:\`, error);
        }
      },

      async loadWidgets() {
        try {
          // Fetch widget discovery data
          const response = await fetch('/api/widgets');
          const data = await response.json();

          console.log('Discovered widgets:', data);

          const container = document.getElementById('widget-container');
          if (!container) return;

          container.innerHTML = ''; // Clear loading message

          // Load and render each visible widget
          for (const tab of data.tabs) {
            if (!tab.visible) continue;

            for (const widget of tab.widgets) {
              if (!widget.visible) continue;

              // Load and render widget
              const result = await this.loadWidget(widget.id, tab.id);

              const widgetEl = document.createElement('div');
              widgetEl.className = 'widget';
              widgetEl.setAttribute('data-widget-id', widget.id);
              widgetEl.innerHTML = result.html;
              container.appendChild(widgetEl);

              // Store element reference
              if (result.success && result.widget) {
                const widgetData = this.loadedWidgets.get(widget.id);
                if (widgetData) {
                  widgetData.element = widgetEl;
                }
              }
            }
          }
        } catch (error) {
          console.error('Failed to load widgets:', error);
          const container = document.getElementById('widget-container');
          if (container) {
            container.innerHTML = \`
              <div class="widget-error">
                Failed to load widgets: \${error.message}
              </div>
            \`;
          }
        }
      },

      async unloadWidget(widgetId) {
        const widgetData = this.loadedWidgets.get(widgetId);
        if (!widgetData) return;

        const { widget, context } = widgetData;

        // Call onUnload lifecycle hook
        if (widget.onUnload) {
          try {
            await widget.onUnload(context);
          } catch (error) {
            console.error(\`Error in onUnload for \${widgetId}:\`, error);
          }
        }

        // Clean up event listeners
        Object.keys(WidgetEvents.listeners).forEach(eventName => {
          WidgetEvents.off(eventName, widgetId);
        });

        // Remove from loaded widgets
        this.loadedWidgets.delete(widgetId);
      }
    };

    // Load widgets when page is ready
    document.addEventListener('DOMContentLoaded', () => {
      WidgetLoader.loadWidgets();

      // Event delegation for widget interactions
      document.addEventListener('click', (e) => {
        // Recent files widget clicks
        const recentFileItem = e.target.closest('.recent-file-item');
        if (recentFileItem) {
          const filePath = recentFileItem.dataset.path;
          if (filePath) {
            loadFile(filePath);
          }
        }
      });

      // Initialize TabManager
      TabManager.init();

      // Populate theme dropdown
      populateThemeDropdown();
    });

    // Tab Management System
    const TabManager = {
      currentTab: null,

      init() {
        // Load last active tab from localStorage
        const savedTab = localStorage.getItem('console:activeTab') || 'notes';
        this.switchTab(savedTab);

        // Add click handlers to tab buttons
        document.querySelectorAll('.tab-button').forEach(button => {
          button.addEventListener('click', (e) => {
            const tabId = e.currentTarget.dataset.tab;
            this.switchTab(tabId);
          });
        });
      },

      switchTab(tabId) {
        // Deactivate current tab
        if (this.currentTab) {
          const currentButton = document.querySelector(\`.tab-button[data-tab="\${this.currentTab}"]\`);
          const currentContent = document.getElementById(\`tab-\${this.currentTab}-content\`);

          if (currentButton) currentButton.classList.remove('active');
          if (currentContent) currentContent.classList.remove('active');
        }

        // Activate new tab
        const newButton = document.querySelector(\`.tab-button[data-tab="\${tabId}"]\`);
        const newContent = document.getElementById(\`tab-\${tabId}-content\`);

        if (newButton) newButton.classList.add('active');
        if (newContent) newContent.classList.add('active');

        // Save to localStorage
        this.currentTab = tabId;
        localStorage.setItem('console:activeTab', tabId);

        // Lazy-init SystemTab on first switch
        if (tabId === 'system' && typeof SystemTab !== 'undefined' && !SystemTab.initialized) {
          SystemTab.init();
        }

        console.log(\`Switched to tab: \${tabId}\`);
      }
    };

    let currentFile = null;

    // Build tree structure from flat file paths
    function buildTree(files) {
      const tree = {};
      files.forEach(fileObj => {
        const parts = fileObj.path.split('/');
        let current = tree;
        parts.forEach((part, i) => {
          if (i === parts.length - 1) {
            // File
            if (!current._files) current._files = [];
            current._files.push({
              name: part,
              path: fileObj.path,
              title: fileObj.title
            });
          } else {
            // Folder
            if (!current[part]) current[part] = {};
            current = current[part];
          }
        });
      });
      return tree;
    }

    // Render tree recursively
    function renderTree(node, depth = 0) {
      let html = '';

      // Render folders
      Object.keys(node).filter(k => k !== '_files').sort().forEach(folder => {
        const id = 'folder-' + Math.random().toString(36).substr(2, 9);
        const expandedClass = depth === 0 ? 'expanded' : '';
        html += '<div class="tree-item tree-folder ' + expandedClass + '" data-folder-id="' + id + '">' +
          '<div class="tree-label" style="padding-left: calc(0.5rem + ' + depth + ' * 0.75rem)">' +
            '<div class="tree-chevron"></div>' +
            '<div class="tree-icon folder-icon">📁</div>' +
            '<span>' + folder + '</span>' +
          '</div>' +
          '<div class="tree-children">' +
            renderTree(node[folder], depth + 1) +
          '</div>' +
        '</div>';
      });

      // Render files
      if (node._files) {
        node._files.sort((a, b) => a.name.localeCompare(b.name)).forEach(file => {
          html += '<a href="#" class="tree-item tree-file" data-file="' + file.path + '" style="--depth: ' + depth + '">' +
            '<div class="tree-icon file-icon">📄</div>' +
            '<span>' + file.title + '</span>' +
          '</a>';
        });
      }

      return html;
    }

    // Load file list
    async function loadFileList() {
      const res = await fetch('/api/files');
      const allFiles = await res.json();

      // Build and render file tree (.self/ is excluded from file discovery)
      const fileTree = buildTree(allFiles);
      const fileContainer = document.getElementById('file-tree');
      fileContainer.innerHTML = '<div class="tree">' + renderTree(fileTree) + '</div>';

      // Add click handlers for folders (both sections)
      document.getElementById('sidebar').querySelectorAll('.tree-folder > .tree-label').forEach(label => {
        label.addEventListener('click', (e) => {
          e.stopPropagation();
          label.parentElement.classList.toggle('expanded');
        });
      });

      // Add click handlers for files (both sections)
      document.getElementById('sidebar').querySelectorAll('.tree-file').forEach(a => {
        a.addEventListener('click', (e) => {
          e.preventDefault();
          loadFile(a.dataset.file);
        });
      });

      // Collapse toggle for Command Center header (if present in Notes sidebar)
      const ccHeader = document.querySelector('.command-center-header');
      if (ccHeader) {
        ccHeader.addEventListener('click', () => {
          document.getElementById('command-center-section').classList.toggle('collapsed');
        });
      }

      // Load last viewed file, or first regular file by default
      if (allFiles.length > 0 && !currentFile) {
        const lastViewed = localStorage.getItem('lastViewedFile');
        const fileToLoad = (lastViewed && allFiles.some(f => f.path === lastViewed))
          ? lastViewed
          : (regularFiles.length > 0 ? regularFiles[0].path : allFiles[0].path);
        loadFile(fileToLoad);
      }
    }

    // Load and display errors in dogwatch
    async function loadErrors() {
      try {
        const res = await fetch('/api/errors');
        const errors = await res.json();

        const errorList = document.getElementById('error-list');
        const errorCount = document.getElementById('error-count');

        // Elements removed in tab navigation - skip if not present
        if (!errorList || !errorCount) return;

        errorCount.textContent = errors.length;

        if (errors.length === 0) {
          errorList.innerHTML = '<div class="error-empty">All clear ✓</div>';
          return;
        }

        errorList.innerHTML = errors.map(err => {
          const time = new Date(err.timestamp).toLocaleTimeString('en-US', {
            hour: 'numeric',
            minute: '2-digit'
          });
          const contextStr = err.context ? JSON.stringify(err.context).substring(0, 100) : '';

          return \`
            <div class="error-item">
              <div class="error-time">\${time}</div>
              <div class="error-message">\${escapeHtml(String(err.error))}</div>
              \${contextStr ? \`<div class="error-context">\${escapeHtml(contextStr)}</div>\` : ''}
            </div>
          \`;
        }).join('');
      } catch (err) {
        console.error('Failed to load errors:', err);
      }
    }

    // Load and display file
    async function loadFile(file) {
      currentFile = file;
      submittedCommentIds.clear();

      // Remove any existing diagram controls
      const existingControls = document.getElementById('diagram-controls');
      if (existingControls) {
        existingControls.remove();
      }

      const res = await fetch(\`/api/file?path=\${encodeURIComponent(file)}\`);
      const markdown = await res.text();
      const html = marked.parse(markdown);
      const isMermaidFile = file.endsWith('.mermaid');
      const proseClass = isMermaidFile ? 'prose mermaid-file' : 'prose';
      document.getElementById('markdown-content').innerHTML = '<div class="' + proseClass + '">' + html + '</div>';

      // Render Mermaid diagrams
      if (window.mermaid) {
        try {
          const mermaidBlocks = document.querySelectorAll('pre code.language-mermaid');
          console.log('Found mermaid blocks:', mermaidBlocks.length);

          mermaidBlocks.forEach((block, index) => {
            const code = block.textContent;
            const id = 'mermaid-' + Date.now() + '-' + index;
            const div = document.createElement('div');
            div.className = 'mermaid';
            div.textContent = code;
            div.id = id;
            block.parentElement.replaceWith(div);
          });

          if (mermaidBlocks.length > 0) {
            await window.mermaid.run({
              querySelector: '.mermaid'
            });
            console.log('Mermaid rendering complete');
          }

          // Add pan/zoom controls for .mermaid files
          if (isMermaidFile && window.svgPanZoom) {
            const svg = document.querySelector('.mermaid svg');
            console.log('Found SVG for pan/zoom:', !!svg);
            if (svg) {
            // Add controls UI
            const controlsHTML = \`
              <div class="diagram-controls" id="diagram-controls">
                <button class="diagram-control-btn" id="zoom-in" title="Zoom In">+</button>
                <button class="diagram-control-btn" id="zoom-out" title="Zoom Out">−</button>
                <button class="diagram-control-btn" id="zoom-reset" title="Reset View">Reset</button>
                <button class="diagram-control-btn" id="zoom-fit" title="Fit to Screen">Fit</button>
              </div>
            \`;
            document.getElementById('content').insertAdjacentHTML('beforeend', controlsHTML);

            // Initialize pan-zoom
            const panZoomInstance = svgPanZoom(svg, {
              zoomEnabled: true,
              controlIconsEnabled: false,
              fit: true,
              center: true,
              minZoom: 0.1,
              maxZoom: 10,
              zoomScaleSensitivity: 0.3
            });

            // Wire up control buttons
            document.getElementById('zoom-in').addEventListener('click', () => panZoomInstance.zoomIn());
            document.getElementById('zoom-out').addEventListener('click', () => panZoomInstance.zoomOut());
            document.getElementById('zoom-reset').addEventListener('click', () => panZoomInstance.resetZoom());
            document.getElementById('zoom-fit').addEventListener('click', () => {
              panZoomInstance.fit();
              panZoomInstance.center();
            });
          }
        }
        } catch (err) {
          console.error('Mermaid rendering error:', err);
        }
      }

      // Generate IDs for headings and build outline
      buildOutline();

      // Update active state
      document.querySelectorAll('.tree-file').forEach(a => {
        a.classList.toggle('active', a.dataset.file === file);
      });

      // Save last viewed file
      localStorage.setItem('lastViewedFile', file);

      // Scroll to top
      document.getElementById('content').scrollTop = 0;

      // Emit file:selected event for widgets
      const h1 = document.querySelector('.prose h1');
      const title = h1 ? h1.textContent.trim() : file.split('/').pop().replace(/\.md$/, '');
      WidgetEvents.emit('file:selected', { path: file, title });
    }

    // Build outline from headings
    function buildOutline() {
      const prose = document.querySelector('.prose');
      if (!prose) return;

      const headings = prose.querySelectorAll('h1, h2, h3, h4');
      const outlineContent = document.getElementById('outline-content');

      if (headings.length === 0) {
        outlineContent.innerHTML = '<div class="outline-empty">No headings</div>';
        document.body.classList.remove('has-outline');
        return;
      }

      document.body.classList.add('has-outline');

      // Generate IDs for headings that don't have them
      headings.forEach((heading, index) => {
        if (!heading.id) {
          const text = heading.textContent.trim();
          const id = 'heading-' + text.toLowerCase()
            .replace(/[^\w\s-]/g, '')
            .replace(/\s+/g, '-')
            .substring(0, 50) + '-' + index;
          heading.id = id;
        }
      });

      // Build outline list
      const list = document.createElement('ul');
      list.className = 'outline-list';

      headings.forEach(heading => {
        const level = parseInt(heading.tagName.substring(1));
        const item = document.createElement('li');
        item.className = 'outline-item';

        const link = document.createElement('a');
        link.href = '#' + heading.id;
        link.className = 'outline-link level-' + level;
        link.textContent = heading.textContent.trim();
        link.dataset.target = heading.id;

        link.addEventListener('click', (e) => {
          e.preventDefault();
          const target = document.getElementById(heading.id);
          if (target) {
            const contentEl = document.getElementById('content');
            const targetTop = target.offsetTop - 100; // Offset for padding
            contentEl.scrollTo({ top: targetTop, behavior: 'smooth' });
          }
        });

        item.appendChild(link);
        list.appendChild(item);
      });

      outlineContent.innerHTML = '';
      outlineContent.appendChild(list);

      // Update active heading on scroll
      updateActiveHeading();
    }

    // Update active heading in outline based on scroll position
    function updateActiveHeading() {
      const contentEl = document.getElementById('content');
      const headings = document.querySelectorAll('.prose h1, .prose h2, .prose h3, .prose h4');
      const outlineLinks = document.querySelectorAll('.outline-link');

      contentEl.addEventListener('scroll', () => {
        const scrollPos = contentEl.scrollTop + 150;

        let activeHeading = null;
        headings.forEach(heading => {
          if (heading.offsetTop <= scrollPos) {
            activeHeading = heading;
          }
        });

        outlineLinks.forEach(link => {
          link.classList.remove('active');
          if (activeHeading && link.dataset.target === activeHeading.id) {
            link.classList.add('active');
          }
        });
      });
    }

    // Show reload status
    function showStatus() {
      const status = document.getElementById('status');
      status.classList.add('show');
      setTimeout(() => status.classList.remove('show'), 1500);
    }

    // SSE for hot reload and Claude notifications
    const eventSource = new EventSource('/events');
    eventSource.onmessage = (event) => {
      const data = JSON.parse(event.data);
      if (data.type === 'reload' && data.file === currentFile) {
        loadFile(currentFile);
        showStatus();
      } else if (data.type === 'comments-reload' && data.file === currentFile) {
        loadComments();
      } else if (data.type === 'claude-complete') {
        // Claude finished -- clear submitted state
        submittedCommentIds.clear();

        const changedFiles = data.changedFiles || [data.file];
        const count = changedFiles.length;

        if (count === 1) {
          const filename = changedFiles[0].split('/').pop();
          showNotification(
            'Claude completed successfully',
            'Changes applied to ' + filename,
            'success'
          );
        } else {
          showNotification(
            'Claude completed successfully',
            count + ' files updated across the folder',
            'success'
          );
        }

        // Refresh file list unconditionally (new files may have been created)
        loadFileList();

        // Only reload content/comments if current file was among those changed
        if (changedFiles.includes(currentFile)) {
          loadFile(currentFile);
          loadComments();
        }
      } else if (data.type === 'claude-error') {
        // Claude encountered an error -- clear submitted state so user can retry
        submittedCommentIds.clear();
        renderComments();
        const title = data.errorType === 'mfa_expired'
          ? '🔐 MFA Session Expired'
          : 'Claude encountered an error';

        showNotification(
          title,
          data.error || 'Check the terminal for details',
          'error'
        );

        // For MFA errors, show a more persistent modal
        if (data.errorType === 'mfa_expired') {
          showMfaErrorModal();
        }
      } else if (data.type === 'claude-question' && data.file === currentFile) {
        // Claude asked a question -- clear submitted state so user can resubmit after responding
        submittedCommentIds.clear();
        renderComments();
        showClaudeResponseModal(data.output);
      } else if (data.type === 'error-logged') {
        // New error logged -- refresh the dogwatch
        loadErrors();
      }
    };

    // Load and display available tools/plugins
    async function loadPlugins() {
      try {
        const res = await fetch('/api/plugins');
        const plugins = await res.json();

        const toolsList = document.getElementById('tools-list');
        const toolsCount = document.getElementById('tools-count');

        // Elements removed in tab navigation - skip if not present
        if (!toolsList || !toolsCount) return;

        toolsCount.textContent = plugins.length;

        if (plugins.length === 0) {
          toolsList.innerHTML = '<div class="tools-empty">No plugins installed</div>';
          return;
        }

        toolsList.innerHTML = plugins.map(plugin => {
          const scopeClass = plugin.scope === 'org' ? 'org' : plugin.scope === 'project' ? 'project' : 'user';
          const scopeLabel = plugin.scope === 'org' ? 'Org' : plugin.scope === 'project' ? 'Project' : 'User';

          return \`
            <div class="tool-plugin" data-plugin="\${plugin.name}">
              <div class="tool-plugin-header">
                <div class="tree-chevron"></div>
                <div class="tool-plugin-name">\${plugin.name}</div>
                <span class="tool-plugin-scope \${scopeClass}">\${scopeLabel}</span>
              </div>
              <div class="tool-plugin-desc">\${escapeHtml(plugin.description || 'No description available')}</div>
              <div class="tool-plugin-author">by \${escapeHtml(plugin.author)}</div>
            </div>
          \`;
        }).join('');

        // Add click handlers for expansion
        toolsList.querySelectorAll('.tool-plugin-header').forEach(header => {
          header.addEventListener('click', () => {
            header.parentElement.classList.toggle('expanded');
          });
        });
      } catch (err) {
        console.error('Failed to load plugins:', err);
      }
    }

    // Initial load
    loadFileList();
    loadErrors();
    loadPlugins();

    // ==================== COMMENT PANEL ====================

    let comments = [];
    const submittedCommentIds = new Set();

    // Store edit editors by comment ID
    const editEditors = new Map();

    // Initialize TipTap editor for new comments
    let commentEditor = null;
    if (window.TiptapCore && window.TiptapStarterKit) {
      const { Editor } = window.TiptapCore;
      const StarterKit = window.TiptapStarterKit.StarterKit;

      commentEditor = new Editor({
        element: document.getElementById('comment-input'),
        extensions: [
          StarterKit.configure({
            heading: {
              levels: [1, 2, 3]
            }
          })
        ],
        content: '',
        editorProps: {
          attributes: {
            class: 'ProseMirror'
          }
        }
      });
    }

    // Helper: get markdown from editor
    function getEditorContent() {
      if (commentEditor) {
        // Get HTML and convert to markdown manually
        const html = commentEditor.getHTML();
        return htmlToMarkdown(html);
      }
      return document.getElementById('comment-input').value || '';
    }

    // Helper: set editor content
    function setEditorContent(markdown) {
      if (commentEditor) {
        commentEditor.commands.setContent(markdownToHtml(markdown));
      } else {
        document.getElementById('comment-input').value = markdown;
      }
    }

    // Helper: clear editor
    function clearEditor() {
      if (commentEditor) {
        commentEditor.commands.setContent('');
      } else {
        document.getElementById('comment-input').value = '';
      }
    }

    // Simple HTML to Markdown converter for common elements
    function htmlToMarkdown(html) {
      let md = html;
      // Remove wrapping <p> tags
      md = md.replace(/&lt;p>/g, '').replace(/&lt;\\/p>/g, '\\\\n');
      // Strong
      md = md.replace(/&lt;strong>(.*?)&lt;\\/strong>/g, '**$1**');
      // Em
      md = md.replace(/&lt;em>(.*?)&lt;\\/em>/g, '*$1*');
      // Code
      md = md.replace(/&lt;code>(.*?)&lt;\\/code>/g, '\`$1\`');
      // Lists
      md = md.replace(/&lt;ul>/g, '').replace(/&lt;\\/ul>/g, '\\\\n');
      md = md.replace(/&lt;ol>/g, '').replace(/&lt;\\/ol>/g, '\\\\n');
      md = md.replace(/&lt;li>(.*?)&lt;\\/li>/g, '- $1\\\\n');
      // Headings
      md = md.replace(/&lt;h1>(.*?)&lt;\\/h1>/g, '# $1\\\\n');
      md = md.replace(/&lt;h2>(.*?)&lt;\\/h2>/g, '## $1\\\\n');
      md = md.replace(/&lt;h3>(.*?)&lt;\\/h3>/g, '### $1\\\\n');
      // HR
      md = md.replace(/&lt;hr\\s*\\/?>/g, '---\\\\n');
      // Blockquote
      md = md.replace(/&lt;blockquote>(.*?)&lt;\\/blockquote>/g, '> $1\\\\n');
      // Links
      md = md.replace(/&lt;a href="(.*?)">(.*?)&lt;\\/a>/g, '[$2]($1)');
      return md.trim();
    }

    // Simple Markdown to HTML converter
    function markdownToHtml(markdown) {
      let html = markdown;
      // Headings
      html = html.replace(/^### (.*$)/gim, '&lt;h3>$1&lt;/h3>');
      html = html.replace(/^## (.*$)/gim, '&lt;h2>$1&lt;/h2>');
      html = html.replace(/^# (.*$)/gim, '&lt;h1>$1&lt;/h1>');
      // Bold
      html = html.replace(/\\*\\*(.*?)\\*\\*/g, '&lt;strong>$1&lt;/strong>');
      // Italic
      html = html.replace(/\\*(.*?)\\*/g, '&lt;em>$1&lt;/em>');
      // Code
      html = html.replace(/\`(.*?)\`/g, '&lt;code>$1&lt;/code>');
      // Lists
      html = html.replace(/^\\- (.*$)/gim, '&lt;li>$1&lt;/li>');
      html = html.replace(/(&lt;li>.*&lt;\\/li>)/g, '&lt;ul>$1&lt;/ul>');
      // HR
      html = html.replace(/^---$/gim, '&lt;hr>');
      // Paragraphs
      html = html.split('\\\\n\\\\n').map(para => '&lt;p>' + para + '&lt;/p>').join('');
      return html;
    }

    // Toggle comment panel
    const commentFab = document.getElementById('comment-fab');
    const commentPanel = document.getElementById('comment-panel');
    const closePanel = document.getElementById('close-panel');

    commentFab.addEventListener('click', () => {
      commentPanel.classList.toggle('open');
    });

    closePanel.addEventListener('click', () => {
      commentPanel.classList.remove('open');
    });

    // Load comments for current file
    async function loadComments() {
      if (!currentFile) return;

      try {
        const res = await fetch(\`/api/comments?path=\${encodeURIComponent(currentFile)}\`);
        comments = await res.json();
        renderComments();
        updateCommentBadge();
      } catch (err) {
        console.error('Failed to load comments:', err);
      }
    }

    // Render comments in the panel
    function renderComments() {
      // Clean up all edit editors before re-rendering
      editEditors.forEach(editor => editor.destroy());
      editEditors.clear();

      const listEl = document.getElementById('comment-list');

      if (comments.length === 0) {
        listEl.innerHTML = \`
          <div class="empty-state">
            <div class="empty-state-icon">💬</div>
            <div class="empty-state-text">No comments yet<br>Add your first comment below</div>
          </div>
        \`;
        return;
      }

      listEl.innerHTML = comments.map(comment => {
        const date = new Date(comment.timestamp);
        const timeStr = date.toLocaleString('en-US', {
          month: 'short',
          day: 'numeric',
          hour: 'numeric',
          minute: '2-digit'
        });
        const isSubmitted = submittedCommentIds.has(comment.id);
        const disabledAttr = isSubmitted ? 'disabled' : '';
        const submittedClass = isSubmitted ? ' submitted' : '';

        return \`
          <div class="comment-item\${submittedClass}" data-id="\${comment.id}">
            <div class="comment-header">
              <span class="comment-timestamp">\${timeStr}</span>
              <div class="comment-actions">
                <button class="comment-action-btn comment-submit" data-id="\${comment.id}" title="Submit this comment to Claude" \${disabledAttr}>
                  ▶
                </button>
                <button class="comment-action-btn comment-roadmap" data-id="\${comment.id}" title="Add to roadmap">
                  📋
                </button>
                <button class="comment-action-btn comment-edit" data-id="\${comment.id}" title="Edit" \${disabledAttr}>
                  ✎
                </button>
                <button class="comment-action-btn comment-delete" data-id="\${comment.id}" title="Delete">
                  ✕
                </button>
              </div>
            </div>
            <div class="comment-text" data-id="\${comment.id}">\${escapeHtml(comment.text)}</div>
            <div class="comment-edit-form" data-id="\${comment.id}" style="display: none;">
              <div class="comment-edit-editor tiptap-editor" data-id="\${comment.id}"></div>
              <div class="comment-edit-buttons">
                <button class="comment-save btn-primary" data-id="\${comment.id}">Save</button>
                <button class="comment-cancel btn-secondary" data-id="\${comment.id}">Cancel</button>
              </div>
            </div>
          </div>
        \`;
      }).join('');

      // Update bulk submit button state
      updateSubmitToClaudeButton();

      // Add event handlers
      listEl.querySelectorAll('.comment-delete').forEach(btn => {
        btn.addEventListener('click', () => deleteComment(btn.dataset.id));
      });

      listEl.querySelectorAll('.comment-edit').forEach(btn => {
        btn.addEventListener('click', () => startEditComment(btn.dataset.id));
      });

      listEl.querySelectorAll('.comment-save').forEach(btn => {
        btn.addEventListener('click', () => saveEditComment(btn.dataset.id));
      });

      listEl.querySelectorAll('.comment-cancel').forEach(btn => {
        btn.addEventListener('click', () => cancelEditComment(btn.dataset.id));
      });

      listEl.querySelectorAll('.comment-submit').forEach(btn => {
        btn.addEventListener('click', () => submitSingleComment(btn.dataset.id));
      });

      listEl.querySelectorAll('.comment-roadmap').forEach(btn => {
        btn.addEventListener('click', () => addToRoadmap(btn.dataset.id));
      });
    }

    // Update comment count badge
    function updateCommentBadge() {
      const badge = document.getElementById('comment-badge');
      badge.textContent = comments.length;
      badge.classList.toggle('show', comments.length > 0);
    }

    function updateSubmitToClaudeButton() {
      const btn = document.getElementById('submit-to-claude');
      const hasUnsubmitted = comments.some(c => !submittedCommentIds.has(c.id));
      btn.disabled = !hasUnsubmitted;
    }

    // Add new comment
    document.getElementById('add-comment').addEventListener('click', async () => {
      const text = getEditorContent().trim();
      const button = document.getElementById('add-comment');

      if (!text) {
        showNotification('Cannot add comment', 'Please enter some text', 'error');
        return;
      }

      if (text.length > 5000) {
        showNotification('Comment too long', 'Comments must be under 5000 characters', 'error');
        return;
      }

      if (!currentFile) {
        showNotification('No file selected', 'Please select a file first', 'error');
        return;
      }

      setButtonLoading(button, true);

      try {
        const res = await fetch('/api/comments', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: currentFile, text })
        });

        if (!res.ok) {
          throw new Error('Server error');
        }

        const newComment = await res.json();
        comments.push(newComment);
        clearEditor();
        renderComments();
        updateCommentBadge();
        showNotification('Comment added', 'Your comment has been saved', 'success');
      } catch (err) {
        console.error('Failed to add comment:', err);
        showNotification('Failed to add comment', 'Please try again', 'error');
      } finally {
        setButtonLoading(button, false);
      }
    });

    // Delete comment
    async function deleteComment(id) {
      if (!currentFile) return;

      try {
        await fetch(\`/api/comments?path=\${encodeURIComponent(currentFile)}&id=\${id}\`, {
          method: 'DELETE'
        });

        comments = comments.filter(c => c.id !== id);
        renderComments();
        updateCommentBadge();
      } catch (err) {
        console.error('Failed to delete comment:', err);
        alert('Failed to delete comment');
      }
    }

    // Edit comment functions
    function startEditComment(id) {
      const item = document.querySelector(\`.comment-item[data-id="\${id}"]\`);
      const textDiv = item.querySelector(\`.comment-text[data-id="\${id}"]\`);
      const editForm = item.querySelector(\`.comment-edit-form[data-id="\${id}"]\`);
      const editorEl = editForm.querySelector('.comment-edit-editor');

      textDiv.style.display = 'none';
      editForm.style.display = 'block';

      // Get comment text
      const comment = comments.find(c => c.id === id);
      if (!comment) return;

      // Initialize TipTap editor for this comment if TipTap is available
      if (window.TiptapCore && window.TiptapStarterKit && !editEditors.has(id)) {
        const { Editor } = window.TiptapCore;
        const StarterKit = window.TiptapStarterKit.StarterKit;

        const editor = new Editor({
          element: editorEl,
          extensions: [StarterKit.configure({ heading: { levels: [1, 2, 3] } })],
          content: markdownToHtml(comment.text),
          editorProps: { attributes: { class: 'ProseMirror' } }
        });

        editEditors.set(id, editor);
      } else if (editEditors.has(id)) {
        // Update existing editor content
        editEditors.get(id).commands.setContent(markdownToHtml(comment.text));
      }

      // Focus the editor
      setTimeout(() => {
        if (editEditors.has(id)) {
          editEditors.get(id).commands.focus('end');
        }
      }, 100);
    }

    function cancelEditComment(id) {
      const item = document.querySelector(\`.comment-item[data-id="\${id}"]\`);
      const textDiv = item.querySelector(\`.comment-text[data-id="\${id}"]\`);
      const editForm = item.querySelector(\`.comment-edit-form[data-id="\${id}"]\`);

      textDiv.style.display = 'block';
      editForm.style.display = 'none';

      // Destroy the editor
      if (editEditors.has(id)) {
        editEditors.get(id).destroy();
        editEditors.delete(id);
      }
    }

    async function saveEditComment(id) {
      if (!currentFile) return;

      // Get text from editor or fallback
      let newText = '';
      if (editEditors.has(id)) {
        const html = editEditors.get(id).getHTML();
        newText = htmlToMarkdown(html).trim();
      }

      if (!newText) {
        showNotification('Cannot save empty comment', 'Please enter some text', 'error');
        return;
      }

      if (newText.length > 5000) {
        showNotification('Comment too long', 'Comments must be under 5000 characters', 'error');
        return;
      }

      try {
        const res = await fetch('/api/comments/update', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: currentFile, id, text: newText })
        });

        if (!res.ok) {
          throw new Error('Server error');
        }

        // Update local comment
        const comment = comments.find(c => c.id === id);
        if (comment) {
          comment.text = newText;
        }

        // Destroy the editor
        if (editEditors.has(id)) {
          editEditors.get(id).destroy();
          editEditors.delete(id);
        }

        renderComments();
        showNotification('Comment updated', 'Your changes have been saved', 'success');
      } catch (err) {
        console.error('Failed to update comment:', err);
        showNotification('Failed to update comment', 'Please try again', 'error');
      }
    }

    // Submit single comment to Claude
    async function submitSingleComment(id) {
      if (!currentFile) return;
      if (submittedCommentIds.has(id)) return;

      const comment = comments.find(c => c.id === id);
      if (!comment) return;

      try {
        const res = await fetch('/api/submit-to-claude', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: currentFile, commentId: id })
        });

        if (!res.ok) {
          const errorText = await res.text();
          throw new Error(errorText || 'Failed to submit to Claude');
        }

        // Mark as submitted and re-render
        submittedCommentIds.add(id);
        renderComments();

        // Show notification
        showNotification(
          'Submitted to Claude',
          'Claude is processing your comment',
          'success'
        );
      } catch (err) {
        console.error('Failed to submit to Claude:', err);
        showNotification('Failed to submit to Claude', err.message || 'Please try again', 'error');
      }
    }

    // Add comment to roadmap as a kanban card
    async function addToRoadmap(id) {
      if (!currentFile) return;

      const comment = comments.find(c => c.id === id);
      if (!comment) return;

      try {
        const res = await fetch('/api/create-roadmap-card', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: comment.text, sourceFile: currentFile })
        });

        if (!res.ok) {
          throw new Error('Failed to create roadmap card');
        }

        // Refresh sidebar to show new card
        loadFileList();

        showNotification(
          'Added to roadmap',
          'Roadmap card created in Command Center',
          'success'
        );
      } catch (err) {
        console.error('Failed to add to roadmap:', err);
        showNotification('Failed to add to roadmap', err.message || 'Please try again', 'error');
      }
    }

    // Clear all comments
    document.getElementById('clear-all-comments').addEventListener('click', async () => {
      if (!currentFile || comments.length === 0) return;

      if (!confirm('Delete all comments for this file?')) return;

      try {
        await fetch(\`/api/comments?path=\${encodeURIComponent(currentFile)}\`, {
          method: 'DELETE'
        });

        comments = [];
        renderComments();
        updateCommentBadge();
      } catch (err) {
        console.error('Failed to clear comments:', err);
        alert('Failed to clear comments');
      }
    });

    // Submit to Claude
    document.getElementById('submit-to-claude').addEventListener('click', async () => {
      const button = document.getElementById('submit-to-claude');

      // Only submit comments that haven't already been submitted
      const unsubmittedComments = comments.filter(c => !submittedCommentIds.has(c.id));

      if (unsubmittedComments.length === 0) {
        showNotification('No new comments', 'All comments have already been submitted', 'error');
        return;
      }

      if (!currentFile) return;

      setButtonLoading(button, true);

      try {
        const res = await fetch('/api/submit-to-claude', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: currentFile })
        });

        if (!res.ok) {
          const errorText = await res.text();
          throw new Error(errorText || 'Failed to submit to Claude');
        }

        const data = await res.json();

        // Mark all comments as submitted and re-render
        comments.forEach(c => submittedCommentIds.add(c.id));
        renderComments();

        // Show notification
        showNotification(
          'Submitted to Claude',
          'Claude is processing your comments in the background',
          'success'
        );
      } catch (err) {
        console.error('Failed to submit to Claude:', err);
        showNotification('Failed to submit to Claude', err.message || 'Please try again', 'error');
      } finally {
        setButtonLoading(button, false);
      }
    });

    // Show prompt modal
    function showPromptModal(promptFile, command) {
      document.getElementById('prompt-file-path').value = promptFile;
      document.getElementById('prompt-command').value = command;
      document.getElementById('prompt-modal').classList.add('show');
    }

    // Close prompt modal
    document.getElementById('close-prompt-modal').addEventListener('click', () => {
      document.getElementById('prompt-modal').classList.remove('show');
    });

    // Copy buttons
    document.getElementById('copy-path').addEventListener('click', () => {
      const input = document.getElementById('prompt-file-path');
      input.select();
      document.execCommand('copy');
      const btn = document.getElementById('copy-path');
      const originalText = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => btn.textContent = originalText, 2000);
    });

    document.getElementById('copy-command').addEventListener('click', () => {
      const input = document.getElementById('prompt-command');
      input.select();
      document.execCommand('copy');
      const btn = document.getElementById('copy-command');
      const originalText = btn.textContent;
      btn.textContent = 'Copied!';
      setTimeout(() => btn.textContent = originalText, 2000);
    });

    // Close modal on overlay click
    document.getElementById('prompt-modal').addEventListener('click', (e) => {
      if (e.target.id === 'prompt-modal') {
        document.getElementById('prompt-modal').classList.remove('show');
      }
    });

    // ==================== PREVIEW & APPLY CHANGES ====================

    let previewData = null;

    // Add "Preview Changes" button to prompt modal
    const promptModalButtons = document.querySelector('#prompt-modal .modal-buttons');
    const previewChangesBtn = document.createElement('button');
    previewChangesBtn.className = 'btn-primary';
    previewChangesBtn.textContent = 'Preview Changes';
    previewChangesBtn.id = 'open-preview-from-prompt';
    promptModalButtons.insertBefore(previewChangesBtn, promptModalButtons.firstChild);

    // Open preview modal from prompt modal
    document.getElementById('open-preview-from-prompt').addEventListener('click', () => {
      document.getElementById('prompt-modal').classList.remove('show');
      document.getElementById('preview-modal').classList.add('show');
      document.getElementById('paste-area').value = '';
      document.getElementById('preview-container').style.display = 'none';
    });

    // Load preview from pasted content
    document.getElementById('load-preview').addEventListener('click', async () => {
      const pastedContent = document.getElementById('paste-area').value.trim();
      const button = document.getElementById('load-preview');

      if (!pastedContent) {
        showNotification('No content', 'Please paste content first', 'error');
        return;
      }

      if (!currentFile) return;

      // Extract markdown from code block if present
      let cleanedContent = pastedContent;
      const tick = String.fromCharCode(96);
      const codeBlockRegex = new RegExp(tick + tick + tick + '(?:markdown)?\\\\n([\\\\s\\\\S]*?)\\\\n' + tick + tick + tick);
      const codeBlockMatch = pastedContent.match(codeBlockRegex);
      if (codeBlockMatch) {
        cleanedContent = codeBlockMatch[1];
      }

      setButtonLoading(button, true);

      try {
        const res = await fetch('/api/preview-changes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: currentFile, newContent: cleanedContent })
        });

        if (!res.ok) {
          throw new Error('Failed to generate preview');
        }

        previewData = await res.json();
        renderPreview(previewData);
        document.getElementById('preview-container').style.display = 'block';
        showNotification('Preview loaded', 'Review the changes below', 'success');
      } catch (err) {
        console.error('Failed to preview changes:', err);
        showNotification('Failed to generate preview', 'Please try again', 'error');
      } finally {
        setButtonLoading(button, false);
      }
    });

    // Render preview
    function renderPreview(data) {
      // Render diff
      const diffContent = document.getElementById('diff-content');
      diffContent.innerHTML = data.diff.map(line => {
        const className = line.type === 'add' ? 'diff-line-add' :
                         line.type === 'remove' ? 'diff-line-remove' :
                         'diff-line-same';
        const prefix = line.type === 'add' ? '+ ' :
                      line.type === 'remove' ? '- ' :
                      '  ';
        return \`<div class="diff-line \${className}">\${prefix}\${escapeHtml(line.content)}</div>\`;
      }).join('');

      // Render full content
      const fullContent = document.getElementById('full-content');
      fullContent.textContent = data.newContent;
    }

    // Preview tabs
    document.querySelectorAll('.preview-tab').forEach(tab => {
      tab.addEventListener('click', () => {
        const tabName = tab.dataset.tab;

        // Update active tab
        document.querySelectorAll('.preview-tab').forEach(t => t.classList.remove('active'));
        tab.classList.add('active');

        // Show corresponding content
        document.querySelectorAll('.preview-content').forEach(c => c.classList.remove('active'));
        document.getElementById(\`preview-\${tabName}\`).classList.add('active');
      });
    });

    // Apply changes
    document.getElementById('apply-changes').addEventListener('click', async () => {
      const button = document.getElementById('apply-changes');

      if (!previewData || !currentFile) return;

      if (!confirm('Apply these changes to the file? A backup will be created.')) return;

      setButtonLoading(button, true);

      try {
        const res = await fetch('/api/apply-changes', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ path: currentFile, newContent: previewData.newContent })
        });

        if (!res.ok) {
          throw new Error('Failed to apply changes');
        }

        const result = await res.json();

        // Close modal
        document.getElementById('preview-modal').classList.remove('show');

        // Reload comments (should be empty now)
        await loadComments();

        // Show success message
        showNotification(
          'Changes applied successfully',
          \`Backup saved: \${result.backupPath}\`,
          'success'
        );

        // File will auto-reload via hot reload
      } catch (err) {
        console.error('Failed to apply changes:', err);
        showNotification('Failed to apply changes', 'Please try again', 'error');
      } finally {
        setButtonLoading(button, false);
      }
    });

    // Close preview modal
    document.getElementById('close-preview-modal').addEventListener('click', () => {
      document.getElementById('preview-modal').classList.remove('show');
    });

    // Close modal on overlay click
    document.getElementById('preview-modal').addEventListener('click', (e) => {
      if (e.target.id === 'preview-modal') {
        document.getElementById('preview-modal').classList.remove('show');
      }
    });

    // ==================== MFA ERROR MODAL ====================

    function showMfaErrorModal() {
      const overlay = document.createElement('div');
      overlay.className = 'modal-overlay show';
      overlay.innerHTML = \`
        <div class="modal">
          <h3 style="color: var(--h1-color);">🔐 MFA Session Expired</h3>
          <div class="modal-section">
            <p style="color: var(--text-primary); margin-bottom: 1rem;">
              Your Otto authentication session has expired. To continue using Claude through the console, you need to re-authenticate.
            </p>
            <p style="color: var(--accent-primary); font-weight: 600; margin-bottom: 0.5rem;">
              Run this in your terminal:
            </p>
            <div style="
              background: var(--bg-primary);
              border: 1px solid var(--bg-border);
              border-radius: 8px;
              padding: 1rem;
              font-family: 'SF Mono', monospace;
              color: var(--accent-link);
              margin-bottom: 1rem;
            ">
              otto agents claude --short-session
            </div>
            <p style="color: var(--text-secondary); font-size: 0.875rem;">
              This will open an MFA prompt. After completing it, you can continue submitting comments.
            </p>
          </div>
          <div class="modal-buttons">
            <button class="btn-primary" onclick="this.closest('.modal-overlay').remove()">Got it</button>
          </div>
        </div>
      \`;
      document.body.appendChild(overlay);
    }

    // ==================== CLAUDE RESPONSE MODAL ====================

    // Show Claude response modal
    function showClaudeResponseModal(output) {
      document.getElementById('claude-response-text').textContent = output;
      document.getElementById('claude-followup-input').value = '';
      document.getElementById('claude-response-modal').classList.add('show');
    }

    // Close Claude response modal
    document.getElementById('close-claude-response-modal').addEventListener('click', () => {
      document.getElementById('claude-response-modal').classList.remove('show');
    });

    // Close modal on overlay click
    document.getElementById('claude-response-modal').addEventListener('click', (e) => {
      if (e.target.id === 'claude-response-modal') {
        document.getElementById('claude-response-modal').classList.remove('show');
      }
    });

    // Send follow-up message
    document.getElementById('send-followup').addEventListener('click', async () => {
      const button = document.getElementById('send-followup');
      const input = document.getElementById('claude-followup-input');
      const message = input.value.trim();

      if (!message) {
        showNotification('No message', 'Please enter a message', 'error');
        return;
      }

      if (!currentFile) return;

      setButtonLoading(button, true);

      try {
        const res = await fetch('/api/continue-claude', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            filePath: currentFile,
            message: message
          })
        });

        if (!res.ok) {
          const errorText = await res.text();
          throw new Error(errorText || 'Failed to continue conversation');
        }

        // Close modal and show notification
        document.getElementById('claude-response-modal').classList.remove('show');
        showNotification(
          'Message sent',
          'Claude is processing your response',
          'success'
        );
      } catch (err) {
        console.error('Failed to send follow-up:', err);
        showNotification('Failed to send message', err.message || 'Please try again', 'error');
      } finally {
        setButtonLoading(button, false);
      }
    });

    // Helper: escape HTML
    function escapeHtml(text) {
      const div = document.createElement('div');
      div.textContent = text;
      return div.innerHTML;
    }

    // Helper: show notification
    function showNotification(title, message, type = 'success') {
      const notification = document.getElementById('notification');
      const icon = document.getElementById('notification-icon');
      const titleEl = document.getElementById('notification-title');
      const messageEl = document.getElementById('notification-message');

      icon.textContent = type === 'success' ? '✓' : '⚠';
      titleEl.textContent = title;
      messageEl.textContent = message;

      notification.className = \`notification \${type} show\`;

      setTimeout(() => {
        notification.classList.remove('show');
      }, 3000);
    }

    // Helper: set button loading state
    function setButtonLoading(button, isLoading) {
      if (isLoading) {
        button.dataset.originalText = button.textContent;
        button.textContent = '';
        button.classList.add('btn-loading');
      } else {
        button.textContent = button.dataset.originalText || button.textContent;
        button.classList.remove('btn-loading');
      }
    }

    // Load comments when file changes
    const originalLoadFile = loadFile;
    loadFile = async function(file) {
      await originalLoadFile(file);
      await loadComments();
    };

    // ==================== KEYBOARD SHORTCUTS ====================

    // Helper: get ordered list of all visible file paths from the sidebar
    function getVisibleFilePaths() {
      const files = [];
      document.getElementById('sidebar').querySelectorAll('.tree-file').forEach(el => {
        if (el.offsetParent !== null) { // visible
          files.push(el.dataset.file);
        }
      });
      return files;
    }

    document.addEventListener('keydown', (e) => {
      const inInput = ['INPUT', 'TEXTAREA'].includes(e.target.tagName);

      // Escape to close modals, panel, and blur search
      if (e.key === 'Escape') {
        document.getElementById('comment-panel').classList.remove('open');
        document.getElementById('prompt-modal').classList.remove('show');
        document.getElementById('preview-modal').classList.remove('show');
        document.getElementById('claude-response-modal').classList.remove('show');
        document.getElementById('shortcuts-modal').classList.remove('show');

        // If sidebar search is focused, blur it and clear filter
        const search = document.getElementById('sidebar-search');
        if (document.activeElement === search) {
          search.value = '';
          search.dispatchEvent(new Event('input'));
          search.blur();
        }
      }

      // Shortcuts that only work outside inputs
      if (!inInput && !e.ctrlKey && !e.metaKey) {
        // ? to show keyboard shortcuts help
        if (e.key === '?') {
          e.preventDefault();
          document.getElementById('shortcuts-modal').classList.toggle('show');
        }

        // / to focus sidebar search
        if (e.key === '/') {
          e.preventDefault();
          document.getElementById('sidebar-search').focus();
        }

        // J to go to next file
        if (e.key === 'j') {
          e.preventDefault();
          const files = getVisibleFilePaths();
          const idx = files.indexOf(currentFile);
          if (idx < files.length - 1) {
            loadFile(files[idx + 1]);
          }
        }

        // K to go to previous file
        if (e.key === 'k') {
          e.preventDefault();
          const files = getVisibleFilePaths();
          const idx = files.indexOf(currentFile);
          if (idx > 0) {
            loadFile(files[idx - 1]);
          }
        }

        // C to toggle comment panel
        if (e.key === 'c') {
          e.preventDefault();

          // Check if there's selected text
          const selection = window.getSelection();
          const selectedText = selection.toString().trim();

          if (selectedText) {
            // Pre-fill comment with selected text context
            const quotedText = selectedText.length > 200
              ? selectedText.substring(0, 200) + '...'
              : selectedText;
            const contextText = 'Re: "' + quotedText + '"' + String.fromCharCode(10) + String.fromCharCode(10);

            setEditorContent(contextText);

            // Open panel and focus editor
            document.getElementById('comment-panel').classList.add('open');
            setTimeout(() => {
              if (commentEditor) {
                commentEditor.commands.focus('end');
              } else {
                document.getElementById('comment-input').focus();
              }
            }, 100);
          } else {
            // No selection, just toggle panel
            document.getElementById('comment-panel').classList.toggle('open');
          }
        }
      }
    });

    // Close shortcuts modal
    document.getElementById('close-shortcuts-modal').addEventListener('click', () => {
      document.getElementById('shortcuts-modal').classList.remove('show');
    });
    document.getElementById('shortcuts-modal').addEventListener('click', (e) => {
      if (e.target.id === 'shortcuts-modal') {
        document.getElementById('shortcuts-modal').classList.remove('show');
      }
    });

    // Theme Switcher
    const THEMES = [
      { name: 'cyberpunk-pastel', desc: 'Soft pastels with cyberpunk aesthetic', colors: ['#1a1a28', '#ffb6c1', '#d4b5f7', '#8ad0c7'] },
      { name: 'minimal-light', desc: 'Clean, high-contrast light theme', colors: ['#ffffff', '#d63384', '#0d6efd', '#198754'] },
      { name: 'solarized-dark', desc: 'Popular developer theme', colors: ['#002b36', '#d33682', '#268bd2', '#2aa198'] },
      { name: 'high-contrast', desc: 'Maximum readability', colors: ['#000000', '#ff00ff', '#00ffff', '#00ff00'] },
      { name: 'parchment-glow', desc: 'Warm candlelit study with golden amber tones', colors: ['#1a1410', '#f0c050', '#c89650', '#8aad94'] }
    ];

    function getCurrentTheme() {
      return localStorage.getItem('consoleTheme') || 'cyberpunk-pastel';
    }

    // Theme switching function for dropdown
    function switchTheme(themeName) {
      localStorage.setItem('consoleTheme', themeName);
      window.location.href = \`?theme=\${themeName}\`;
    }

    // Populate theme dropdown
    function populateThemeDropdown() {
      const select = document.getElementById('theme-select');
      if (!select) return;

      const currentTheme = getCurrentTheme();
      select.innerHTML = THEMES.map(theme => \`
        <option value="\${theme.name}" \${theme.name === currentTheme ? 'selected' : ''}>
          \${theme.name}
        </option>
      \`).join('');
    }

    function populateThemes() {
      const grid = document.getElementById('theme-grid');
      const currentTheme = getCurrentTheme();
      grid.innerHTML = THEMES.map(theme => \`
        <div class="theme-card \${theme.name === currentTheme ? 'active' : ''}" data-theme="\${theme.name}">
          <div class="theme-card-name">\${theme.name}</div>
          <div class="theme-card-desc">\${theme.desc}</div>
          <div class="theme-card-preview">
            \${theme.colors.map(color => \`<div class="theme-color-swatch" style="background: \${color};"></div>\`).join('')}
          </div>
        </div>
      \`).join('');

      // Add click handlers
      grid.querySelectorAll('.theme-card').forEach(card => {
        card.addEventListener('click', () => {
          const themeName = card.dataset.theme;
          localStorage.setItem('consoleTheme', themeName);
          window.location.href = \`?theme=\${themeName}\`;
        });
      });
    }

    // Theme switcher modal - kept for potential future use
    // Note: theme-switcher-btn removed in favor of dropdown in System tab
    if (document.getElementById('theme-switcher-btn')) {
      document.getElementById('theme-switcher-btn').addEventListener('click', () => {
        populateThemes();
        document.getElementById('theme-switcher-modal').classList.add('show');
      });
    }

    if (document.getElementById('close-theme-modal')) {
      document.getElementById('close-theme-modal').addEventListener('click', () => {
        document.getElementById('theme-switcher-modal').classList.remove('show');
      });
    }

    if (document.getElementById('theme-switcher-modal')) {
      document.getElementById('theme-switcher-modal').addEventListener('click', (e) => {
        if (e.target.id === 'theme-switcher-modal') {
          document.getElementById('theme-switcher-modal').classList.remove('show');
        }
      });
    }

    // Sidebar file search/filter
    document.getElementById('sidebar-search').addEventListener('input', (e) => {
      const query = e.target.value.toLowerCase();
      document.getElementById('sidebar').querySelectorAll('.tree-file').forEach(el => {
        const text = el.textContent.toLowerCase();
        const path = (el.dataset.file || '').toLowerCase();
        const match = !query || text.includes(query) || path.includes(query);
        el.style.display = match ? '' : 'none';
      });
    });

    // Ctrl/Cmd+Enter in comment textarea to add comment
    document.getElementById('comment-input').addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        document.getElementById('add-comment').click();
      }
    });
  </script>
</body>
</html>`;
}

// HTTP server
const server = http.createServer((req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);

  // Main page
  if (url.pathname === '/') {
    // Load theme from URL parameter or use default
    const themeName = url.searchParams.get('theme') || process.env.CONSOLE_THEME || DEFAULT_THEME;
    const themePath = path.join(__dirname, 'themes', `${themeName}.json`);

    let theme = THEME; // Use default loaded theme
    try {
      if (fs.existsSync(themePath)) {
        theme = JSON.parse(fs.readFileSync(themePath, 'utf-8'));
      }
    } catch (e) {
      // Fall back to default theme
    }

    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(generateHTML(theme));
    return;
  }

  // API: List files
  if (url.pathname === '/api/files') {
    const files = findMarkdownFiles(ROOT_DIR);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(files));
    return;
  }

  // API: Get file content
  if (url.pathname === '/api/file') {
    const filePath = url.searchParams.get('path');
    if (!filePath) {
      res.writeHead(400);
      res.end('Missing path parameter');
      return;
    }

    // All paths resolve locally
    let fullPath = path.join(ROOT_DIR, filePath);

    // Security: only allow files under ROOT_DIR
    const isUnderRoot = fullPath.startsWith(ROOT_DIR);
    if (!isUnderRoot || !fs.existsSync(fullPath)) {
      res.writeHead(404);
      res.end('File not found');
      return;
    }

    const content = getMarkdownContent(fullPath);
    res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(content);
    return;
  }

  // API: Get comments
  if (url.pathname === '/api/comments' && req.method === 'GET') {
    const filePath = url.searchParams.get('path');
    if (!filePath) {
      res.writeHead(400);
      res.end('Missing path parameter');
      return;
    }

    const WORKSPACE_ROOT_COMMENTS = path.resolve(ROOT_DIR, '..');
    const resolvedPath = resolveFilePath(filePath);
    if (!resolvedPath.startsWith(ROOT_DIR) && !resolvedPath.startsWith(WORKSPACE_ROOT_COMMENTS)) {
      res.writeHead(400);
      res.end('Invalid path');
      return;
    }

    const comments = loadCommentsForFile(filePath);
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(comments));
    return;
  }

  // API: Add comment
  if (url.pathname === '/api/comments' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { path: filePath, text } = JSON.parse(body);

        if (!filePath || !text) {
          res.writeHead(400);
          res.end('Missing path or text');
          return;
        }

        const resolvedPostPath = resolveFilePath(filePath);
        const WS_ROOT_P = path.resolve(ROOT_DIR, '..');
        if (!resolvedPostPath.startsWith(ROOT_DIR) && !resolvedPostPath.startsWith(WS_ROOT_P)) {
          res.writeHead(400);
          res.end('Invalid path');
          return;
        }

        const comments = loadCommentsForFile(filePath);
        const newComment = {
          id: Date.now().toString() + Math.random().toString(36).substr(2, 9),
          text: text,
          timestamp: new Date().toISOString()
        };

        comments.push(newComment);
        saveCommentsForFile(filePath, comments);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(newComment));
      } catch (err) {
        res.writeHead(500);
        res.end('Internal server error');
      }
    });
    return;
  }

  // API: Update comment
  if (url.pathname === '/api/comments/update' && req.method === 'PUT') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { path: filePath, id, text } = JSON.parse(body);

        if (!filePath || !id || !text) {
          res.writeHead(400);
          res.end('Missing path, id, or text');
          return;
        }

        const resolvedUpdatePath = resolveFilePath(filePath);
        const WS_ROOT_U = path.resolve(ROOT_DIR, '..');
        if (!resolvedUpdatePath.startsWith(ROOT_DIR) && !resolvedUpdatePath.startsWith(WS_ROOT_U)) {
          res.writeHead(400);
          res.end('Invalid path');
          return;
        }

        const comments = loadCommentsForFile(filePath);
        const comment = comments.find(c => c.id === id);

        if (!comment) {
          res.writeHead(404);
          res.end('Comment not found');
          return;
        }

        comment.text = text;
        comment.timestamp = new Date().toISOString();
        saveCommentsForFile(filePath, comments);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(comment));
      } catch (err) {
        res.writeHead(500);
        res.end('Internal server error');
      }
    });
    return;
  }

  // API: Submit to Claude
  if (url.pathname === '/api/submit-to-claude' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { path: filePath, commentId } = JSON.parse(body);

        if (!filePath) {
          res.writeHead(400);
          res.end('Missing path parameter');
          return;
        }

        const resolvedSubmitPath = resolveFilePath(filePath);
        const WORKSPACE_ROOT_SUBMIT = path.resolve(ROOT_DIR, '..');
        if ((!resolvedSubmitPath.startsWith(ROOT_DIR) && !resolvedSubmitPath.startsWith(WORKSPACE_ROOT_SUBMIT)) || !fs.existsSync(resolvedSubmitPath)) {
          res.writeHead(400);
          res.end('Invalid path');
          return;
        }

        const allComments = loadCommentsForFile(filePath);
        let comments;

        if (commentId) {
          // Single comment submission
          comments = allComments.filter(c => c.id === commentId);
          if (comments.length === 0) {
            res.writeHead(400);
            res.end('Comment not found');
            return;
          }
        } else {
          // All comments submission
          comments = allComments;
          if (comments.length === 0) {
            res.writeHead(400);
            res.end('No comments to submit');
            return;
          }
        }

        // Get folder for session context
        const folder = getTopLevelFolder(filePath);

        // Generate prompt
        const prompt = generateClaudePrompt(filePath, comments);
        const promptFileName = `claude-review-${prompt.timestamp}.md`;
        const promptPath = path.join('/tmp', promptFileName);

        fs.writeFileSync(promptPath, prompt.content, 'utf-8');

        // Snapshot folder mtimes before Claude runs
        const beforeSnapshot = snapshotFolderMtimes(folder);

        // Store comment IDs to clear on success
        const commentIdsToClean = comments.map(c => c.id);

        // Spawn Claude process in background
        spawnClaudeProcess(promptPath, filePath, (result) => {
          let notification;

          if (result.success) {
            // Check which files were modified across the folder
            const changedFiles = detectChangedFiles(beforeSnapshot, folder);

            if (changedFiles.length > 0) {
              // Files were changed - clear the submitted comments
              const allComments = loadCommentsForFile(filePath);
              const remainingComments = allComments.filter(c => !commentIdsToClean.includes(c.id));
              saveCommentsForFile(filePath, remainingComments);

              notification = {
                type: 'claude-complete',
                file: filePath,
                changedFiles: changedFiles,
                changedCount: changedFiles.length,
                success: true
              };
            } else {
              // No files changed - Claude probably asked a question
              notification = {
                type: 'claude-question',
                file: filePath,
                folder: folder,
                conversationPath: result.conversationPath,
                output: result.output
              };
            }
          } else {
            notification = {
              type: 'claude-error',
              file: filePath,
              error: result.error,
              output: result.output
            };
          }

          // Notify all SSE clients
          sseClients.forEach(client => {
            client.write(`data: ${JSON.stringify(notification)}\n\n`);
          });

          // Clean up prompt file
          try {
            fs.unlinkSync(promptPath);
          } catch (err) {
            // Ignore cleanup errors
          }
        });

        // Respond immediately
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          success: true,
          message: 'Claude is processing your comments in the background',
          folder
        }));
      } catch (err) {
        console.error('Error submitting to Claude:', err);
        res.writeHead(500);
        res.end('Internal server error');
      }
    });
    return;
  }

  // API: Create roadmap card from comment
  if (url.pathname === '/api/create-roadmap-card' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { text, sourceFile } = JSON.parse(body);

        if (!text || !sourceFile) {
          res.writeHead(400);
          res.end('Missing text or sourceFile');
          return;
        }

        const cardPath = createRoadmapCardFile(text, sourceFile);

        // Refresh watchers so the new file is immediately watched
        setupWatchers();

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          success: true,
          path: cardPath,
          message: 'Roadmap card created'
        }));
      } catch (err) {
        console.error('Error creating roadmap card:', err);
        res.writeHead(500);
        res.end('Internal server error');
      }
    });
    return;
  }

  // API: Continue Claude conversation
  if (url.pathname === '/api/continue-claude' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { filePath, message } = JSON.parse(body);

        if (!filePath || !message) {
          res.writeHead(400);
          res.end('Missing required parameters');
          return;
        }

        const fullPath = path.join(ROOT_DIR, filePath);
        if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath)) {
          res.writeHead(400);
          res.end('Invalid path');
          return;
        }

        // Create a temp file for the follow-up message
        const timestamp = Date.now();
        const followUpPath = path.join('/tmp', `claude-followup-${timestamp}.md`);
        fs.writeFileSync(followUpPath, message, 'utf-8');

        // Get folder for notification
        const folder = getTopLevelFolder(filePath);

        // Snapshot folder mtimes before Claude runs
        const beforeSnapshot = snapshotFolderMtimes(folder);

        // Continue the conversation
        spawnClaudeProcess(followUpPath, filePath, (result) => {
          let notification;

          if (result.success) {
            // Check which files were modified across the folder
            const changedFiles = detectChangedFiles(beforeSnapshot, folder);

            if (changedFiles.length > 0) {
              // Files were changed - clear comments and notify success
              saveCommentsForFile(filePath, []);
              notification = {
                type: 'claude-complete',
                file: filePath,
                changedFiles: changedFiles,
                changedCount: changedFiles.length,
                success: true
              };
            } else {
              // No files changed - Claude might have more questions
              notification = {
                type: 'claude-question',
                file: filePath,
                folder: folder,
                conversationPath: result.conversationPath,
                output: result.output
              };
            }
          } else {
            notification = {
              type: 'claude-error',
              file: filePath,
              error: result.error,
              output: result.output
            };
          }

          // Notify all SSE clients
          sseClients.forEach(client => {
            client.write(`data: ${JSON.stringify(notification)}\n\n`);
          });
        });

        // Respond immediately
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          success: true,
          message: 'Continuing conversation with Claude'
        }));
      } catch (err) {
        console.error('Error continuing Claude conversation:', err);
        res.writeHead(500);
        res.end('Internal server error');
      }
    });
    return;
  }

  // API: Preview changes
  if (url.pathname === '/api/preview-changes' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { path: filePath, newContent } = JSON.parse(body);

        if (!filePath || !newContent) {
          res.writeHead(400);
          res.end('Missing path or newContent');
          return;
        }

        const fullPath = path.join(ROOT_DIR, filePath);
        if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath)) {
          res.writeHead(400);
          res.end('Invalid path');
          return;
        }

        const originalContent = fs.readFileSync(fullPath, 'utf-8');
        const diff = generateSimpleDiff(originalContent, newContent);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ diff, originalContent, newContent }));
      } catch (err) {
        console.error('Error previewing changes:', err);
        res.writeHead(500);
        res.end('Internal server error');
      }
    });
    return;
  }

  // API: Apply changes
  if (url.pathname === '/api/apply-changes' && req.method === 'POST') {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try {
        const { path: filePath, newContent } = JSON.parse(body);

        if (!filePath || !newContent) {
          res.writeHead(400);
          res.end('Missing path or newContent');
          return;
        }

        const fullPath = path.join(ROOT_DIR, filePath);
        if (!fullPath.startsWith(ROOT_DIR) || !fs.existsSync(fullPath)) {
          res.writeHead(400);
          res.end('Invalid path');
          return;
        }

        // Create backup
        const backupPath = createBackup(fullPath);

        // Write new content atomically (write to temp file, then rename)
        const tempPath = `${fullPath}.tmp`;
        fs.writeFileSync(tempPath, newContent, 'utf-8');
        fs.renameSync(tempPath, fullPath);

        // Clear comments
        saveCommentsForFile(filePath, []);

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          success: true,
          backupPath: path.relative(ROOT_DIR, backupPath)
        }));
      } catch (err) {
        console.error('Error applying changes:', err);
        res.writeHead(500);
        res.end('Internal server error');
      }
    });
    return;
  }

  // API: Delete comment(s)
  if (url.pathname === '/api/comments' && req.method === 'DELETE') {
    const filePath = url.searchParams.get('path');
    const commentId = url.searchParams.get('id');

    if (!filePath) {
      res.writeHead(400);
      res.end('Missing path parameter');
      return;
    }

    const resolvedDeletePath = resolveFilePath(filePath);
    const WS_ROOT_D = path.resolve(ROOT_DIR, '..');
    if (!resolvedDeletePath.startsWith(ROOT_DIR) && !resolvedDeletePath.startsWith(WS_ROOT_D)) {
      res.writeHead(400);
      res.end('Invalid path');
      return;
    }

    let comments = loadCommentsForFile(filePath);

    if (commentId) {
      // Delete specific comment
      comments = comments.filter(c => c.id !== commentId);
    } else {
      // Clear all comments
      comments = [];
    }

    saveCommentsForFile(filePath, comments);

    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ success: true }));
    return;
  }

  // SSE endpoint
  // API: Get recent errors
  if (url.pathname === '/api/errors') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify(recentErrors));
    return;
  }

  // API: Get installed plugins and their tools
  if (url.pathname === '/api/plugins') {
    const claudeHome = process.env.CLAUDE_HOME || path.join(require('os').homedir(), '.claude');
    const pluginsFile = path.join(claudeHome, 'plugins', 'installed_plugins.json');

    try {
      if (fs.existsSync(pluginsFile)) {
        const pluginsData = JSON.parse(fs.readFileSync(pluginsFile, 'utf-8'));
        const plugins = [];

        for (const [pluginKey, installations] of Object.entries(pluginsData.plugins || {})) {
          const [name, marketplace] = pluginKey.split('@');
          const installation = installations[0]; // Use first installation

          if (installation) {
            const pluginJsonPath = path.join(installation.installPath, '.claude-plugin', 'plugin.json');
            let metadata = { name, description: '' };

            if (fs.existsSync(pluginJsonPath)) {
              try {
                metadata = JSON.parse(fs.readFileSync(pluginJsonPath, 'utf-8'));
              } catch (e) {}
            }

            plugins.push({
              name: metadata.name || name,
              description: metadata.description || '',
              scope: installation.scope || 'user',
              marketplace: marketplace || 'unknown',
              version: installation.version,
              author: metadata.author?.name || 'Unknown'
            });
          }
        }

        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify(plugins));
      } else {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify([]));
      }
    } catch (e) {
      res.writeHead(500);
      res.end('Error reading plugins: ' + e.message);
    }
    return;
  }

  // API: Get widgets configuration
  if (url.pathname === '/api/widgets') {
    try {
      // Read console.config.json
      const configPath = path.join(__dirname, 'console.config.json');
      const config = JSON.parse(fs.readFileSync(configPath, 'utf-8'));

      // Scan tabs/ directory for widget metadata
      const tabs = [];
      const tabsDir = path.join(__dirname, 'tabs');

      if (fs.existsSync(tabsDir)) {
        const tabDirs = fs.readdirSync(tabsDir, { withFileTypes: true })
          .filter(d => d.isDirectory());

        for (const tabDir of tabDirs) {
          const tabPath = path.join(tabsDir, tabDir.name, 'tab.js');
          if (fs.existsSync(tabPath)) {
            // Return tab data from config
            tabs.push({
              id: tabDir.name,
              visible: config.tabs.visible.includes(tabDir.name),
              widgets: Object.keys(config.widgets)
                .filter(w => w.startsWith(`${tabDir.name}/`))
                .map(widgetId => ({
                  id: widgetId,
                  visible: config.widgets[widgetId].visible,
                  personalized: config.widgets[widgetId].personalized
                }))
            });
          }
        }
      }

      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ tabs }));
    } catch (error) {
      res.writeHead(500, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ error: error.message }));
    }
    return;
  }

  // Serve widget modules as ES6 modules
  if (url.pathname.startsWith('/tabs/')) {
    const filePath = path.join(__dirname, url.pathname);

    // Security: ensure path is within tabs/
    if (!filePath.startsWith(path.join(__dirname, 'tabs'))) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }

    if (fs.existsSync(filePath) && filePath.endsWith('.js')) {
      const content = fs.readFileSync(filePath, 'utf-8');
      res.writeHead(200, {
        'Content-Type': 'application/javascript',
        'Access-Control-Allow-Origin': '*'
      });
      res.end(content);
      return;
    }
  }

  if (url.pathname === '/events') {
    res.writeHead(200, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'Connection': 'keep-alive'
    });

    sseClients.push(res);

    req.on('close', () => {
      const index = sseClients.indexOf(res);
      if (index !== -1) sseClients.splice(index, 1);
    });

    return;
  }

  res.writeHead(404);
  res.end('Not found');
});

// Only start the server if this file is run directly (not imported for testing)
if (require.main === module) {
  server.listen(PORT, () => {
    console.log(`\n✓ Console running at http://localhost:${PORT}\n`);
    console.log(`  Watching ${findMarkdownFiles(ROOT_DIR).length} markdown files for changes...\n`);

    // Auto-open browser
    const command = process.platform === 'darwin' ? 'open' :
                    process.platform === 'win32' ? 'start' : 'xdg-open';
    spawn(command, [`http://localhost:${PORT}`]);
  });
}

// Export functions for testing (does not run in browser or affect production)
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    // File operations (file-tree.feature, mermaid-support.feature)
    extractTitle,
    findMarkdownFiles,
    isSupportedFile,
    getMarkdownContent,

    // Comment storage (commenting.feature)
    getCommentsPath,
    loadCommentsForFile,
    saveCommentsForFile,

    // Roadmap generation (commenting.feature)
    slugifyTitle,
    generateRoadmapCard,

    // Claude integration (claude-integration.feature)
    snapshotFolderMtimes,
    detectChangedFiles,
    generateClaudePrompt,
    generateSimpleDiff,

    // Theme system (theme-system.feature)
    loadTheme,

    // Path validation (system-tab.feature, security)
    resolveFilePath,
  };
}
