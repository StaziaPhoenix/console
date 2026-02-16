# Hot Reload

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

Automatically re-render the current markdown file in the browser when it is saved to disk, without requiring a manual page refresh. Comment files trigger their own reload event so the comment panel stays in sync.

## User Stories

- As a *writer*, I want saved changes to appear instantly in the viewer, so that I can iterate on content without switching windows to refresh.
- As a *reviewer*, I want comment changes to reload automatically, so that I see the latest feedback without refreshing the page.
- As a *developer*, I want new files to be watched immediately after creation, so that hot reload works for files added mid-session.

## Behavior

### SSE Connection

The client opens an `EventSource` to `GET /events`. The server responds with:

- `Content-Type: text/event-stream`
- `Cache-Control: no-cache`
- `Connection: keep-alive`

Each connected client is pushed into the `sseClients` array. When a client disconnects, it is removed from the array on the connection `close` event.

### File Watching

`setupWatchers()` calls `findMarkdownFiles()` to discover every `.md` and `.comments.json` file in the project. For each file, `fs.watch()` registers a change listener. Watchers are stored in a `Map` keyed by file path.

When `setupWatchers()` is called again (for example, after a roadmap card is created), it clears all existing watchers in the Map and rebuilds them from scratch.

### Markdown File Changes

When a `.md` file changes on disk, the server sends an SSE event to every client:

```json
{ "type": "reload", "file": "path/to/file.md" }
```

The client receives this event. If `data.file` matches `currentFile`, the client re-fetches the markdown content from the server and re-renders it in place. If the changed file is *not* the currently viewed file, the event is ignored for rendering purposes.

### Comments File Changes

When a `.md.comments.json` file changes on disk, the server sends:

```json
{ "type": "comments-reload", "file": "path/to/file.md" }
```

The client receives this and refreshes the comment panel if applicable.

### Status Indicator

After a successful reload, a "Reloaded" status indicator appears in the viewer. It fades out automatically after 1.5 seconds.

### Other SSE Event Types

The `/events` endpoint also carries these event types, used by other features:

| Event Type | Purpose |
|---|---|
| `claude-complete` | Claude CLI finished processing a comment |
| `claude-error` | Claude CLI encountered an error |
| `claude-question` | Claude is asking a follow-up question |
| `error-logged` | A server-side error was logged |

## Configuration

No user-facing configuration. File watching starts automatically when the server boots.

## Dependencies

- **Node.js `fs.watch()`** -- native file system watcher
- **`findMarkdownFiles()`** -- recursive file discovery function in `console.js`
- **SSE (`EventSource`)** -- built-in browser API, no library required

## Known Limitations

- `fs.watch()` behavior varies across operating systems (macOS uses `kqueue`, Linux uses `inotify`)
- Watching many files consumes file descriptors; large projects may hit OS limits
- Rapid consecutive saves can produce duplicate events -- no debounce is currently implemented
- Only files present at watcher setup time are watched; mid-session file creation requires an explicit `setupWatchers()` call (currently triggered by roadmap card creation)

## Related Features

- [Commenting & Claude Integration](commenting.md) -- comment file changes trigger `comments-reload` events
- [Error Dogwatch](error-dogwatch.md) -- uses the same SSE channel for `error-logged` events
