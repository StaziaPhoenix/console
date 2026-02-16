# Outline Panel

**Status:** Shipped
**Version:** 1.0.0
**Last Updated:** 2026-02-15

---

## Purpose

Display a right-side table of contents generated from the current document's headings. The panel tracks scroll position to highlight the active section and provides click-to-scroll navigation. It hides automatically when a document has no headings.

## User Stories

- As a user, I want to see a table of contents so I can understand a document's structure at a glance.
- As a user, I want to click an outline item to jump to that section so I can navigate long documents quickly.
- As a user, I want the outline to highlight my current section as I scroll so I always know where I am.
- As a user, I want the outline panel to hide when a document has no headings so screen space is not wasted.

## Behavior

### Outline Generation -- `buildOutline()`

Triggered after a document is rendered into `.prose`:

1. Finds all `h1` through `h4` elements within `.prose`
2. For headings that lack an `id` attribute, generates one in the format:
   `heading-{slugified-text}-{index}` (truncated to 50 characters max)
3. Builds an outline list as `<ul class="outline-list">` containing `<li class="outline-item">` entries
4. Each item is a clickable link to the corresponding heading

### Indentation by Heading Level

Outline items are indented based on heading depth:

| Level | Class     | Left Padding | Font/Opacity Adjustment |
|-------|-----------|-------------|-------------------------|
| H1    | *(none)*  | 0           | Default                 |
| H2    | `level-2` | 0.5rem      | Default                 |
| H3    | `level-3` | 1.5rem      | Default                 |
| H4    | `level-4` | 2.5rem      | 0.8x font size, 0.8 opacity |

### Click Navigation

Clicking an outline item:
- Performs a smooth scroll to the target heading
- Applies a 100px offset from the top of the viewport (to account for sticky headers or visual padding)

### Scroll Spy -- `updateActiveHeading()`

A scroll event listener on the content container tracks the user's position:
1. On each scroll event, iterates through all tracked headings
2. Finds the last heading whose top edge is above `scrollPosition + 150px`
3. Adds the `active` class to the corresponding outline item
4. Removes `active` from all other outline items

### Conditional Visibility

The outline panel visibility is tied to whether headings exist:

- **Headings found:** `document.body` receives the `has-outline` class. This adjusts the main content area's `margin-right` by `280px` to make room for the panel.
- **No headings found:** The `has-outline` class is removed. A "No headings" message is shown in the panel area (or the panel is hidden entirely). Content expands to fill the available width.

## Configuration

- Scroll offset: `100px` (for click-to-scroll positioning)
- Scroll spy threshold: `150px` (for determining the "current" heading)
- Panel width impact: `280px` added to content `margin-right` when visible

## Dependencies

- `.prose` container -- headings are read from the rendered document inside this element
- `loadFile()` -- calls `buildOutline()` after rendering a new document
- Content scroll container -- the scroll event listener is attached to this element

## Known Limitations

- Headings deeper than `h4` are not included in the outline
- The scroll spy uses a fixed 150px threshold, which may not be ideal for all viewport sizes
- Generated heading IDs may collide if two headings have identical slugified text (the index suffix mitigates this but edge cases are possible)
- Rapid scrolling may cause the active heading highlight to lag slightly behind the actual position

## Related Features

- *File Tree Navigation* -- loads the document whose outline is generated
- *Hot Reload* -- triggers `buildOutline()` again when the current file changes on disk
