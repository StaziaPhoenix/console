# Document Stats Widget

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

Displays live document metrics -- word count, reading time, character counts, and structural element counts -- in a sidebar widget. Gives writers a quick sense of document size and complexity without leaving the viewer.

---

## User Stories

- As a writer, I want to see the word count and reading time of the file I'm viewing so I can gauge length at a glance.
- As a content reviewer, I want to see heading counts, code blocks, links, and images so I can assess document structure quickly.
- As a reader, I want an estimated reading time so I can decide whether to read now or later.

---

## Behavior

### Widget Lifecycle

- Located at `tabs/notes/widgets/document-stats.js`
- Registers a `file:selected` event listener in `onLoad()`
- When a file is selected, stats are recalculated from raw markdown content fetched via `context.platform.readFile()`
- After calculation, calls `context.refresh()` to re-render the widget

### Stats Calculated

| Metric | How It's Derived |
|--------|-----------------|
| Words | `content.trim().split(/\s+/).length` |
| Characters | `content.length` |
| Characters (no spaces) | `content.replace(/\s/g, '').length` |
| Lines | `content.split('\n').length` |
| Paragraphs | `content.split(/\n\s*\n/).length` |
| Reading time | `Math.ceil(words / 200)` minutes |
| Headings (h1-h4) | Regex per level: `^# `, `^## `, `^### `, `^#### ` with `gm` flag |
| Code blocks | Count of triple-backtick markers / 2 |
| Links | `[text](url)` regex count |
| Images | `![text](url)` regex count |

### Grid Display

- Core stats (words, reading time, characters, lines) always appear
- Headings, code blocks, links, and images only display when their count is greater than zero
- Values are formatted with `toLocaleString()` for readability

### Empty State

When no file is selected, the widget shows: *"Select a file to see stats"*

### Error Handling

If `readFile()` fails, stats are set to `null` and an error is logged via `context.platform.error()`. The widget falls back to the empty state.

---

## Configuration

No user-configurable settings. Reading speed is fixed at 200 words per minute.

---

## Dependencies

- Widget system (`onLoad`, `render`, `context.on()`, `context.refresh()`)
- `context.platform.readFile()` for fetching raw markdown content
- `file:selected` event from the file tree

---

## Known Limitations

- Reading time uses a fixed 200 WPM rate; not adjustable per user
- Word count splits on whitespace, so code-heavy documents may report inflated counts
- Heading regex counts ATX-style headings only (not Setext underline headings)
- Code block count assumes matched pairs of triple backticks; unmatched fences produce fractional counts (floored by rendering)

---

## Related Features

- *Recent Files Widget* -- also listens to `file:selected`, shares the same widget container
- *Hot Reload* -- when a file is saved, hot reload triggers a re-render which can update stats if the selected file changes
