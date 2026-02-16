Feature: Mermaid Diagram Support
  The Console renders Mermaid diagrams from fenced code blocks in markdown
  files and from standalone .mermaid files, with theme-aware colors and
  pan/zoom controls.

  Background:
    Given the Console application is running
    And the Mermaid library is loaded from CDN

  # --- .mermaid File Detection ---

  Scenario: .mermaid files are listed in the sidebar
    Given a file "architecture.mermaid" exists in the content directory
    When the file tree loads
    Then "architecture.mermaid" appears in the sidebar

  Scenario: .mermaid file content is wrapped in markdown
    Given a file "flow.mermaid" with content:
      """
      graph TD
        A --> B
      """
    When the server reads the file
    Then the returned content is:
      """
      # Flow

      ```mermaid
      graph TD
        A --> B
      ```
      """

  Scenario: Kebab-case filename becomes Title Case heading
    Given a file "system-overview.mermaid" exists
    When the file is loaded
    Then the heading is "System Overview"

  # --- Inline Code Block Rendering ---

  Scenario: Mermaid code block in markdown is rendered as diagram
    Given a markdown file contains a fenced code block with language "mermaid"
    When the file is rendered
    Then the "pre code.language-mermaid" element is replaced with a "div.mermaid"
    And mermaid.run() is called with querySelector ".mermaid"

  Scenario: Multiple mermaid blocks in one file
    Given a markdown file contains 3 mermaid fenced code blocks
    When the file is rendered
    Then 3 "div.mermaid" elements are created
    And each has a unique ID in the format "mermaid-{timestamp}-{index}"
    And mermaid.run() is called once

  Scenario: No mermaid blocks present
    Given a markdown file contains no mermaid code blocks
    When the file is rendered
    Then mermaid.run() is not called

  # --- Full-Page Layout ---

  Scenario: .mermaid file gets full-page layout
    Given a ".mermaid" file is loaded
    When the content renders
    Then the prose container has class "mermaid-file"
    And max-width is removed
    And min-height is "calc(100vh - 8rem)"

  Scenario: Regular markdown file does not get mermaid layout
    Given a ".md" file is loaded
    When the content renders
    Then the prose container does not have class "mermaid-file"

  # --- Pan/Zoom Controls ---

  Scenario: Pan/zoom is initialized for .mermaid files
    Given a ".mermaid" file is loaded and rendered
    When the SVG is present in the DOM
    Then svg-pan-zoom is initialized with fit=true, center=true
    And zoom range is 0.1 to 10
    And zoomScaleSensitivity is 0.3

  Scenario: Pan/zoom control buttons are displayed
    Given a ".mermaid" file is loaded and rendered
    Then a floating control bar with class "diagram-controls" is visible
    And it contains a "+" button with title "Zoom In"
    And it contains a "-" button with title "Zoom Out"
    And it contains a "Reset" button with title "Reset View"
    And it contains a "Fit" button with title "Fit to Screen"

  Scenario: Zoom in button increases zoom
    Given pan/zoom is initialized on a .mermaid file
    When the user clicks the "+" button
    Then the zoom level increases

  Scenario: Zoom out button decreases zoom
    Given pan/zoom is initialized on a .mermaid file
    When the user clicks the "-" button
    Then the zoom level decreases

  Scenario: Reset button restores default view
    Given the user has zoomed and panned a diagram
    When the user clicks the "Reset" button
    Then the diagram returns to the default zoom and position

  Scenario: Fit button fits diagram to screen
    Given the user has zoomed into a diagram
    When the user clicks the "Fit" button
    Then the diagram fits within the viewport

  Scenario: Pan/zoom is not initialized for inline code blocks
    Given a ".md" file contains a mermaid code block
    When the file is rendered
    Then svg-pan-zoom is not initialized
    And no diagram-controls bar is added

  # --- Theme Integration ---

  Scenario: Mermaid uses theme colors
    Given the active theme has h1Color "#f0a0c0"
    And accentLink "#80d0c0"
    When mermaid.initialize() is called
    Then primaryColor is "#f0a0c0"
    And lineColor is "#80d0c0"

  Scenario: Mermaid is initialized with startOnLoad false
    When the page loads
    Then mermaid is initialized with startOnLoad=false
    And theme is set to "dark"
