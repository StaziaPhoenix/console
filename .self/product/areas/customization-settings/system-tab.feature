Feature: System Tab
  A 3-panel documentation hub that provides access to Command Center specs,
  Gherkin test scenarios, and comment-based Claude integration.

  Background:
    Given the console is running
    And the user has switched to the System tab
    And SystemTab has initialized

  # --- Navigation & Doc Loading ---

  Scenario: User navigates to Overview (PRD)
    Given the Documentation accordion is expanded
    When the user clicks "Overview (PRD)"
    Then the center panel loads ".self/product/prd.md"
    And the doc title shows "prd.md"
    And the outline panel populates with headings from the PRD
    And the Spec/Test toggle is hidden
    And the comment FAB becomes visible

  Scenario: User navigates to a feature spec
    Given the Documentation accordion is expanded
    And the Features folder is expanded
    When the user clicks "Hot Reload"
    Then the center panel loads ".self/product/features/hot-reload.md"
    And the doc title shows "features/hot-reload.md"
    And the outline panel populates with headings
    And the Spec/Test toggle becomes visible
    And the "Spec" tab is selected
    And the comment FAB becomes visible

  Scenario: User toggles to Test Scenarios view
    Given the user is viewing "Hot Reload" spec
    And the Spec/Test toggle is visible
    When the user clicks "Test Scenarios"
    Then the center panel loads ".self/product/features/hot-reload.feature"
    And the doc title shows "features/hot-reload.feature"
    And Gherkin cards render with colored keywords
    And the outline panel shows "No outline available"
    And the "Test Scenarios" tab is selected

  # --- Accordion Behavior ---

  Scenario: User toggles between accordion sections
    Given the Documentation accordion is expanded
    When the user clicks "System Health"
    Then the System Health section expands
    And the Documentation section collapses
    And localStorage saves "system:accordion" as "health"

  Scenario: User reopens the System tab with saved accordion state
    Given localStorage has "system:accordion" set to "health"
    When the user switches to the System tab
    Then the System Health accordion is expanded
    And the Documentation accordion is collapsed

  # --- Features Folder ---

  Scenario: User collapses the Features folder
    Given the Features folder is expanded
    When the user clicks the Features folder header
    Then the folder collapses
    And the 12 feature items are hidden
    And the chevron rotates to point right

  Scenario: User expands the Features folder
    Given the Features folder is collapsed
    When the user clicks the Features folder header
    Then the folder expands
    And the 12 feature items become visible
    And the chevron rotates to point down

  # --- Gherkin Rendering ---

  Scenario: Gherkin parser handles Background block
    Given the user is viewing "hot-reload.feature"
    When the Gherkin parser processes the file
    Then a teal-tinted Background card renders
    And the card title shows "Background"
    And all steps under Background are rendered

  Scenario: Gherkin parser handles Scenario blocks
    Given the user is viewing "hot-reload.feature"
    When the Gherkin parser processes the file
    Then orange-titled Scenario cards render
    And each scenario title shows after "Scenario:"
    And all steps are rendered with colored keywords

  Scenario: Gherkin parser handles Scenario Outline with Examples
    Given a feature file contains a Scenario Outline with Examples table
    When the Gherkin parser processes the file
    Then a purple-titled Scenario Outline card renders
    And the Examples table renders with headers and rows
    And table cells are extracted from pipe-delimited format

  Scenario: Gherkin cards expand and collapse
    Given the user is viewing Test Scenarios
    And a scenario card is collapsed
    When the user clicks the card header
    Then the card expands
    And the steps become visible
    And the chevron rotates to point down

  Scenario: First 3 Gherkin cards are expanded by default
    Given the user toggles to Test Scenarios view
    When the Gherkin cards render
    Then cards 0, 1, and 2 are expanded
    And cards 3+ are collapsed

  Scenario: Gherkin keywords are color-coded
    Given the user is viewing Test Scenarios
    When a Given step renders
    Then the keyword "Given" is colored blue
    When a When step renders
    Then the keyword "When" is colored orange
    When a Then step renders
    Then the keyword "Then" is colored teal
    When an And step renders
    Then the keyword "And" is colored purple
    When a But step renders
    Then the keyword "But" is colored yellow

  # --- Comments ---

  Scenario: User adds a comment to a Command Center doc
    Given the user is viewing ".self/product/prd.md"
    And the comment FAB is visible
    When the user clicks the comment FAB
    Then the comment panel slides in from the right
    When the user types "Suggest adding metrics section" in the textarea
    And the user clicks "Add Comment"
    Then a POST request is sent to "/api/comments" with path ".self/product/prd.md"
    And the comment is saved to ".self/product/prd.md.comments.json"
    And the comment appears in the panel
    And the comment badge updates to show "1"

  Scenario: User submits a single comment to Claude
    Given the user has added a comment to a Command Center doc
    And the comment is not yet submitted
    When the user clicks the ▶ button on the comment
    Then a POST request is sent to "/api/submit-to-claude"
    And the comment is marked as submitted
    And the comment text becomes grayed out
    And the ▶ button is hidden
    And a "sent to Claude" label appears

  Scenario: User submits all comments to Claude
    Given the user has 3 unsubmitted comments
    When the user clicks "Send to Claude"
    Then all 3 comments are submitted sequentially
    And all comments are marked as submitted
    And a notification shows "3 comment(s) sent"

  # --- Outline & Scroll Spy ---

  Scenario: Outline populates when viewing a spec
    Given the user is viewing "Hot Reload" spec
    When the spec renders in the center panel
    Then the outline panel populates with all H1-H4 headings
    And each heading has a generated ID like "sys-heading-{text}-{index}"
    And each outline link has the correct level class (level-1 through level-4)

  Scenario: Outline scroll-spy updates active link
    Given the user is viewing a spec with outline
    And the user scrolls the doc body
    When a heading enters the scroll-spy zone (scrollTop + 150px)
    Then the corresponding outline link becomes active
    And the previous active link becomes inactive

  Scenario: Clicking outline link scrolls to heading
    Given the user is viewing a spec with outline
    When the user clicks an outline link
    Then the doc body smooth-scrolls to the target heading
    And the heading appears 100px from the top

  # --- State Persistence ---

  Scenario: User reopens console and System tab restores last doc
    Given the user was viewing ".self/product/features/hot-reload.md"
    And localStorage has "system:lastDoc" set to that path
    And localStorage has "system:lastView" set to "spec"
    When the user reopens the console
    And switches to the System tab
    Then "Hot Reload" is selected in the nav
    And the spec renders in the center panel
    And the Spec tab is selected

  Scenario: User switches back to Test Scenarios after refresh
    Given the user was viewing Test Scenarios for a feature
    And localStorage has "system:lastView" set to "test"
    When the user reopens the console
    And switches to the System tab
    Then the Test Scenarios view renders
    And the "Test Scenarios" tab is selected

  # --- Keyboard Accessibility ---

  Scenario: User navigates accordion with keyboard
    Given the Documentation accordion header has focus
    When the user presses Enter
    Then the accordion toggles
    And aria-expanded updates

  Scenario: User navigates nav items with Tab key
    Given the user presses Tab repeatedly
    Then focus moves through all nav items in order
    And focus indicators are visible
    And the user can activate any nav item with Enter

  Scenario: User toggles Gherkin card with keyboard
    Given a Gherkin card header has focus
    When the user presses Enter or Space
    Then the card toggles expanded/collapsed
    And aria-expanded updates

  # --- File Resolution ---

  Scenario: Server resolves .self/product/ paths locally only
    Given ROOT_DIR is "/path/to/console"
    And a request comes in for "/api/file?path=.self/product/prd.md"
    When resolveFilePath() processes the path
    Then it resolves to "/path/to/console/.self/product/prd.md"
    And no workspace root lookup is performed
    And all Console product docs are local to the console/ directory
    And security check passes (starts with ROOT_DIR)

  Scenario: Comment file created in correct location
    Given the user adds a comment to ".self/product/features/hot-reload.md"
    When the server saves the comment
    Then the comments file is created at ".self/product/features/hot-reload.md.comments.json"
    And the file is in the workspace root (not under console/)
