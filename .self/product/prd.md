# Console: Product Requirements Document

**Status:** Living Document
**Last Updated:** 2026-02-15
**Audience:** Product Managers, Engineers, QA, Contributors
**Owner:** Console Platform Team

---

## Vision

Console is a **customizable developer dashboard platform** where users build their own workflows *with Claude*. It ships as a single-file Node.js application that serves markdown documentation with real-time collaboration features, then extends through a modular widget and tab architecture.

Users don't just *use* Console -- they **develop it with Claude** to fit their needs. Fork it, customize it, rebase upstream, and integrate community contributions.

### What Console Is

- A markdown-first documentation viewer with hot-reload
- A Claude-integrated editing workflow (comment, submit, preview, apply)
- A modular platform where tabs contain widgets, and everything is configurable
- A git-native tool designed for fork-customize-rebase workflows

### What Console Is Not

- A general-purpose web app framework
- A real-time collaboration tool (single-user, single-browser)
- A CMS or publishing platform

---

## Design Principles

1. **Single-file simplicity** -- The entire application lives in one `console.js` file with zero npm dependencies. Clone, run, done.
2. **Fractal modularity** -- Tabs contain widgets. Widgets are self-contained ES6 modules with standard interfaces. Add, remove, or hide at any level.
3. **Code is the source of truth** -- Configuration lives in `console.config.json`, preferences in `localStorage`. No hidden state.
4. **Accessibility first** -- WCAG AA minimum. All interactive elements keyboard-accessible. Never rely on color alone.
5. **Agent-assisted customization** -- Users modify Console through Claude, not raw code edits. Claude helps merge upstream changes with personal customizations.

---

## Product Architecture

### Three-Tab Layout

| Tab | Icon | Purpose | Layout |
|-----|------|---------|--------|
| **Notes** | 📝 | Markdown viewer with file tree, content, and outline | 3-column: sidebar (360px) + content + outline (280px) |
| **Tutorial** | 🎓 | Claude Code crash course | 2-column: sidebar + main (placeholder) |
| **System** | ⚙️ | Settings, themes, and this documentation | 2-column: settings sidebar + command center |

### Data Storage

| What | Where | Tracked in Git |
|------|-------|----------------|
| Markdown content | `.md` files | Yes |
| Comments | `.md.comments.json` siblings | No (gitignored) |
| Backups | `.md.backup` files | No |
| Widget config | `console.config.json` | Yes |
| User preferences | `localStorage` | No |
| Theme selection | `localStorage` + URL param | No |
| Recent files | `localStorage` | No |
| Last viewed file | `localStorage` | No |
| Active tab | `localStorage` | No |
| Roadmap cards | `.self/product/roadmap/*.md` | Yes |
| Error history | In-memory (max 10) | No |
| Conversation logs | `.claude-conversation.txt` | No |
| Claude prompts | `/tmp/claude-review-*.md` | No |

---

## Feature Index

Each feature has a **specification** (PM audience) and **test scenarios** in Gherkin format (QA audience).

### Shipped Features

| # | Feature | Spec | Tests | Summary |
|---|---------|------|-------|---------|
| 1 | [Hot Reload](features/hot-reload.md) | [Spec](features/hot-reload.md) | [Gherkin](features/hot-reload.feature) | SSE-based file watching with instant browser updates |
| 2 | [File Tree](features/file-tree.md) | [Spec](features/file-tree.md) | [Gherkin](features/file-tree.feature) | Sidebar navigation with folder hierarchy and search |
| 3 | [Outline Panel](features/outline-panel.md) | [Spec](features/outline-panel.md) | [Gherkin](features/outline-panel.feature) | Right-side TOC with scroll tracking |
| 4 | [Commenting](features/commenting.md) | [Spec](features/commenting.md) | [Gherkin](features/commenting.feature) | Per-file comments with rich text editing |
| 5 | [Claude Integration](features/claude-integration.md) | [Spec](features/claude-integration.md) | [Gherkin](features/claude-integration.feature) | Submit comments, preview diffs, apply changes |
| 6 | [Widget System](features/widget-system.md) | [Spec](features/widget-system.md) | [Gherkin](features/widget-system.feature) | Modular widget architecture with lifecycle and events |
| 7 | [Theme System](features/theme-system.md) | [Spec](features/theme-system.md) | [Gherkin](features/theme-system.feature) | 4 themes with dynamic switching and persistence |
| 8 | [Tab Navigation](features/tab-navigation.md) | [Spec](features/tab-navigation.md) | [Gherkin](features/tab-navigation.feature) | Horizontal tab bar with persistence |
| 9 | [Document Stats](features/document-stats.md) | [Spec](features/document-stats.md) | [Gherkin](features/document-stats.feature) | Word count, reading time, metadata widget |
| 10 | [Recent Files](features/recent-files.md) | [Spec](features/recent-files.md) | [Gherkin](features/recent-files.feature) | Recently viewed files widget |
| 11 | [Mermaid Support](features/mermaid-support.md) | [Spec](features/mermaid-support.md) | [Gherkin](features/mermaid-support.feature) | Diagram rendering with pan/zoom |
| 12 | [Keyboard Shortcuts](features/keyboard-shortcuts.md) | [Spec](features/keyboard-shortcuts.md) | [Gherkin](features/keyboard-shortcuts.feature) | Vim-style navigation and quick actions |

### Cross-Cutting Concerns

| Concern | Description |
|---------|-------------|
| **Security** | Path traversal protection on all file operations. Widget module serving restricted to `tabs/` directory. |
| **Accessibility** | WCAG AA contrast ratios. Keyboard navigation for all interactive elements. Focus indicators. |
| **Error Handling** | Server-side error logging with SSE broadcast. In-memory error history (max 10). Specific MFA/session error types. |
| **Notifications** | Centered toast notifications with success/error variants. Auto-dismiss after 3 seconds. |

---

## Roadmap

See [Product Roadmap](product-roadmap.md) for full status tracking.

### Shipped (Phases 1-3)

Platform Core, Widget System, Theming, Tab Navigation, and all features listed above.

### Vision (Future)

- **Community Seed** -- SE Dashboard tab, PM Workflow tab, Widget Development Guide
- **Discovery & Growth** -- Widget Gallery, package registry, self-service widget creation
- **Advanced Theming** -- Custom backgrounds, music, animations, fonts (MySpace 2.0)
- **Claude Plan Iterations** -- Multi-turn conversations, plan history, iteration tracking

See [Console Platform Vision](vision/console-platform.md) for the full vision document.

---

## Technical Constraints

| Constraint | Detail |
|------------|--------|
| **Runtime** | Node.js, no build step, zero npm dependencies |
| **Rendering** | Client-side via marked.js (CDN), mermaid.js (CDN), TipTap (CDN) |
| **Concurrency** | Single-user, single-browser. Multiple SSE connections supported. |
| **File types** | `.md` and `.mermaid` only |
| **Port** | Default 3456, configurable via CLI argument |
| **Directory** | Default `__dirname`, configurable via CLI argument |

---

## How to Use This Document

- **Product managers**: Read feature specs for behavior definitions. Use the roadmap for planning.
- **Engineers**: Read specs for expected behavior. Use architecture docs for implementation context.
- **QA engineers**: Use `.feature` files as the basis for test plans. Each scenario maps to a testable assertion.
- **Contributors**: Read the vision doc to understand where Console is going. Feature specs define what "correct" means.

All documents are viewable in Console's System tab. Changes to these files trigger hot-reload.
