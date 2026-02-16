Feature: Recent Files Widget
  The Recent Files widget tracks the last five files the user viewed and
  provides quick-navigation links with relative timestamps.

  Background:
    Given the Console application is running
    And the Recent Files widget is loaded in the Notes tab

  # --- Empty State ---

  Scenario: No files viewed
    Given localStorage has no "recentFiles" entry
    When the widget renders
    Then the widget displays "No recent files yet"

  # --- File Tracking ---

  Scenario: Selecting a file adds it to recent files
    When the user selects file "docs/intro.md" with title "Introduction"
    Then the recent files list contains 1 entry
    And the first entry has path "docs/intro.md" and title "Introduction"

  Scenario: Most recent file appears first
    Given the user selects file "docs/a.md" with title "File A"
    When the user selects file "docs/b.md" with title "File B"
    Then the first entry has path "docs/b.md"
    And the second entry has path "docs/a.md"

  Scenario: Deduplication moves existing file to front
    Given the user selects file "docs/a.md" with title "File A"
    And the user selects file "docs/b.md" with title "File B"
    When the user selects file "docs/a.md" with title "File A"
    Then the recent files list contains 2 entries
    And the first entry has path "docs/a.md"
    And the second entry has path "docs/b.md"

  Scenario: Maximum of 5 entries
    Given the user has selected 5 different files
    When the user selects a 6th file "docs/new.md"
    Then the recent files list contains 5 entries
    And the first entry has path "docs/new.md"
    And the oldest file is no longer in the list

  # --- Persistence ---

  Scenario: Recent files persist across page loads
    Given the user selects file "docs/a.md" with title "File A"
    When the page is reloaded
    Then the recent files list contains 1 entry with path "docs/a.md"

  Scenario: localStorage key is "recentFiles"
    When the user selects any file
    Then localStorage key "recentFiles" contains a JSON array

  Scenario: localStorage read failure is handled gracefully
    Given localStorage.getItem throws an error
    When the widget loads
    Then the recent files list is empty
    And an error is logged via context.platform.error

  Scenario: localStorage write failure is handled gracefully
    Given localStorage.setItem throws an error
    When the user selects a file
    Then the file still appears in the in-memory recent files list
    And an error is logged to console.error

  # --- Time Formatting ---

  Scenario: File viewed less than 60 seconds ago
    Given a file was selected 30 seconds ago
    When the widget renders
    Then the time display shows "just now"

  Scenario: File viewed minutes ago
    Given a file was selected 5 minutes ago
    When the widget renders
    Then the time display shows "5m ago"

  Scenario: File viewed hours ago
    Given a file was selected 3 hours ago
    When the widget renders
    Then the time display shows "3h ago"

  Scenario: File viewed days ago
    Given a file was selected 2 days ago
    When the widget renders
    Then the time display shows "2d ago"

  # --- Click Navigation ---

  Scenario: Clicking a recent file navigates to it
    Given the recent files list contains "docs/a.md"
    When the user clicks the ".recent-file-item" element for "docs/a.md"
    Then the viewer loads file "docs/a.md"

  Scenario: Click uses event delegation on data-path attribute
    Given a recent file item has data-path="docs/a.md"
    When the user clicks anywhere on that item
    Then the click handler reads the data-path attribute
    And navigates to that file

  # --- Error Handling ---

  Scenario: Render failure shows error message
    Given an unexpected error occurs during render
    Then the widget displays "Failed to load recent files"
    And the error message is included in the output
