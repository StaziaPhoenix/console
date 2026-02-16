# Product Roadmap

**Last Updated:** 2026-02-15

---

## Shipped

| Feature | Summary | Spec | Tests |
|---------|---------|------|-------|
| **Hot Reload** | SSE-based file watching, instant browser update on save | [Spec](areas/content-infrastructure/hot-reload.md) | [Gherkin](areas/content-infrastructure/hot-reload.feature) |
| **File Tree Navigation** | Sidebar with folder hierarchy, H1 title extraction, search | [Spec](areas/navigation-discovery/file-tree.md) | [Gherkin](areas/navigation-discovery/file-tree.feature) |
| **Outline Panel** | Right-side TOC with scroll tracking and click navigation | [Spec](areas/navigation-discovery/outline-panel.md) | [Gherkin](areas/navigation-discovery/outline-panel.feature) |
| **Commenting System** | Per-file comments with TipTap rich text editor, CRUD operations | [Spec](areas/feedback-collaboration/commenting.md) | [Gherkin](areas/feedback-collaboration/commenting.feature) |
| **Claude Integration** | Submit comments to Claude CLI, folder-wide editing, diff preview, apply changes | [Spec](areas/ai-assisted-editing/claude-integration.md) | [Gherkin](areas/ai-assisted-editing/claude-integration.feature) |
| **Widget System** | Modular widget architecture with lifecycle hooks and event system | [Spec](areas/customization-settings/widget-system.md) | [Gherkin](areas/customization-settings/widget-system.feature) |
| **Theme System** | 4 themes with dynamic switching, CSS variables, persistence | [Spec](areas/customization-settings/theme-system.md) | [Gherkin](areas/customization-settings/theme-system.feature) |
| **System Tab** | 3-panel documentation hub with specs, Gherkin, comments, and outline | [Spec](areas/customization-settings/system-tab.md) | [Gherkin](areas/customization-settings/system-tab.feature) |
| **Tab Navigation** | Horizontal tab bar (Notes, Tutorial, System) with persistence | [Spec](areas/customization-settings/tab-navigation.md) | [Gherkin](areas/customization-settings/tab-navigation.feature) |
| **Document Stats Widget** | Word count, reading time, heading/link/image counts | [Spec](areas/content-infrastructure/document-stats.md) | [Gherkin](areas/content-infrastructure/document-stats.feature) |
| **Recent Files Widget** | Tracks and displays recently viewed files (max 5) | [Spec](areas/navigation-discovery/recent-files.md) | [Gherkin](areas/navigation-discovery/recent-files.feature) |
| **Mermaid Support** | Diagram rendering with theme integration and pan/zoom | [Spec](areas/content-infrastructure/mermaid-support.md) | [Gherkin](areas/content-infrastructure/mermaid-support.feature) |
| **Keyboard Shortcuts** | Vim-style navigation (J/K), quick actions (C, /, ?) | [Spec](areas/navigation-discovery/keyboard-shortcuts.md) | [Gherkin](areas/navigation-discovery/keyboard-shortcuts.feature) |
| **Roadmap Cards** | Promote any comment to a kanban card in `.self/product/roadmap/` | [Spec](areas/feedback-collaboration/commenting.md#roadmap-promotion) | — |
| **Rich Text Comment Editor** | TipTap WYSIWYG with Cmd+B, Cmd+I, headings, lists | [Spec](areas/feedback-collaboration/commenting.md#rich-text-editor) | — |
| **Claude Code Plugin** | Packaged as plugin with `/console` and `/console-theme` skills | [Architecture](architecture.md) | — |
| **Error Dogwatch** | Server-side error logging with SSE broadcast (max 10 entries) | [Architecture](architecture.md) | — |
| **Available Tools Reference** | Plugin/tool documentation in Command Center | [Architecture](architecture.md) | — |

---

## Planned

| Feature | Summary | Priority |
|---------|---------|----------|
| **Automated Tests** | Test coverage for API endpoints, file discovery, tree rendering, comment CRUD | High |
| **Document Status Tracking** | YAML frontmatter (status, audience, purpose, date) with sidebar filters | Medium |
| **Drag & Drop Reordering** | Drag files and folders to customize sidebar order | Medium |

---

## Vision (Future Phases)

| Phase | Feature | Summary |
|-------|---------|---------|
| **Community Seed** | SE Dashboard Tab | PR review tracking with widgets |
| **Community Seed** | PM Workflow Tab | Guided PRD definition process |
| **Community Seed** | Widget Development Guide | Documentation for building custom widgets |
| **Discovery** | Widget Gallery | In-console browsing and installation |
| **Discovery** | Package Registry | Community widget distribution |
| **Advanced** | MySpace 2.0 Theming | Custom backgrounds, music, animations, fonts |
| **Advanced** | Claude Plan Iterations | Multi-turn conversations, plan history |
| **Advanced** | Agent-Assisted Conflict Resolution | Claude-guided merge of personalized widgets on rebase |

See [Console Platform Vision](vision/console-platform.md) for detailed future plans.

---

## Ideas (Not Yet Scoped)

- Line-specific comments anchored to text selections
- Comment threading and replies
- Direct Anthropic API integration (replacing CLI shell-out)
- Multi-user real-time comment sync
- Full-text search across all documents
- PDF or static HTML export
