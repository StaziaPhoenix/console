# Architecture

**Status:** Current as of 2026-02-15
**Source:** `console/console.js` (~5,563 lines, single file)

---

## Design Philosophy

Console is a **single-file Node.js application** with no build step and no external npm dependencies. All server logic, HTML, CSS, and client JavaScript live in `console.js`. CDN-hosted libraries handle rendering (marked.js), diagrams (mermaid.js), and rich text editing (TipTap).

This makes Console trivially portable: clone the repo, run `node console.js`, done.

---

## System Architecture

```
┌─────────────────────────────────────────────────────┐
│                    Browser Client                     │
│                                                       │
│  ┌──────────┐  ┌──────────────┐  ┌────────────────┐ │
│  │ Tab Bar   │  │ Notes Tab    │  │ Comment Panel  │ │
│  │ Manager   │  │ (3 columns)  │  │ (slide-in)     │ │
│  └──────────┘  └──────────────┘  └────────────────┘ │
│  ┌──────────┐  ┌──────────────┐  ┌────────────────┐ │
│  │ Widget   │  │ Tutorial Tab │  │ Preview/Diff   │ │
│  │ Loader   │  │ (placeholder)│  │ Modal          │ │
│  └──────────┘  └──────────────┘  └────────────────┘ │
│  ┌──────────┐  ┌──────────────┐  ┌────────────────┐ │
│  │ Widget   │  │ System Tab   │  │ Keyboard       │ │
│  │ Events   │  │ (settings)   │  │ Shortcuts      │ │
│  └──────────┘  └──────────────┘  └────────────────┘ │
│                       │                               │
│                  EventSource                          │
│                    (SSE)                               │
└───────────────────────┼───────────────────────────────┘
                        │
┌───────────────────────┼───────────────────────────────┐
│               Node.js HTTP Server                      │
│                                                        │
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐│
│  │ File         │  │ Comment      │  │ Claude CLI   ││
│  │ Discovery    │  │ Storage      │  │ Integration  ││
│  └──────────────┘  └──────────────┘  └──────────────┘│
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐│
│  │ File         │  │ Widget       │  │ Theme        ││
│  │ Watchers     │  │ Discovery    │  │ Loader       ││
│  └──────────────┘  └──────────────┘  └──────────────┘│
│  ┌──────────────┐  ┌──────────────┐  ┌──────────────┐│
│  │ SSE          │  │ Roadmap Card │  │ Error        ││
│  │ Broadcast    │  │ Generator    │  │ Tracking     ││
│  └──────────────┘  └──────────────┘  └──────────────┘│
└────────────────────────────────────────────────────────┘
```

---

## Server-Side Components

### File Discovery

| Function | Purpose |
|----------|---------|
| `findMarkdownFiles(dir)` | Recursive scan, skips dotfiles and `node_modules`, returns `{path, title}` sorted alphabetically |
| `extractTitle(filePath)` | First H1 heading, falls back to filename (.md) or kebab-to-Title (.mermaid) |
| `isSupportedFile(filename)` | Checks `.md` and `.mermaid` extensions |
| `getMarkdownContent(filePath)` | Reads file, wraps `.mermaid` in code fence with auto-generated title |

### Hot Reload

| Function | Purpose |
|----------|---------|
| `setupWatchers()` | Creates `fs.watch()` on every .md and .comments.json file |
| SSE broadcast | Sends `reload`, `comments-reload` events to all connected clients |

Watchers stored in a `Map`, cleared and rebuilt when new files are created (e.g., roadmap cards).

### Comment Storage

| Function | Purpose |
|----------|---------|
| `getCommentsPath(filePath)` | Returns `{filePath}.comments.json` |
| `loadCommentsForFile(filePath)` | Reads and parses comment JSON |
| `saveCommentsForFile(filePath, comments)` | Writes comment JSON with `lastModified` timestamp |

### Claude CLI Execution

| Function | Purpose |
|----------|---------|
| `generateClaudePrompt(filePath, comments)` | Builds prompt with numbered comments and editing instructions |
| `spawnClaudeProcess(promptPath, filePath, onComplete)` | Pipes prompt to `otto agents claude`, runs from folder directory |
| `snapshotFolderMtimes(folder)` | Captures all .md file mtimes before Claude runs |
| `detectChangedFiles(beforeSnapshot, folder)` | Compares before/after to find changed files |
| `getTopLevelFolder(filePath)` | Extracts first path segment for session scoping |

### Roadmap Cards

| Function | Purpose |
|----------|---------|
| `generateRoadmapCard(text, sourceFile)` | Creates markdown kanban card template |
| `createRoadmapCardFile(text, sourceFile)` | Writes to `.self/product/roadmap/`, handles duplicates |
| `slugifyTitle(text)` | Converts text to URL-safe filename (max 60 chars) |

### Preview & Apply

| Function | Purpose |
|----------|---------|
| `generateSimpleDiff(original, updated)` | Line-by-line diff with add/remove/same types |
| `createBackup(filePath)` | Copies to `.md.backup` before applying changes |

### Error Tracking

| Function | Purpose |
|----------|---------|
| `logError(error, context)` | Logs to `recentErrors` array (max 10), broadcasts via SSE |

### Widget Context (Server-Side)

| Function | Purpose |
|----------|---------|
| `createWidgetContext(widgetId, config)` | Provides sandboxed `readFile()`, `listFiles()`, `log()`, `error()` |

