Feature: Outline Panel
  The outline panel provides a right-side table of contents generated
  from the current document's headings, with scroll tracking, click
  navigation, and automatic visibility toggling.

  # --- Outline Generation ---

  Scenario: Generate outline from document headings
    Given a rendered document in ".prose" contains h1, h2, h3, and h4 headings
    When buildOutline() is called
    Then an outline list is created as a "<ul>" with class "outline-list"
    And each heading produces an "<li>" with class "outline-item"

  Scenario: Generate IDs for headings without them
    Given a heading in ".prose" does not have an id attribute
    When buildOutline() processes the heading
    Then it assigns an id in the format "heading-{slugified-text}-{index}"
    And the id is truncated to a maximum of 50 characters

  Scenario: Preserve existing heading IDs
    Given a heading in ".prose" already has an id attribute
    When buildOutline() processes the heading
    Then the existing id is kept unchanged

  Scenario: Include only h1 through h4
    Given a rendered document contains h1, h2, h3, h4, h5, and h6 headings
    When buildOutline() is called
    Then only h1 through h4 headings appear in the outline
    And h5 and h6 headings are excluded

  # --- Indentation ---

  Scenario: H1 headings have no indentation
    Given the outline contains an item for an h1 heading
    Then the item has no indentation class
    And it renders at the default left position

  Scenario: H2 headings are indented with level-2
    Given the outline contains an item for an h2 heading
    Then the item has the class "level-2"
    And it is indented by 0.5rem

  Scenario: H3 headings are indented with level-3
    Given the outline contains an item for an h3 heading
    Then the item has the class "level-3"
    And it is indented by 1.5rem

  Scenario: H4 headings are indented with level-4 and reduced emphasis
    Given the outline contains an item for an h4 heading
    Then the item has the class "level-4"
    And it is indented by 2.5rem
    And the font size is scaled to 0.8x
    And the opacity is set to 0.8

  # --- Click Navigation ---

  Scenario: Click outline item to scroll to heading
    Given the outline contains an item linked to a heading
    When the user clicks the outline item
    Then the content area smooth-scrolls to the target heading
    And the heading is positioned 100px from the top of the viewport

  # --- Scroll Tracking ---

  Scenario: Highlight active heading on scroll
    Given a document has multiple headings rendered in ".prose"
    And the user scrolls through the content
    When updateActiveHeading() runs
    Then the last heading whose top edge is above scrollPosition + 150px is found
    And the corresponding outline item receives the "active" class
    And all other outline items have the "active" class removed

  Scenario: First heading is active at the top of the document
    Given the user has scrolled to the very top of the content
    When updateActiveHeading() runs
    Then the first heading's outline item is marked active

  Scenario: Last heading is active at the bottom of the document
    Given the user has scrolled to the bottom of the content
    When updateActiveHeading() runs
    Then the last heading's outline item is marked active

  # --- Conditional Visibility ---

  Scenario: Show outline panel when headings exist
    Given a rendered document contains at least one heading
    When buildOutline() completes
    Then document.body has the "has-outline" class
    And the content area's margin-right is adjusted by 280px

  Scenario: Hide outline panel when no headings exist
    Given a rendered document contains no headings
    When buildOutline() completes
    Then document.body does not have the "has-outline" class
    And a "No headings" message is displayed
    And the content area expands to full width

  # --- Empty State ---

  Scenario: Display empty state message
    Given a document with no h1-h4 headings is loaded
    When buildOutline() completes
    Then the outline panel shows a "No headings" message
    And the "has-outline" class is removed from document.body

  Scenario: Transition from outline to empty state
    Given a document with headings is loaded and the outline panel is visible
    When the user navigates to a document with no headings
    Then the outline panel switches to the "No headings" empty state
    And the "has-outline" class is removed from document.body
    And the content area's margin-right returns to default
