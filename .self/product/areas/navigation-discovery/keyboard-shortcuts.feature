Feature: Keyboard Shortcuts
  The Console provides keyboard shortcuts for navigation, commenting,
  and modal management. Shortcuts are context-aware and respect input
  focus state.

  Background:
    Given the Console application is running
    And a document is loaded in the viewer

  # --- Input Guards ---

  Scenario: Shortcuts are disabled when typing in an input
    Given the user has focused an INPUT element
    When the user presses "j"
    Then no file navigation occurs

  Scenario: Shortcuts are disabled when typing in a textarea
    Given the user has focused a TEXTAREA element
    When the user presses "c"
    Then the comment panel does not toggle

  Scenario: Escape works inside inputs
    Given the user has focused the sidebar search input
    When the user presses "Escape"
    Then the search input is cleared
    And the search input is blurred

  Scenario: Shortcuts are disabled when Ctrl is held
    Given no input is focused
    When the user presses Ctrl+J
    Then no file navigation occurs

  Scenario: Shortcuts are disabled when Meta is held
    Given no input is focused
    When the user presses Meta+K
    Then no file navigation occurs

  # --- Help Modal (?) ---

  Scenario: Toggle shortcuts modal with ?
    Given the shortcuts modal is closed
    When the user presses "?"
    Then the shortcuts modal is shown with class "show"
    And it displays sections for Navigation, Comments, and General

  Scenario: Close shortcuts modal with ?
    Given the shortcuts modal is open
    When the user presses "?"
    Then the shortcuts modal is hidden

  Scenario: Close shortcuts modal with Escape
    Given the shortcuts modal is open
    When the user presses "Escape"
    Then the shortcuts modal is hidden

  Scenario: Close shortcuts modal with Close button
    Given the shortcuts modal is open
    When the user clicks the "Close" button inside the modal
    Then the shortcuts modal is hidden

  # --- Search Focus (/) ---

  Scenario: Focus sidebar search with /
    Given the sidebar search is not focused
    When the user presses "/"
    Then the sidebar search input is focused
    And the "/" character is not typed into the input

  # --- File Navigation (J/K) ---

  Scenario: J navigates to next visible file
    Given the visible files are ["a.md", "b.md", "c.md"]
    And the current file is "a.md"
    When the user presses "j"
    Then the viewer loads "b.md"

  Scenario: K navigates to previous visible file
    Given the visible files are ["a.md", "b.md", "c.md"]
    And the current file is "c.md"
    When the user presses "k"
    Then the viewer loads "b.md"

  Scenario: J at last file is a no-op
    Given the visible files are ["a.md", "b.md"]
    And the current file is "b.md"
    When the user presses "j"
    Then the current file remains "b.md"

  Scenario: K at first file is a no-op
    Given the visible files are ["a.md", "b.md"]
    And the current file is "a.md"
    When the user presses "k"
    Then the current file remains "a.md"

  Scenario: Navigation skips hidden files
    Given files "a.md" and "c.md" are visible
    And file "b.md" is hidden by a collapsed folder
    And the current file is "a.md"
    When the user presses "j"
    Then the viewer loads "c.md"

  Scenario: Navigation respects search filtering
    Given the user has typed a filter in the sidebar search
    And only "matching.md" is visible
    When the user presses "j"
    Then no navigation occurs because there is no next file

  Scenario: Visibility uses offsetParent check
    Given a .tree-file element has offsetParent === null
    Then that file is excluded from getVisibleFilePaths()

  # --- Comment Panel (C) ---

  Scenario: Toggle comment panel open with C
    Given the comment panel is closed
    And no text is selected
    When the user presses "c"
    Then the comment panel opens

  Scenario: Toggle comment panel closed with C
    Given the comment panel is open
    And no text is selected
    When the user presses "c"
    Then the comment panel closes

  Scenario: C with selected text opens panel with quote
    Given the user has selected the text "important concept"
    When the user presses "c"
    Then the comment panel opens
    And the comment editor contains 'Re: "important concept"'
    And the editor is focused

  Scenario: C with long selected text truncates at 200 characters
    Given the user has selected text that is 250 characters long
    When the user presses "c"
    Then the quoted text is truncated to 200 characters followed by "..."

  Scenario: Editor focus after C with selection has 100ms delay
    Given the user has selected text
    When the user presses "c"
    Then the panel opens immediately
    And the editor is focused after a 100ms timeout

  # --- Comment Submit (Cmd+Enter) ---

  Scenario: Cmd+Enter submits comment on macOS
    Given the comment textarea is focused
    And the user has typed a comment
    When the user presses Cmd+Enter
    Then the add-comment button is clicked

  Scenario: Ctrl+Enter submits comment on Windows/Linux
    Given the comment textarea is focused
    And the user has typed a comment
    When the user presses Ctrl+Enter
    Then the add-comment button is clicked

  Scenario: Enter without modifier does not submit
    Given the comment textarea is focused
    When the user presses Enter without Ctrl or Meta
    Then a newline is inserted
    And the comment is not submitted

  # --- Escape ---

  Scenario: Escape closes all modals and panels
    Given the comment panel is open
    And the shortcuts modal is open
    When the user presses "Escape"
    Then the comment panel closes
    And the shortcuts modal closes
    And the prompt modal closes
    And the preview modal closes
    And the claude response modal closes

  Scenario: Escape clears and blurs sidebar search
    Given the sidebar search is focused with value "test"
    When the user presses "Escape"
    Then the search value is ""
    And an input event is dispatched to reset filtering
    And the search input loses focus
