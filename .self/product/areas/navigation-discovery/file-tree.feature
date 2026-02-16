Feature: File Tree Navigation
  The sidebar file tree provides hierarchical navigation for all markdown
  and mermaid documents, with search, Command Center separation, and
  persistent last-viewed-file memory.

  # --- Discovery ---

  Scenario: Discover markdown files recursively
    Given the ROOT_DIR contains nested folders with ".md" files
    When findMarkdownFiles() scans the directory
    Then it returns a flat array of { path, title } objects for each ".md" file

  Scenario: Discover mermaid files recursively
    Given the ROOT_DIR contains ".mermaid" files
    When findMarkdownFiles() scans the directory
    Then it includes ".mermaid" files in the results

  Scenario: Skip dotfile directories
    Given the ROOT_DIR contains a folder named ".hidden"
    When findMarkdownFiles() scans the directory
    Then files inside ".hidden" are not included

  Scenario: Skip node_modules directory
    Given the ROOT_DIR contains a "node_modules" folder
    When findMarkdownFiles() scans the directory
    Then files inside "node_modules" are not included

  # --- Title Extraction ---

  Scenario: Extract title from H1 heading in a markdown file
    Given a markdown file contains "# My Document Title" as its first H1
    When extractTitle() processes the file
    Then the title is "My Document Title"

  Scenario: Fall back to filename when no H1 exists in markdown
    Given a markdown file named "meeting-notes.md" has no H1 heading
    When extractTitle() processes the file
    Then the title is the raw filename "meeting-notes.md"

  Scenario: Convert kebab-case filename to Title Case for mermaid files
    Given a mermaid file named "system-architecture.mermaid"
    When extractTitle() processes the file
    Then the title is "System Architecture"

  # --- Tree Rendering ---

  Scenario: Top-level folders are expanded by default
    Given the file tree contains a top-level folder "ai_enablement"
    When the tree is rendered
    Then the "ai_enablement" folder is expanded

  Scenario: Nested folders are collapsed by default
    Given the file tree contains "ai_enablement/research/q1"
    When the tree is rendered
    Then the "research" folder inside "ai_enablement" is collapsed
    And the "q1" folder inside "research" is collapsed

  Scenario: Toggle folder expand and collapse
    Given a collapsed folder "research" is visible in the sidebar
    When the user clicks the folder label
    Then the folder expands to show its contents
    When the user clicks the folder label again
    Then the folder collapses to hide its contents

  # --- Command Center Split ---

  Scenario: .self/ folders excluded from file tree
    Given files exist under ".self/product/"
    And the file list includes files under "ai_enablement/"
    When the tree is rendered
    Then ".self/" folders do not appear in the tree
    And only user content is visible in the file tree

  Scenario: Console metadata hidden like .git/
    Given a file exists at ".self/product/prd.md"
    When the file discovery runs
    Then the file is excluded from results
    And Console documentation is accessed via System Tab instead

  # --- Sidebar Search ---

  Scenario: Focus search with keyboard shortcut
    Given the sidebar search input is not focused
    When the user presses "/"
    Then the search input receives focus

  Scenario: Filter files by display name
    Given the file tree contains a file titled "AI Enablement Goals"
    When the user types "enablement" in the search input
    Then the file "AI Enablement Goals" is visible
    And files that do not match are hidden

  Scenario: Filter files by file path
    Given the file tree contains a file at "ai_enablement/research/dev-env.md"
    When the user types "research" in the search input
    Then the file at "ai_enablement/research/dev-env.md" is visible

  Scenario: Clear search with Escape
    Given the search input contains "enablement" and results are filtered
    When the user presses Escape
    Then the search input is cleared
    And the search input loses focus
    And all files are visible again

  # --- File Navigation ---

  Scenario: Click a file to load it
    Given the file tree is rendered with multiple files
    When the user clicks a file entry
    Then loadFile() is called for that file
    And the file becomes the currentFile

  Scenario: Active file is highlighted
    Given a file is loaded as currentFile
    When the tree is rendered
    Then the corresponding file entry has the "active" class
    And a pink border-left indicator is visible

  # --- Persistence ---

  Scenario: Save last viewed file to localStorage
    Given the user clicks a file in the tree
    When the file loads successfully
    Then the file path is saved to localStorage under "lastViewedFile"

  Scenario: Restore last viewed file on page load
    Given localStorage contains a "lastViewedFile" value
    When the page loads
    Then the stored file is loaded automatically

  Scenario: Default to first regular file when no last viewed file exists
    Given localStorage does not contain "lastViewedFile"
    And regular (non-Command-Center) files exist
    When the page loads
    Then the first regular file is loaded

  Scenario: Default to first file overall when no regular files exist
    Given localStorage does not contain "lastViewedFile"
    And only Command Center files exist
    When the page loads
    Then the first file overall is loaded
