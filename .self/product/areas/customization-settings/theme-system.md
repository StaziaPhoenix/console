# Theme System

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

The theme system gives the Console a consistent, customizable color scheme driven by JSON theme files. Themes define 18 color properties that map to CSS variables, enabling every part of the UI -- including widgets and Mermaid diagrams -- to respond to theme changes without per-component styling logic.

---

## User Stories

- As a user, I can switch themes from a dropdown in the System tab and see the change immediately.
- As a user, my theme preference persists across sessions via localStorage.
- As a developer, I can create a new theme by adding a JSON file to the `themes/` directory with the required color properties.
- As a widget author, I can use CSS variables from the active theme without knowing which theme is selected.

---

## Behavior

### Available Themes

Four built-in themes ship in the `themes/` directory:

| Theme | Description |
|-------|-------------|
| `cyberpunk-pastel` | Default. Soft, creamy colors with a dark background. |
| `minimal-light` | Clean light theme with high readability. |
| `solarized-dark` | Classic Solarized palette, dark variant. |
| `high-contrast` | Maximum contrast for accessibility. |

### Theme Schema

Each theme JSON file follows this structure:

```json
{
  "name": "theme-name",
  "description": "Human-readable description",
  "author": "Author name",
  "colors": {
    "bgPrimary": "#...",
    "bgSecondary": "#...",
    "bgTertiary": "#...",
    "bgBorder": "#...",
    "textPrimary": "#...",
    "textSecondary": "#...",
    "textTertiary": "#...",
    "h1Color": "#...",
    "h2Color": "#...",
    "h3Color": "#...",
    "h4Color": "#...",
    "accentPrimary": "#...",
    "accentSecondary": "#...",
    "accentLink": "#...",
    "accentCode": "#...",
    "errorColor": "#...",
    "successColor": "#...",
    "warningColor": "#..."
  }
}
```

All 18 color properties are required.

### CSS Variable Injection

Theme colors are converted from camelCase to kebab-case and injected as CSS custom properties on `:root`:

| JSON Property | CSS Variable |
|---------------|-------------|
| `bgPrimary` | `--bg-primary` |
| `bgSecondary` | `--bg-secondary` |
| `bgTertiary` | `--bg-tertiary` |
| `bgBorder` | `--bg-border` |
| `textPrimary` | `--text-primary` |
| `textSecondary` | `--text-secondary` |
| `textTertiary` | `--text-tertiary` |
| `h1Color` | `--h1-color` |
| `h2Color` | `--h2-color` |
| `h3Color` | `--h3-color` |
| `h4Color` | `--h4-color` |
| `accentPrimary` | `--accent-primary` |
| `accentSecondary` | `--accent-secondary` |
| `accentLink` | `--accent-link` |
| `accentCode` | `--accent-code` |
| `errorColor` | `--error-color` |
| `successColor` | `--success-color` |
| `warningColor` | `--warning-color` |

All CSS in the Console references these variables rather than hard-coded colors.

### Server-Side Loading

`loadTheme()` resolves the active theme in this order:

1. Read the `CONSOLE_THEME` environment variable
2. If not set, fall back to the embedded `cyberpunk-pastel` theme

The resolved theme colors are injected into the HTML response as inline CSS variables.

### Theme Switching

1. The System tab renders a theme dropdown populated with available themes.
2. User selects a theme, which calls `switchTheme(name)`.
3. `switchTheme` stores the theme name in `localStorage` and reloads the page with `?theme=name` as a URL parameter.
4. On page load, `GET /` reads the `?theme=` URL parameter. If present, it loads that theme. Otherwise it falls back to the `CONSOLE_THEME` env var, then to the default.

### Client-Side Redirect

On page load, the client checks if the theme stored in `localStorage` matches the theme in the current URL. If they differ, the client immediately redirects to the URL with the correct `?theme=` parameter. This prevents a flash of the wrong theme.

### Mermaid Diagram Theming

Mermaid diagram colors are derived from the active theme's color properties, so diagrams match the surrounding UI regardless of which theme is active.

---

## Configuration

| Method | Priority | Example |
|--------|----------|---------|
| URL parameter | Highest | `?theme=solarized-dark` |
| localStorage | Persistent | Set by `switchTheme()` |
| Environment variable | Server default | `CONSOLE_THEME=minimal-light` |
| Hard-coded fallback | Lowest | `cyberpunk-pastel` |

---

## Dependencies

- Theme JSON files in the `themes/` directory
- CSS throughout the application must use `var(--property-name)` instead of literal colors

---

## Known Limitations

- Theme switching requires a full page reload. There is no live swap without refresh.
- The client-side redirect to match localStorage can cause a visible navigation if the server and client disagree on the active theme.
- Adding a new theme requires creating a JSON file with all 18 color properties -- there is no partial theme or inheritance mechanism.

---

## Related Features

- **Widget System** -- widgets receive the active theme in their context and should style using CSS variables
- **Tab Navigation** -- the System tab contains the theme switcher dropdown
