# Widget Interface Specification

**Version**: 1.0.0
**Date**: 2026-02-14

---

## Overview

Widgets are self-contained UI components that compose tabs in console. Each widget follows a standard interface for plug-and-play modularity.

---

## File Structure

```
tabs/
└── my-tab/
    ├── tab.js              # Tab metadata + widget list
    └── widgets/
        ├── my-widget.js    # Widget implementation
        └── styles.css      # Optional widget styles
```

---

## Widget Module Interface

Each widget exports a default object with this structure:

```javascript
// tabs/my-tab/widgets/my-widget.js
export default {
  // === REQUIRED METADATA ===

  id: 'my-widget',
  // Unique identifier within tab (kebab-case)
  // Used in config: 'my-tab/my-widget'

  displayName: 'My Widget',
  // Human-readable name shown in UI

  version: '1.0.0',
  // Semantic version for conflict detection
  // Increment on changes: patch (bug fix), minor (feature), major (breaking)

  // === OPTIONAL METADATA ===

  description: 'Brief description of what this widget does',
  // Shown in widget gallery/docs

  author: 'Your Name',
  // Credit for community contributions

  // === RENDERING ===

  async render(context) {
    // Returns HTML string or throws error
    // context object described below
    return `<div class="widget">Widget content</div>`;
  },

  // === OPTIONAL CONFIGURATION ===

  configSchema: {
    // Declares widget-specific settings
    // User values stored in console.config.json
    refreshInterval: {
      type: 'number',
      default: 5000,
      description: 'Refresh interval in milliseconds'
    },
    showDetails: {
      type: 'boolean',
      default: true,
      description: 'Show detailed information'
    }
  },

  // === OPTIONAL LIFECYCLE HOOKS ===

  async onLoad(context) {
    // Called once when widget first loads
    // Use for initialization, data fetching
  },

  async onUnload() {
    // Called when widget is removed/hidden
    // Use for cleanup (close connections, clear timers)
  },

  async onConfigChange(newConfig, oldConfig) {
    // Called when widget config changes
    // Use to react to user settings updates
  }
};
```

---

## Context Object

The `context` object passed to render/lifecycle hooks contains:

```javascript
{
  // === ENVIRONMENT ===

  cwd: '/Users/name/project',
  // Current working directory (where console was launched)

  theme: {
    name: 'cyberpunk-pastel',
    colors: { /* theme color palette */ }
  },
  // Active theme for styling

  // === WIDGET STATE ===

  config: {
    refreshInterval: 5000,
    showDetails: true
    // Widget-specific config from console.config.json
  },

  widgetId: 'my-tab/my-widget',
  // Full widget identifier (tab/widget)

  // === PLATFORM APIs ===

  platform: {
    // File operations
    async readFile(path) { /* ... */ },
    async writeFile(path, content) { /* ... */ },
    async listFiles(pattern) { /* ... */ },

    // Shell operations
    async exec(command) { /* ... */ },

    // Git operations
    async gitStatus() { /* ... */ },
    async gitDiff(ref) { /* ... */ },

    // HTTP operations
    async fetch(url, options) { /* ... */ },

    // Logging
    log(message) { /* ... */ },
    error(message) { /* ... */ }
  }
}
```

---

## Tab Module Interface

Tabs register their widgets and provide metadata:

```javascript
// tabs/my-tab/tab.js
export default {
  id: 'my-tab',
  displayName: 'My Tab',
  icon: '🎯',
  description: 'Tab description',

  // List of widgets in this tab
  widgets: [
    { id: 'widget-1', file: './widgets/widget-1.js' },
    { id: 'widget-2', file: './widgets/widget-2.js' }
  ]
};
```

---

## Widget Lifecycle

1. **Discovery**: Console scans `tabs/*/tab.js` files
2. **Configuration**: Reads `console.config.json` for visibility/settings
3. **Loading**: For visible widgets, imports the module
4. **Initialization**: Calls `onLoad()` hook if present
5. **Rendering**: Calls `render()` to get HTML
6. **Display**: Injects HTML into DOM
7. **Updates**: Re-renders on events (config change, data update)
8. **Cleanup**: Calls `onUnload()` when hidden/removed

---

## Styling Guidelines

**CSS Scoping**: All widget styles should be scoped to prevent conflicts

```css
/* widgets/my-widget/styles.css */
.widget-my-widget {
  /* Widget-specific styles */
}

.widget-my-widget .title {
  /* Scoped to this widget */
}
```

**Theme Integration**: Use CSS variables from theme

```css
.widget-my-widget {
  background: var(--bg-secondary);
  color: var(--text-primary);
  border: 1px solid var(--bg-border);
}
```

**Common Patterns**: Platform provides utility classes

```css
.widget-card { /* Standard card style */ }
.widget-header { /* Standard header */ }
.widget-body { /* Standard body */ }
```

---

## Error Handling

**Widget Errors Should Not Crash Console**

```javascript
async render(context) {
  try {
    const data = await fetchData();
    return renderData(data);
  } catch (error) {
    // Return error UI, don't throw
    return `
      <div class="widget-error">
        <h3>Failed to load widget</h3>
        <p>${error.message}</p>
      </div>
    `;
  }
}
```

**Platform Catches Uncaught Errors**: If widget throws, platform displays fallback UI

---

## Testing Your Widget

**Manual Testing**:
1. Add widget to tab's widgets list
2. Set `visible: true` in console.config.json
3. Restart console
4. Check browser console for errors

**Validation Checklist**:
- ✅ Widget loads without errors
- ✅ Styles are scoped (no conflicts)
- ✅ Renders correctly in light/dark themes
- ✅ Config changes take effect
- ✅ Error states handled gracefully
- ✅ No memory leaks (cleanup in onUnload)

---

## Best Practices

1. **Keep widgets focused** - One widget, one responsibility
2. **Minimize dependencies** - Avoid external libraries when possible
3. **Performance matters** - Lazy-load data, don't block render
4. **Accessibility** - Semantic HTML, keyboard navigation, ARIA labels
5. **Mobile-friendly** - Responsive design, touch-friendly targets
6. **Document config** - Clear descriptions in configSchema
7. **Version carefully** - Follow semver, document breaking changes

---

## Examples

See existing widgets for reference:
- `tabs/notes/widgets/file-tree.js` - File system navigation
- `tabs/notes/widgets/markdown-renderer.js` - Content rendering
- `tabs/tutorial/widgets/lesson-viewer.js` - Simple content widget

---

## Related Documents

- `console/README.md` - Console usage documentation
- `console/.self/product/vision/console-platform.md` - Platform vision and architecture
- `console.config.json` - Configuration file format
