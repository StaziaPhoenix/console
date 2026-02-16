# System Tab

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

Transform the System tab into a 3-panel documentation hub that provides access to Command Center specs, Gherkin test scenarios, health observability, and comment-based Claude integration for editing specs.

---

## User Stories

- As a *developer*, I want to browse Command Center documentation without leaving the console, so that I can quickly reference specs while working.
- As a *spec writer*, I want to view both the spec and its Gherkin test scenarios, so that I can verify behavior coverage.
- As a *contributor*, I want to add comments to Command Center docs and submit them to Claude, so that I can propose improvements and get AI assistance with spec updates.
- As a *product manager*, I want an outline panel that tracks my scroll position, so that I can navigate long specs efficiently.
- As a *QA engineer*, I want to see Gherkin scenarios in a structured, collapsible format with colored keywords, so that I can quickly scan test coverage.

---

## Behavior

### 3-Panel Layout

**Left Panel (300px)**: Navigation accordion with two sections
- **System Health** - Placeholder dashboard showing SSE Clients, Errors, Watchers, Uptime (all "--" for future implementation)
- **Documentation** - Curated navigation with:
  - Overview (PRD)
  - Architecture
  - Roadmap
  - Vision
  - **Features folder** (collapsible) - 12 feature specs with auto-count badge

**Center Panel (flex:1)**: Document viewer with comments
- **Content header** - Doc path breadcrumb + Spec/Test toggle (shown only for features)
- **Doc body** - Scrollable markdown rendering or Gherkin cards
- **Comment FAB** - Fixed position (bottom-right), shows badge count
- **Comment panel** - 400px slide-in from right with textarea, "Send to Claude" and "Add Comment" buttons

**Right Panel (260px)**: Settings and outline
- **Settings section** - Theme dropdown (preserved from old System tab)
- **Outline section** - Auto-generated from headings, scroll-spy active state, clears for Gherkin view

### Accordion Behavior

- Only one accordion section open at a time (mutual exclusion)
- Clicking an already-open header keeps it open
- Last-used section persisted to `localStorage` as `system:accordion`
- Chevron rotates 90° when expanded
- `aria-expanded` state for screen readers

### Navigation

- All nav items are `<button>` elements for keyboard accessibility
- Active item shows purple highlight, left border, and `aria-current="true"`
- Features folder expands/collapses with chevron indicator
- Clicking a nav item:
  1. Loads the spec via `/api/file?path=.self/product/...`
  2. Updates active state
  3. Shows/hides Spec/Test toggle based on whether it's a feature
  4. Renders content in center panel
  5. Builds outline (for specs) or clears outline (for Gherkin)
  6. Shows comment FAB
  7. Loads comments for the document
  8. Persists to `localStorage` as `system:lastDoc` and `system:lastView`

### Spec Rendering

Specs are rendered using `marked.parse()` (same as Notes tab):
- Markdown → HTML with pastel cyberpunk styling
- Headings get generated IDs: `sys-heading-{text}-{index}`
- Outline panel populates with clickable links
- Smooth scroll to heading on outline click
- Scroll-spy updates active outline link based on scroll position

### Gherkin Rendering

`.feature` files are parsed with a custom state machine parser that handles:
- `Feature:` line → title + description (multi-line until first keyword)
- `Background:` → teal-tinted card
- `Scenario:` → orange-titled card
- `Scenario Outline:` → purple-titled card
- `Examples:` → table rendering with header row
- Step keywords (`Given`, `When`, `Then`, `And`, `But`) → colored and right-aligned
- Comments (`#`) → collected but not currently rendered
- Pipe-delimited tables → parsed into arrays

**Gherkin Cards:**
- Collapsible with chevron indicator
- First 3 cards expanded by default, rest collapsed
- Click or Enter/Space to toggle
- `aria-expanded` state for accessibility
- Steps rendered in monospace font
- Keyword colors:
  - `Given` → blue (`--h3-color`)
  - `When` → orange (`--h2-color`)
  - `Then` → teal (`--success-color`)
  - `And` → purple (`--accent-primary`)
  - `But` → yellow (`--warning-color`)

### View Toggle

For feature docs, a pill-style toggle appears:
- **Spec** - Shows markdown spec
- **Test Scenarios** - Shows parsed Gherkin cards

Toggle state persisted to `localStorage` as `system:lastView`.

### Comments

