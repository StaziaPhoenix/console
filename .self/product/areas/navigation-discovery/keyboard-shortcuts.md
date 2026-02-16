# Keyboard Shortcuts

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

Provides keyboard-driven navigation and actions across the Console. Shortcuts cover file navigation, search focus, comment panel control, and modal management -- all without reaching for the mouse.

---

## User Stories

- As a power user, I want to navigate between files with `J` and `K` so I can browse without using the mouse.
- As a writer, I want to press `/` to jump to the search bar and quickly filter the file tree.
- As a reviewer, I want to press `C` to open the comment panel, and quote selected text automatically.
- As any user, I want to press `Escape` to close whatever panel or modal is open.
- As a new user, I want to press `?` to see all available shortcuts.

---

## Behavior

### Shortcut Reference

| Key | Action | Context |
|-----|--------|---------|
| `?` | Toggle keyboard shortcuts modal | Anywhere (outside inputs) |
| `/` | Focus sidebar search input | Anywhere (outside inputs) |
| `J` | Navigate to next visible file | Anywhere (outside inputs) |
| `K` | Navigate to previous visible file | Anywhere (outside inputs) |
| `C` | Toggle comment panel; with text selected, opens panel with quoted text | Anywhere (outside inputs) |
| `Cmd+Enter` / `Ctrl+Enter` | Submit comment | When comment textarea is focused |
| `Escape` | Close all modals and panels; blur and clear sidebar search | Always (even inside inputs) |

### Input Guards

Two guards prevent shortcuts from interfering with text input:

1. **Input focus guard:** When focus is on an `INPUT` or `TEXTAREA` element, all shortcuts are suppressed *except* `Escape`
2. **Modifier key guard:** When `Ctrl` or `Meta` (Cmd) is held, all shortcuts are suppressed *except* `Cmd+Enter` for comment submission

The guards are checked via:
- `['INPUT', 'TEXTAREA'].includes(e.target.tagName)` for the focus guard
- `e.ctrlKey || e.metaKey` for the modifier guard

### File Navigation (J/K)

- Uses `getVisibleFilePaths()` to build a list of files currently visible in the sidebar
- Visibility is determined by `el.offsetParent !== null` on `.tree-file` elements
- This means filtered-out files (via search) and files in collapsed folders are skipped
- `J` moves forward (index + 1), `K` moves backward (index - 1)
- At the boundaries (first file for K, last file for J), the shortcut is a no-op

### Search Focus (/)

- Calls `document.getElementById('sidebar-search').focus()`
- `e.preventDefault()` stops the `/` character from being typed into the search field

### Comment Panel (C)

**Without text selected:**
- Toggles the comment panel open/closed

**With text selected:**
- Gets the selection via `window.getSelection().toString().trim()`
- Truncates to 200 characters with "..." if longer
- Pre-fills the comment editor with: `Re: "{quoted text}"\n\n`
- Opens the panel and focuses the editor after a 100ms delay

### Comment Submit (Cmd+Enter)

- Listened on the `comment-input` textarea separately
- Triggers a click on the `add-comment` button
- Works with both `Ctrl+Enter` (Windows/Linux) and `Cmd+Enter` (macOS)

### Escape

- Closes the comment panel (removes `.open` class)
- Closes the prompt modal (removes `.show` class)
- Closes the preview modal (removes `.show` class)
- Closes the Claude response modal (removes `.show` class)
- Closes the shortcuts modal (removes `.show` class)
- If the sidebar search is focused: clears the input value, dispatches an `input` event to reset filtering, and blurs the field

### Shortcuts Modal

- Toggled by `?` via `classList.toggle('show')` on `#shortcuts-modal`
- Displays a grid organized into three sections: Navigation, Comments, General
- Closed by `Escape` or by clicking the "Close" button (`#close-shortcuts-modal`)

---

## Configuration

No user-configurable settings. Shortcuts are hardcoded in the `keydown` event listener.

---

## Dependencies

- DOM elements: `#sidebar-search`, `#comment-panel`, `#shortcuts-modal`, `#prompt-modal`, `#preview-modal`, `#claude-response-modal`, `#comment-input`, `#add-comment`
- `getVisibleFilePaths()` function for J/K navigation
- `loadFile()` function for file navigation
- `setEditorContent()` for pre-filling the comment editor
- Comment editor (TipTap) for `commands.focus('end')`

---

## Known Limitations

- Shortcuts are not remappable by the user
- The `J`/`K` shortcuts do not wrap around (first-to-last or last-to-first)
- Text selection quoting truncates at 200 characters; no way to include the full selection
- The 100ms delay for focusing the editor after `C` with selection is a hardcoded timeout, not event-driven
- Shortcuts modal sections and key bindings are defined in HTML, not generated from a data structure

---

## Related Features

- *Commenting & Claude Integration* -- `C` and `Cmd+Enter` shortcuts are the keyboard entry points to the comment system
- *File Tree* -- `J`/`K` navigation and `/` search are direct interactions with the sidebar file tree
