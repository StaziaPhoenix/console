# Commenting System

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

The commenting system lets you annotate any markdown file without modifying the file itself. Comments live in sidecar JSON files, support rich text editing, and can be promoted to roadmap cards or submitted to Claude for AI-assisted editing.

---

## User Stories

- As a reader, I want to leave feedback on a document without editing it directly.
- As a writer, I want to see all comments on my document in one place.
- As a team member, I want to quote specific text when commenting for clarity.
- As a planner, I want to promote a comment to a tracked roadmap card.
- As an editor, I want to use rich text formatting in my comments.

---

## Behavior

### Storage

Comments are stored in `.md.comments.json` files as siblings to their corresponding markdown file. These files are gitignored by default.

**File format:**

```json
{
  "file": "document.md",
  "comments": [
    {
      "id": "1707984000000abc123def",
      "text": "Add more examples to the overview section",
      "timestamp": "2026-02-15T12:00:00.000Z"
    }
  ],
  "lastModified": "2026-02-15T12:00:00.000Z"
}
```

**ID generation:** `Date.now().toString() + Math.random().toString(36).substr(2, 9)` -- timestamp prefix for rough ordering, random suffix for uniqueness.

### API Endpoints

| Method | Path | Body / Params | Response |
|--------|------|---------------|----------|
| GET | `/api/comments?path=` | `path` query param | Array of comment objects |
| POST | `/api/comments` | `{ path, text }` | New comment object |
| PUT | `/api/comments/update` | `{ path, id, text }` | Updated comment object |
| DELETE | `/api/comments?path=&id=` | `path` + `id` query params | Deletes specific comment |
| DELETE | `/api/comments?path=` | `path` query param only | Deletes all comments for the file |

### Comment Panel

- **Slide-in panel** from the right side, 400px wide
- **Toggled** by the floating action button (FAB) in the bottom-right corner
- **Badge** on the FAB shows current comment count; hidden when count is 0
- Panel displays all comments for the currently viewed file

### Rich Text Editor

Comments use a **TipTap** editor with the StarterKit extension. Supported formatting:

- Headings (H1, H2, H3)
- **Bold** and *italic*
- `Inline code`
- Ordered and unordered lists
- Blockquotes
- Links
- Horizontal rules

The system includes **HTML-to-Markdown** and **Markdown-to-HTML** converters for seamless TipTap integration. Comments are stored as Markdown and rendered through TipTap.

### Edit Flow

1. Click the edit button on a comment
2. An inline TipTap editor replaces the comment text
3. Edit the content with rich text formatting
4. Click **Save** to persist or **Cancel** to discard
5. On save: `PUT /api/comments/update` updates the `text` and `timestamp` fields

### Submitted State

When a comment is submitted to Claude:
- The comment gets `opacity: 0.5` styling
- The text " -- sent to Claude" is appended as a visual indicator
- Submitted comments are cleared when Claude makes changes to the file

### Comment Quoting

1. Select text in the rendered markdown document
2. Press `C`
3. The comment panel opens with `Re: "selected text"` pre-filled in the editor
4. Add your feedback after the quoted text

### Roadmap Promotion

Each comment has a clipboard button that promotes the comment to a kanban card:

1. Click the clipboard button on a comment
2. Client POSTs comment text and source file to `/api/create-roadmap-card`
3. Server generates a card with the standard template (Status, Priority, Source, Summary, Design Considerations, Next Steps)
4. Server derives a slug filename with duplicate handling (`slug.md`, `slug-1.md`, etc.)
5. Server calls `setupWatchers()` so the new file is immediately watched
6. Client refreshes the sidebar -- the new card appears under Command Center > roadmap/
7. The original comment is *not* deleted (it may still be relevant for the current file)

---

## Configuration

| Setting | Value | Location |
|---------|-------|----------|
| Max comment length | 5000 characters | Client-side validation |
| Storage format | `.md.comments.json` | Sibling to markdown file |
| Panel width | 400px | CSS |
| Badge visibility | Hidden when count is 0 | Client-side |

---

## Dependencies

- **TipTap** -- rich text editor framework
- **StarterKit** -- TipTap extension bundle (headings, lists, code, etc.)
- **fs.watch** -- file watchers include comment files for hot-reload

---

## Known Limitations

- Comment files are local-only (not synced across machines unless committed)
- No threading or reply chains -- comments are a flat list
- 5000-character limit is enforced client-side only
- Rapid saves to comment files may trigger duplicate hot-reload events

---

## Related Features

- **Claude Integration** -- comments are the input for AI-assisted editing
- **Hot Reload** -- comment file changes trigger viewer refresh
- **Roadmap Cards** -- comments can be promoted to tracked feature requests
- **Error Dogwatch** -- comment API errors appear in the error panel