Comments work the same as in the Notes tab but scoped to Command Center docs:
- **Add comment** - Textarea with Ctrl/Cmd+Enter shortcut
- **Single submit** - ▶ button on each comment submits to Claude CLI
- **Bulk submit** - "Send to Claude" button submits all unsubmitted comments
- **Delete** - ✕ button removes comment
- **Submitted state** - Grayed out with "sent to Claude" label, submit button hidden
- **Badge count** - FAB shows comment count

Comments are stored in `.md.comments.json` sidecar files next to the source doc. The server resolves `.self/product/` paths against the workspace root (parent of `console/` directory).

### Initialization

- SystemTab object initializes lazily on first tab switch
- Restores last-viewed document and accordion state from localStorage
- Binds all event handlers (accordion, navigation, toggle, comments, Gherkin cards)
- Only initializes once per session

---

## Configuration

No user-facing configuration. All state is auto-persisted:
- `system:accordion` - Last opened accordion section (`"health"` or `"docs"`)
- `system:lastDoc` - Last viewed document path
- `system:lastView` - Last selected view (`"spec"` or `"test"`)

---

## Dependencies

- **`marked.js`** - Markdown parsing (same library as Notes tab)
- **`/api/file`** - File fetching endpoint with workspace root resolution for `.self/product/` paths
- **`/api/comments`** - Comment CRUD with workspace root resolution
- **`/api/submit-to-claude`** - Claude CLI submission with workspace root resolution
- **Custom Gherkin parser** - State machine implemented in SystemTab object

---

## Known Limitations

- **Gherkin parser limitations:**
  - Comments are collected but not rendered in cards
  - Doc strings (triple-quoted text) not supported
  - Tags (`@smoke`, `@wip`) not parsed
  - No syntax error reporting - silently skips malformed lines
- **System Health dashboard** - Placeholder only, no real metrics yet
- **No search** - No way to search across Command Center docs
- **Single file at a time** - Can't open multiple specs in tabs
- **No diff view** - Can't compare spec versions
- **Regex escaping in template literal** - Any new regex patterns in SystemTab code must double-escape (`\\s`, `\\w`, etc.) to survive template literal rendering

---

## Accessibility

- All interactive elements are `<button>` for native keyboard support
- `aria-expanded` on accordion headers, Features folder, Gherkin cards
- `aria-current="true"` on active nav item
- `role="navigation"`, `role="main"`, `role="complementary"` on panels
- `role="tablist"` + `role="tab"` + `aria-selected` on Spec/Test toggle
- `:focus-visible` outlines on all interactive elements
- `hidden` attribute for correct screen reader behavior
- Minimum 44px touch targets on accordion/card headers, 36px on nav items
- Color never sole indicator - active state uses border + weight + color
- All panels work with keyboard-only navigation

---

## Architecture

### File Resolution

The server's `/api/file`, `/api/comments`, and `/api/submit-to-claude` endpoints use a `resolveFilePath()` helper that:
1. First tries to resolve against `ROOT_DIR` (the `console/` directory)
2. If not found and path starts with `.self/product/`, resolves against workspace root (parent of `console/`)
3. Security check: only allows files under `ROOT_DIR` or workspace root

This allows the System tab to serve `.self/product/` docs from the parent directory while maintaining security boundaries.

### Comment Storage

Comments for Command Center docs are stored as `.md.comments.json` files next to the source `.md` file. These sidecar files are in `.gitignore` (pattern: `*.comments.json`).

Example: `.self/product/features/hot-reload.md` → `.self/product/features/hot-reload.md.comments.json`

### CSS Organization

System tab styles are in `console/console.js` lines ~2607-3400:
- Left panel: accordion, nav items, Features folder, health dashboard
- Center panel: content header, toggle, doc body, comment FAB, comment panel slide-in
- Right panel: settings, outline
- Gherkin cards: collapsible structure, colored keywords, tables

### JavaScript Organization

SystemTab object in `console/console.js` lines ~3896-4560:
- Initialization & state restoration
- Accordion toggle with mutual exclusion
- Navigation binding & doc loading
- Spec rendering with outline generation
- Gherkin parsing & rendering
- Comment CRUD operations
- Utility functions (escapeHtml, etc.)

---

## Related Features

- [Commenting](commenting.md) - Comment system reused for System tab docs
- [Theme System](theme-system.md) - Theme dropdown preserved in System tab right panel
- [Outline Panel](outline-panel.md) - Outline generation reused for System tab specs
