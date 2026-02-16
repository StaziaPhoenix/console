# Recent Files Widget

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

Tracks the last five files the user viewed and displays them in a sidebar widget. Provides quick navigation back to recently viewed documents without searching the file tree.

---

## User Stories

- As a writer switching between documents, I want to see my recently viewed files so I can navigate back quickly.
- As a reviewer, I want to know when I last looked at a file so I can prioritize what to revisit.

---

## Behavior

### Widget Lifecycle

- Located at `tabs/notes/widgets/recent-files.js`
- On `onLoad()`, loads persisted history from `localStorage` key `recentFiles`
- Registers a `file:selected` event listener that adds the selected file to the history and calls `context.refresh()`

### Recent File Tracking

Each entry stores `{ path, title, timestamp }`.

- **Maximum entries:** 5
- **Deduplication:** When a file is selected that already exists in the list, the existing entry is removed before the new entry is added to the front
- **Ordering:** Most recently viewed file is always first (unshift to front)
- **Truncation:** If the list exceeds 5 entries after insertion, it is sliced to the first 5

### Persistence

- **Storage key:** `recentFiles` in `localStorage`
- **Format:** JSON-serialized array of `{ path, title, timestamp }` objects
- **Write timing:** Saved after every file selection
- **Load timing:** Read once during `onLoad()`
- **Error handling:** Storage failures are caught silently; the widget continues to work in-memory

### Time Formatting

Timestamps are displayed as relative time using `formatTimeAgo()`:

| Condition | Display |
|-----------|---------|
| Less than 60 seconds ago | "just now" |
| Less than 60 minutes ago | "Xm ago" |
| Less than 24 hours ago | "Xh ago" |
| 24 hours or more ago | "Xd ago" |

### Click Handling

- File items are rendered as `.recent-file-item` elements with a `data-path` attribute
- Click events are handled via event delegation on the widget container
- Clicking a recent file navigates to that file in the viewer

### Empty State

When no files have been viewed, the widget shows: *"No recent files yet"*

### Error Handling

If rendering fails, the widget displays a generic error message with the exception details.

---

## Configuration

No user-configurable settings. The maximum entry count (5) is set as `maxRecent` on the widget object.

---

## Dependencies

- Widget system (`onLoad`, `render`, `context.on()`, `context.refresh()`)
- `file:selected` event from the file tree
- `localStorage` for persistence

---

## Known Limitations

- Time display is calculated at render time, not updated live (stale timestamps until the widget re-renders)
- If `localStorage` is unavailable (private browsing in some browsers), history is lost on page reload
- No way to clear history from the UI; must be done via dev tools or by clearing `localStorage`
- The 5-entry limit is hardcoded; not configurable by the user

---

## Related Features

- *Document Stats Widget* -- also listens to `file:selected`, shares the same widget container
- *File Tree* -- primary navigation; recent files provides an alternative path back to viewed documents
