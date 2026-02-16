# Tab Navigation

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

Tab navigation splits the Console into three distinct workspaces -- Notes, Tutorial, and System -- each with its own layout and purpose. Tabs persist across sessions and provide the structural backbone for organizing widgets and content.

---

## User Stories

- As a user, I see three tabs at the top of the Console and can switch between them with a single click.
- As a user, my last active tab is remembered when I reopen the Console.
- As a developer, I can add widgets to a specific tab without affecting the others.
- As a new user, the Notes tab is active by default so I can start reading immediately.

---

## Behavior

### Tab Definitions

| Tab | Icon | Default | Purpose |
|-----|------|---------|---------|
| Notes | pencil | Active | Browse and read markdown documents |
| Tutorial | mortar board | Inactive | Learning content with progression badges |
| System | gear | Inactive | Settings, theme switcher, command center |

### Tab Bar Layout

- Fixed height: 60px
- Horizontal flex layout
- Tab buttons arranged in a row
- Active tab has an underline indicator rendered via `::after` pseudo-element
- Active tab button receives the `active` class

### TabManager

`TabManager.init()` runs on page load:

1. Checks `localStorage` for `console:activeTab`
2. If a saved tab exists, switches to it
3. If no saved tab, defaults to Notes

`TabManager.switchTab(tabId)`:

1. Removes `active` class from all tab buttons and content divs
2. Adds `active` class to the selected tab button and its content div
3. Saves `tabId` to `localStorage` as `console:activeTab`

### Content Visibility

Each tab has a `.tab-content` div. Visibility is toggled by class:

- Active tab: `display: flex`
- Inactive tabs: `display: none`

Only one tab content div is visible at a time.

### Tab Layouts

**Notes** -- 3-column layout:
- Sidebar: 360px fixed width (file tree)
- Content: flex-grow (markdown rendering area)
- Outline: 280px fixed width (heading TOC)

**Tutorial** -- 2-column layout:
- Sidebar: 300px fixed width (lesson navigation)
- Main: flex-grow (tutorial content with locked achievement badges as placeholder)

**System** -- 2-column layout:
- Settings sidebar: 320px fixed width (theme switcher, preferences)
- Command center: flex-grow (main settings area)

### Persistence

Every call to `switchTab()` writes the tab ID to `localStorage` under the key `console:activeTab`. On next page load, `TabManager.init()` reads this value and restores the tab.

---

## Configuration

| Setting | Storage | Key | Default |
|---------|---------|-----|---------|
| Active tab | localStorage | `console:activeTab` | Notes |

No server-side configuration is required. Tab state is entirely client-side.

---

## Dependencies

- CSS for tab bar layout and active state styling
- localStorage for persistence
- Widget system for loading tab-specific widgets

---

## Known Limitations

- Tab content is always in the DOM, even when hidden. Inactive tabs are hidden with `display: none` rather than unmounted.
- Tutorial content is placeholder only -- locked badges indicate future content.
- No keyboard shortcut for switching tabs.
- No animation on tab transitions.

---

## Related Features

- **Widget System** -- widgets are scoped to tabs and loaded/unloaded based on which tab is active
- **Theme System** -- the System tab contains the theme switcher dropdown
- **File Tree** -- renders inside the Notes tab sidebar
- **Hot Reload** -- operates within the Notes tab content area
