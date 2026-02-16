Feature: Tab Navigation
  The Console provides three horizontal tabs -- Notes, Tutorial, and System --
  with persistent state and distinct layouts per tab.

  Background:
    Given the Console is loaded in the browser

  # --- Tab Definitions ---

  Scenario: Three tabs are displayed
    When the tab bar is rendered
    Then there are exactly 3 tab buttons
    And the Notes tab button displays a pencil icon
    And the Tutorial tab button displays a mortar board icon
    And the System tab button displays a gear icon

  Scenario: Tab bar layout
    When the tab bar is rendered
    Then the tab bar height is 60px
    And the tab buttons are arranged in a horizontal flex layout

  # --- Default State ---

  Scenario: Notes tab is active by default
    Given localStorage has no "console:activeTab" value
    When the Console loads
    Then the Notes tab button has the "active" class
    And the Notes tab content div has display flex
    And the Tutorial tab content div has display none
    And the System tab content div has display none

  # --- Tab Switching ---

  Scenario: Switch to Tutorial tab
    Given the Notes tab is currently active
    When the user clicks the Tutorial tab button
    Then TabManager.switchTab("tutorial") is called
    And the Notes tab button loses the "active" class
    And the Tutorial tab button gains the "active" class
    And the Notes tab content div has display none
    And the Tutorial tab content div has display flex

  Scenario: Switch to System tab
    Given the Notes tab is currently active
    When the user clicks the System tab button
    Then TabManager.switchTab("system") is called
    And the System tab button gains the "active" class
    And the System tab content div has display flex
    And the Notes tab content div has display none

  Scenario: Active tab underline indicator
    When a tab button has the "active" class
    Then a ::after pseudo-element renders an underline indicator on that button

  # --- Persistence ---

  Scenario: Active tab is saved to localStorage
    When TabManager.switchTab("system") is called
    Then localStorage key "console:activeTab" is set to "system"

  Scenario: Saved tab is restored on page load
    Given localStorage has "console:activeTab" set to "tutorial"
    When TabManager.init() runs
    Then the Tutorial tab is activated
    And the Tutorial tab content div has display flex

  Scenario: Invalid saved tab falls back to Notes
    Given localStorage has "console:activeTab" set to "nonexistent"
    When TabManager.init() runs
    Then the Notes tab is activated by default

  # --- Tab Content Visibility ---

  Scenario: Only one tab content is visible at a time
    When any tab is active
    Then exactly one .tab-content div has display flex
    And all other .tab-content divs have display none

  # --- Notes Tab Layout ---

  Scenario: Notes tab has 3-column layout
    When the Notes tab is active
    Then the sidebar column is 360px wide
    And the content column uses flex-grow
    And the outline column is 280px wide

  # --- Tutorial Tab Layout ---

  Scenario: Tutorial tab has 2-column layout
    When the Tutorial tab is active
    Then the sidebar column is 300px wide
    And the main content area uses flex-grow
    And the tutorial displays placeholder content with locked badges

  # --- System Tab Layout ---

  Scenario: System tab has 2-column layout
    When the System tab is active
    Then the settings sidebar is 320px wide
    And the command center main area uses flex-grow

  # --- Tab Initialization ---

  Scenario: TabManager.init() runs on page load
    When the Console page finishes loading
    Then TabManager.init() is called
    And it reads "console:activeTab" from localStorage
    And it activates the saved tab or defaults to Notes
