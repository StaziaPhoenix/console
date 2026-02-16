# Claude Integration

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

The Claude integration turns comments into AI-assisted edits. You submit comments, Claude processes them as editing instructions, and you preview and apply the resulting changes -- all without leaving the viewer. Claude operates at the folder level, so a single submission can update multiple files.

---

## User Stories

- As an editor, I want to submit a comment to Claude and get suggested edits back.
- As a writer, I want to submit all comments at once for a comprehensive rewrite.
- As a reviewer, I want to preview a diff before applying Claude's changes.
- As a user, I want to continue a conversation with Claude when it asks a question.
- As a user, I want clear error messages when Claude encounters MFA or session issues.

---

## Behavior

### Submitting Comments to Claude

**Single comment:**

```
POST /api/submit-to-claude
Body: { path, commentId }
```

**All comments:**

```
POST /api/submit-to-claude
Body: { path }  (no commentId)
```

When `commentId` is omitted, all comments for the file are included in the prompt.

### Prompt Generation

`generateClaudePrompt()` builds a structured prompt containing:

1. The file path being edited
2. A numbered list of all comments (or the single specified comment)
3. Instructions telling Claude it may edit any `.md` file in the folder

The prompt is written to a temporary file at `/tmp/claude-review-*.md`.

### Execution

`spawnClaudeProcess()` runs the Claude CLI:

```
cat {promptPath} | otto agents claude --short-session -- --continue --permission-mode acceptEdits
```

**Key details:**
- **Working directory:** top-level folder of the file (enables folder-wide editing)
- **Environment:** the `CLAUDECODE` env var is deleted to allow nested sessions
- **Session persistence:** `--continue` flag maintains conversation context
- **Permissions:** `--permission-mode acceptEdits` grants file write access

### Folder-wide Change Detection

Before spawning Claude:
1. `snapshotFolderMtimes(folder)` captures all `.md` file mtimes recursively

After Claude exits:
2. `detectChangedFiles(beforeSnapshot, folder)` compares snapshots
3. Returns an array of changed or newly created file paths

### SSE Events

The server sends one of three SSE events after Claude completes:

| Event | Condition | Payload |
|-------|-----------|---------|
| `claude-complete` | Files changed | `{ changedFiles: [...], changedCount: N }` |
| `claude-question` | No files changed | (Claude asked a question instead of editing) |
| `claude-error` | Process failed | `{ errorType: "mfa_expired" \| "session_conflict" \| "claude_not_found" }` |

When `claude-complete` fires:
- Submitted comments are cleared
- The sidebar refreshes (Claude may have created new files)
- Content and comments reload only if the currently viewed file was among those changed

### Continuing a Conversation

When Claude asks a question instead of making edits:

```
POST /api/continue-claude
Body: { filePath, message }
```

- The user's response is sent back to the running Claude session
- Conversation history is appended to `.claude-conversation.txt` in the folder
- The same change-detection flow runs again after Claude responds

### Preview Changes

```
POST /api/preview-changes
```

Generates a **line-by-line diff** between the original file content and Claude's proposed changes. The diff is displayed in a modal for review before applying.

### Apply Changes

```
POST /api/apply-changes
```

Applies Claude's proposed changes to disk:

1. **Backup** -- creates `.md.backup` of the original file
2. **Atomic write** -- writes to a temp file, then renames it over the original
3. **Clear comments** -- removes all comments for the file (the feedback has been addressed)
4. **Hot reload** -- file watcher detects the change and triggers a viewer refresh

### Prompt Cleanup

The temporary prompt file (`/tmp/claude-review-*.md`) is deleted after Claude completes, regardless of success or failure.

### Error Handling

**MFA expired:** Claude CLI requires re-authentication. The viewer shows a persistent modal with instructions to run `otto agents claude` in a terminal to refresh the session.

**Session conflict:** Another Claude session is already running. The user is informed and asked to wait or terminate the other session.

**Claude not found:** The `claude` CLI is not installed or not in the PATH. The error dogwatch panel displays the issue.

All errors are logged to the error dogwatch via `logError()` and broadcast as `error-logged` SSE events.

---

## Configuration

| Setting | Value | Notes |
|---------|-------|-------|
| Permission mode | `acceptEdits` | Claude can write files without confirmation |
| Session mode | `--continue` | Maintains conversation context |
| Working directory | Top-level folder of the file | Enables folder-wide editing |
| Prompt location | `/tmp/claude-review-*.md` | Temporary, cleaned up after use |
| Conversation log | `.claude-conversation.txt` | Per-folder, appended on each exchange |
| Backup format | `.md.backup` | Created before every apply |

---

## Dependencies

- **otto agents claude** -- the Claude CLI invoked via `--short-session`
- **Commenting System** -- provides the comments that become Claude's instructions
- **Hot Reload** -- triggers viewer refresh after changes are applied
- **Error Dogwatch** -- displays Claude-related errors in the sidebar
- **SSE** -- delivers real-time status updates to the client

---

## Known Limitations

- Only one Claude session can run at a time per viewer instance
- MFA expiration requires manual re-authentication in a terminal
- The `--continue` flag ties conversations to the folder, not the file
- Large folders may slow down `snapshotFolderMtimes()` due to recursive walks
- Conversation logs (`.claude-conversation.txt`) grow indefinitely

---

## Related Features

- **Commenting System** -- comments are the input for Claude submissions
- **Hot Reload** -- triggers after Claude applies changes
- **Roadmap Cards** -- comments can be promoted instead of submitted to Claude
- **Error Dogwatch** -- surfaces Claude CLI errors in real-time