---

## API Endpoints

| Method | Path | Request | Response | Purpose |
|--------|------|---------|----------|---------|
| GET | `/` | `?theme=name` | HTML | Serve the full application |
| GET | `/api/files` | — | `[{path, title}]` | List all markdown files |
| GET | `/api/file` | `?path=` | text/plain | Fetch raw file content |
| GET | `/api/comments` | `?path=` | `[{id, text, timestamp}]` | Get comments for a file |
| POST | `/api/comments` | `{path, text}` | `{id, text, timestamp}` | Add a comment |
| PUT | `/api/comments/update` | `{path, id, text}` | `{id, text, timestamp}` | Edit a comment |
| DELETE | `/api/comments` | `?path=&id=` | `{success}` | Delete comment(s) |
| POST | `/api/create-roadmap-card` | `{text, sourceFile}` | `{success, path}` | Promote comment to kanban card |
| POST | `/api/submit-to-claude` | `{path, commentId?}` | `{success, message, folder}` | Submit to Claude CLI |
| POST | `/api/continue-claude` | `{filePath, message}` | `{success, message}` | Continue Claude conversation |
| POST | `/api/preview-changes` | `{path, newContent}` | `{diff, originalContent, newContent}` | Generate diff preview |
| POST | `/api/apply-changes` | `{path, newContent}` | `{success, backupPath}` | Write changes with backup |
| GET | `/api/errors` | — | `[{timestamp, error, context}]` | Fetch error log |
| GET | `/api/plugins` | — | `[{name, description, scope, ...}]` | List installed plugins |
| GET | `/api/widgets` | — | `{tabs: [{id, visible, widgets}]}` | Widget discovery |
| GET | `/tabs/**/*.js` | — | application/javascript | Serve widget ES6 modules |
| GET | `/events` | — | text/event-stream | SSE connection |

### Security

All file-serving endpoints validate that the resolved path starts with `ROOT_DIR`. Widget module serving is restricted to the `tabs/` directory. The `/api/file` endpoint returns 404 for non-existent files.

---

## Client-Side Components

### Tab Manager

Manages three tabs (Notes, Tutorial, System). Persists active tab in `localStorage`. Toggles `active` class on buttons and content divs.

### Widget Loader

Imports ES6 modules from `/tabs/{tabId}/widgets/{widgetName}.js`. Creates client-side context with platform API (`listFiles`, `readFile`), event system (`on`, `emit`), and `refresh()` for re-rendering.

### Widget Events

Pub/sub system for cross-widget communication. Event names follow `namespace:action` convention (e.g., `file:selected`). Listeners cleaned up on widget unload.

### File Tree

Converts flat file list to nested tree. Excludes `.self/` folders (console metadata). Renders recursive HTML with expand/collapse and active state tracking.

### Outline Builder

Generates TOC from rendered headings (h1-h4). Assigns IDs to headings. Implements scroll spy for active heading tracking.

### Comment Panel

Slide-in panel (400px) with TipTap rich text editor. Manages comment lifecycle (add, edit, delete, submit). Tracks submitted state per-comment.

### Theme Switcher

Reads/writes `localStorage('consoleTheme')`. Redirects to `?theme=name` URL on change to trigger server-side theme injection.

---

## SSE Event Types

| Event Type | Trigger | Client Action |
|------------|---------|---------------|
| `reload` | File change detected by `fs.watch()` | Re-fetch and re-render if current file |
| `comments-reload` | Comment file changed | Reload comments for current file |
| `claude-complete` | Claude finished, files changed | Show notification, refresh file list, reload content |
| `claude-error` | Claude process failed | Show error notification, optionally show MFA modal |
| `claude-question` | Claude finished, no files changed | Show response modal with follow-up input |
| `error-logged` | Server-side error captured | Refresh error dogwatch |

---

## Directory Structure

```
console/
├── console.js              # Entire application (~5,563 lines)
├── console.config.json     # Widget/tab visibility and configuration
├── .claude-plugin/
│   └── plugin.json         # Plugin metadata for Claude Code
├── skills/
│   ├── console/SKILL.md    # /console skill definition
│   └── console-theme/SKILL.md  # /console-theme skill definition
├── tabs/
│   ├── notes/
│   │   ├── tab.js          # Notes tab metadata
│   │   └── widgets/
│   │       ├── file-tree.js
│   │       ├── document-stats.js
│   │       ├── recent-files.js
│   │       └── outline-panel.js
│   ├── tutorial/
│   │   └── tab.js          # Tutorial tab metadata (placeholder)
│   └── system/
│       └── tab.js          # System tab metadata (placeholder)
├── themes/
│   ├── cyberpunk-pastel.json   # Default
│   ├── minimal-light.json
│   ├── solarized-dark.json
│   └── high-contrast.json
└── README.md
```

---

## Technology Stack

| Component | Technology | Source |
|-----------|-----------|--------|
| Server | Node.js (built-in http, fs, path, crypto, child_process) | Runtime |
| Markdown | marked.js v11.1.1 | CDN |
| Diagrams | mermaid v10 | CDN (ESM) |
| Pan/Zoom | svg-pan-zoom v3.6.1 | CDN |
| Rich Text | TipTap Core + StarterKit v2.1.13 | CDN |
| Styling | CSS custom properties from theme JSON | Embedded |
