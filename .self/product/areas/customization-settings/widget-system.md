# Widget System

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

The widget system provides a modular, extensible way to add interactive components to any tab in the Console. Widgets are self-contained ES6 modules that follow a standard interface, support lifecycle hooks, and communicate through a pub/sub event system. Each widget runs in a sandboxed context with controlled access to the filesystem.

---

## User Stories

- As a developer, I can create a new widget by exporting a standard interface from a JS module, and the Console discovers and loads it automatically.
- As a user, I can show or hide widgets per tab through `console.config.json` without touching code.
- As a widget author, I can subscribe to events from other widgets and respond to user interactions through a shared event bus.
- As a user, I see a clear error message if a widget fails to load, instead of a broken layout.

---

## Behavior

### Widget Interface

Every widget module must export an object matching this shape:

```js
{
  id,            // unique string identifier
  displayName,   // human-readable name shown in UI
  version,       // semver string
  description,   // short description of what the widget does
  onLoad(context),    // called after import, setup logic
  onUnload(context),  // called before removal, cleanup logic
  render(context),    // returns HTML string for the widget body
  configSchema        // optional schema for widget-specific settings
}
```

### Widget Loading

`WidgetLoader.loadWidget(widgetId, tabId)` dynamically imports the widget module from:

```
/tabs/{tabId}/widgets/{widgetName}.js
```

After import, the loader calls `onLoad(context)` with the widget's context object. If the import or `onLoad` throws, the widget slot renders an error div with the failure message.

### Widget Context

Widgets receive a context object with two layers:

**Client-side context** passed to `onLoad`, `onUnload`, and `render`:

| Property | Type | Purpose |
|----------|------|---------|
| `cwd` | string | Current working directory |
| `theme` | object | Active theme colors |
| `widgetId` | string | This widget's ID |
| `platform.listFiles` | function | List files in a directory |
| `platform.readFile` | function | Read a file's contents |
| `platform.log` | function | Log to console |
| `platform.error` | function | Log errors |
| `on` | function | Subscribe to events |
| `emit` | function | Publish events |
| `refresh` | function | Re-render the widget |

**Server-side context** created by `createWidgetContext()`:

- `readFile()` is sandboxed -- it validates that the requested path falls within `ROOT_DIR` before reading. Paths that escape the root are rejected.

### Widget Events (WidgetEvents)

A pub/sub system scoped by widget ID:

- `on(eventName, widgetId, callback)` -- subscribe to an event, tagged by widget ID for cleanup
- `emit(eventName, data)` -- broadcast an event to all subscribers
- `off(eventName, widgetId)` -- remove all listeners for a given widget and event

When a widget is unloaded, all its event subscriptions are cleaned up automatically.

### Widget Discovery

`GET /api/widgets` does two things:

1. Reads `console.config.json` for widget configuration
2. Scans the `tabs/` directory for available widget modules

The response merges discovered widgets with their config entries.

### Lifecycle

1. **Load** -- module imported, `onLoad(context)` called, `render(context)` called to produce HTML
2. **Active** -- widget responds to events, user interactions handled via document-level event delegation
3. **Unload** -- `onUnload(context)` called, event listeners removed, DOM cleaned up

### Event Delegation

Widget interactions (like clicking a `recent-file-item`) are handled through a document-level click handler rather than per-element listeners. This keeps widget HTML declarative and avoids stale references after re-renders.

### Error Handling

If a widget fails at any lifecycle stage (import, `onLoad`, or `render`), the widget slot displays:

```html
<div class="widget-error">{error message}</div>
```

The rest of the tab continues to function normally.

---

## Configuration

Widget visibility and settings are managed in `console.config.json`:

```json
{
  "widgets": {
    "tab/widget": {
      "visible": true,
      "personalized": false,
      "config": {}
    }
  }
}
```

| Field | Type | Purpose |
|-------|------|---------|
| `visible` | boolean | Whether the widget renders in its tab |
| `personalized` | boolean | Whether the widget has user-specific state |
| `config` | object | Widget-specific settings matching `configSchema` |

---

## Dependencies

- ES6 dynamic `import()` support in the browser
- `console.config.json` at the project root
- Widget modules placed in `/tabs/{tabId}/widgets/`

---

## Known Limitations

- Widgets cannot load third-party dependencies -- they must be self-contained or use globally available libraries.
- Server-side `readFile` sandboxing uses path prefix checking, which may not handle all symlink edge cases.
- No hot reload for widget code changes -- the page must be refreshed to pick up updated widget modules.

---

## Related Features

- **Theme System** -- widgets receive the active theme in their context and should use CSS variables for styling
- **Tab Navigation** -- widgets are scoped to tabs and loaded/unloaded on tab switch
