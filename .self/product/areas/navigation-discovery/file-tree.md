# File Tree Navigation

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

Provide a sidebar file browser that organizes all markdown and mermaid documents into a collapsible folder hierarchy. The tree serves as the primary navigation for the Console, with a separate Command Center section, sidebar search, and persistent last-viewed-file memory.

## User Stories

- As a user, I want to browse all documents in a folder hierarchy so I can find content by location.
- As a user, I want to see document titles (not just filenames) so I can identify content at a glance.
- As a user, I want Command Center files separated from regular files so internal docs stay distinct.
- As a user, I want to search the sidebar by pressing `/` so I can jump to files quickly.
- As a user, I want the viewer to reopen to my last-viewed file so I can resume where I left off.

## Behavior

### Discovery -- `findMarkdownFiles()`

Recursively scans `ROOT_DIR` for documents:
- Supports `.md` and `.mermaid` file extensions
- Skips directories starting with `.` (dotfiles) and `node_modules`
- Returns a flat array of `{ path, title }` objects

### Title Extraction -- `extractTitle()`

Determines the display name for each file:
- For `.md` files: parses the first H1 heading matching `^# (.+)$` regex. Falls back to the raw filename if no H1 is found.
- For `.mermaid` files: converts the kebab-case filename to Title Case (e.g., `my-diagram` becomes *My Diagram*)

### Tree Building -- `buildTree()`

Converts the flat file list into a nested object structure:
- Path segments become nested keys
- Leaf files are stored in `_files` arrays at each level:
  ```
  { "folder": { "subfolder": { _files: [{ name, path, title }] } } }
  ```

### Tree Rendering -- `renderTree()`

Recursive HTML generation from the nested tree object:
- **Top-level folders** start expanded by default
- **Nested folders** start collapsed by default
- Folders render with chevron icon, folder icon, and label
- Files render as clickable anchors with `data-file` attribute

### .self/ Folder Exclusion

Files in `.self/` folders (console metadata) are excluded from file discovery:
- `.self/product/` contains all Console's product documentation
- This keeps console's own metadata separate from user content
- Users can have their own `product/` folder without conflicts
- Hidden from file tree like `.git/`, `node_modules/`, etc.

### Active File Highlighting

The currently loaded file receives the `active` class, which applies a pink `border-left` indicator.

### Sidebar Search

- An input field with `/` keyboard shortcut to focus
- Filters file entries by matching against both `textContent` (display name) and file path
- Pressing `Escape` blurs the input and clears the search query

### File Click

Clicking a file entry:
1. Calls `loadFile()` to fetch and render the document
2. Sets the file as `currentFile`
3. Saves the file path to `localStorage('lastViewedFile')`

### Folder Toggle

Clicking a folder label toggles its expand/collapse state.

### Last Viewed File Restoration

On page load:
1. Reads `localStorage('lastViewedFile')`
2. If a stored file exists, loads it
3. If no stored file, defaults to the first regular (non-Command-Center) file
4. If no regular files exist, defaults to the first file overall

## Configuration

- `ROOT_DIR` -- the base directory scanned for documents
- `localStorage('lastViewedFile')` -- persistence key for last viewed file

## Dependencies

- `loadFile()` -- fetches and renders the selected document
- `buildOutline()` -- called after file load to populate the outline panel
- Hot Reload -- refreshes the file list when files are added or removed

## Known Limitations

- No drag-and-drop reordering of files or folders
- Search is client-side substring matching only (no fuzzy search or ranking)
- `.mermaid` title extraction relies on filename conventions; no in-file title parsing

## Related Features

- *Outline Panel* -- generated after a file is loaded from the tree
- *Hot Reload* -- triggers file list refresh when filesystem changes
