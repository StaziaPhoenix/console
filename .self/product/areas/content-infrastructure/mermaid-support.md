# Mermaid Diagram Support

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

Renders Mermaid diagrams inline within markdown files and as standalone `.mermaid` files. Diagrams are theme-aware and interactive, with pan/zoom controls for full-page diagram files.

---

## User Stories

- As a documentation author, I want to embed diagrams in markdown using fenced code blocks so I can keep diagrams close to the content they describe.
- As a systems architect, I want to view standalone `.mermaid` files with pan and zoom so I can explore large diagrams.
- As a user switching themes, I want diagrams to match the current color scheme automatically.

---

## Behavior

### Supported File Types

- **`.mermaid` files** -- auto-detected by the file server's `SUPPORTED_EXTENSIONS` list
- **Fenced code blocks** -- triple-backtick blocks with `mermaid` language identifier inside any `.md` file

### `.mermaid` File Handling

When a `.mermaid` file is loaded:

1. The server reads the raw file content
2. The filename is converted from kebab-case to Title Case (e.g., `system-overview.mermaid` becomes "System Overview")
3. Content is wrapped in a markdown structure: `# Title\n\n\`\`\`mermaid\n{content}\n\`\`\`\n`
4. The wrapped content is passed through `marked.js` like any markdown file

### Rendering Pipeline

After `marked.js` processes the markdown:

1. The client queries for `pre code.language-mermaid` elements
2. Each matched block's `textContent` is extracted
3. A `<div class="mermaid">` replaces the `<pre>` element, with a unique ID (`mermaid-{timestamp}-{index}`)
4. `mermaid.run({ querySelector: '.mermaid' })` is called to render all diagrams

### Full-Page Layout for `.mermaid` Files

- The content container receives a `.mermaid-file` class alongside `.prose`
- `.mermaid-file` removes `max-width` and sets `min-height: calc(100vh - 8rem)`
- The mermaid div inside gets `min-height: 60vh`, `display: flex`, and centering

### Pan/Zoom Controls

For `.mermaid` files only (not inline code blocks):

- `svg-pan-zoom` is initialized on the rendered SVG with `fit: true`, `center: true`, zoom range 0.1x to 10x
- A floating control bar is injected with four buttons:
  - **+** (Zoom In)
  - **-** (Zoom Out)
  - **Reset** (returns to default view)
  - **Fit** (fits diagram to screen)
- `zoomScaleSensitivity` is set to 0.3

### Theme Integration

Mermaid is initialized with `startOnLoad: false` and `theme: 'dark'`. Theme variables are derived from the active Console theme:

| Mermaid Variable | Source Theme Token |
|------------------|--------------------|
| `primaryColor` | `h1Color` |
| `primaryTextColor` | `bgPrimary` |
| `primaryBorderColor` | `h1Color` |
| `lineColor` | `accentLink` |
| `secondaryColor` | `accentLink` |
| `secondaryTextColor` | `bgPrimary` |
| `tertiaryColor` | `accentPrimary` |
| `tertiaryTextColor` | `bgPrimary` |
| `mainBkg` | `h2Color` |
| `secondBkg` | `h3Color` |
| `labelBackground` | `warningColor` |
| `noteBkgColor` | `accentPrimary` |
| `clusterBkg` | `rgba(212, 181, 247, 0.15)` (hardcoded) |
| `clusterBorder` | `accentPrimary` |
| `edgeLabelBackground` | `warningColor` |

---

## Configuration

No user-configurable settings. Theme colors are automatically derived from the active theme's JSON file.

---

## Dependencies

- **Mermaid v10** -- loaded as ESM from `cdn.jsdelivr.net/npm/mermaid@10/dist/mermaid.esm.min.mjs`
- **svg-pan-zoom v3.6.1** -- loaded from `cdn.jsdelivr.net/npm/svg-pan-zoom@3.6.1/dist/svg-pan-zoom.min.js`
- **marked.js** -- renders the markdown wrapper for `.mermaid` files
- **Theme system** -- provides color tokens for diagram theming

---

## Known Limitations

- Theme colors are set at page load; switching themes requires a full page reload for diagrams to update
- Pan/zoom is only available for standalone `.mermaid` files, not inline code blocks
- Very large diagrams may render slowly depending on complexity
- Mermaid v10 diagram types are supported; newer syntax from v11+ is not available
- `clusterBkg` uses a hardcoded RGBA value rather than a theme token

---

## Related Features

- *Hot Reload* -- saving a `.mermaid` file triggers hot reload, which re-renders the diagram
- *File Tree* -- `.mermaid` files appear alongside `.md` files in the sidebar
