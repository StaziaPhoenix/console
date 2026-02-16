Feature: Theme System
  The Console supports multiple color themes defined as JSON files.
  Themes inject CSS variables, persist across sessions, and apply
  to all UI components including widgets and Mermaid diagrams.

  Background:
    Given the Console server is running
    And the themes/ directory contains theme JSON files

  # --- Theme Schema ---

  Scenario: Valid theme file structure
    Given a theme JSON file exists in themes/
    Then it must contain "name" as a string
    And it must contain "description" as a string
    And it must contain "author" as a string
    And it must contain "colors" as an object with exactly 18 properties
    And colors must include bgPrimary, bgSecondary, bgTertiary, bgBorder
    And colors must include textPrimary, textSecondary, textTertiary
    And colors must include h1Color, h2Color, h3Color, h4Color
    And colors must include accentPrimary, accentSecondary, accentLink, accentCode
    And colors must include errorColor, successColor, warningColor

  # --- Available Themes ---

  Scenario Outline: Built-in themes are available
    Given the themes/ directory is populated
    Then a theme file for "<theme>" exists

    Examples:
      | theme            |
      | cyberpunk-pastel |
      | minimal-light    |
      | solarized-dark   |
      | high-contrast    |

  # --- CSS Variable Injection ---

  Scenario: Theme colors become CSS variables
    Given the active theme has bgPrimary set to "#1a1a2e"
    When the HTML page is rendered
    Then the :root element has CSS variable --bg-primary set to "#1a1a2e"

  Scenario: CamelCase to kebab-case conversion
    Given a theme color property "accentPrimary"
    When CSS variables are injected
    Then the property maps to "--accent-primary"

  Scenario: All 18 color properties are injected
    Given a valid theme is loaded
    When CSS variables are injected
    Then exactly 18 CSS custom properties are set on :root

  # --- Server-Side Loading ---

  Scenario: Load theme from environment variable
    Given CONSOLE_THEME is set to "solarized-dark"
    And no ?theme= URL parameter is present
    When loadTheme() is called
    Then the solarized-dark theme is loaded

  Scenario: Fall back to default theme
    Given CONSOLE_THEME is not set
    And no ?theme= URL parameter is present
    When loadTheme() is called
    Then the embedded cyberpunk-pastel theme is loaded

  # --- URL Parameter ---

  Scenario: URL parameter overrides environment variable
    Given CONSOLE_THEME is set to "minimal-light"
    When GET / is requested with ?theme=high-contrast
    Then the high-contrast theme is used for rendering

  # --- Theme Switching ---

  Scenario: Switch theme from System tab dropdown
    Given the user is on the System tab
    And the theme dropdown is visible
    When the user selects "solarized-dark" from the dropdown
    Then switchTheme("solarized-dark") is called
    And "solarized-dark" is stored in localStorage
    And the page reloads with ?theme=solarized-dark in the URL

  # --- Client-Side Redirect ---

  Scenario: localStorage theme matches URL theme
    Given localStorage has theme "minimal-light"
    And the URL contains ?theme=minimal-light
    When the page loads
    Then no redirect occurs

  Scenario: localStorage theme does not match URL theme
    Given localStorage has theme "high-contrast"
    And the URL contains ?theme=cyberpunk-pastel
    When the page loads
    Then the client redirects to the URL with ?theme=high-contrast

  Scenario: No localStorage theme set
    Given localStorage has no theme stored
    When the page loads
    Then no redirect occurs
    And the server-resolved theme is used

  # --- Theme Persistence ---

  Scenario: Theme preference persists across sessions
    Given the user switches to "solarized-dark"
    When the user closes and reopens the Console
    Then the client detects "solarized-dark" in localStorage
    And redirects to load the solarized-dark theme if needed

  # --- Mermaid Theming ---

  Scenario: Mermaid diagrams use theme colors
    Given the active theme has accentPrimary set to "#ff79c6"
    When a Mermaid diagram is rendered
    Then diagram colors are derived from the active theme
    And the diagram visually matches the surrounding UI

  # --- Error Cases ---

  Scenario: Requested theme file does not exist
    Given the URL contains ?theme=nonexistent
    When loadTheme() is called
    Then the server falls back to the CONSOLE_THEME env var or default

  Scenario: Theme file has missing color properties
    Given a theme JSON file exists but is missing "warningColor"
    When the theme is loaded
    Then the missing property may result in an undefined CSS variable
