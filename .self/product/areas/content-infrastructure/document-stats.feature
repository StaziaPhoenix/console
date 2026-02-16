Feature: Document Stats Widget
  The Document Stats widget displays word count, reading time, and structural
  metadata for the currently selected markdown file.

  Background:
    Given the Console application is running
    And the Document Stats widget is loaded in the Notes tab

  # --- Empty State ---

  Scenario: No file selected
    When no file has been selected
    Then the widget displays "Select a file to see stats"

  # --- Core Stats ---

  Scenario: Selecting a file calculates stats
    Given a markdown file with the following content:
      """
      # Hello World

      This is a short paragraph.

      Another paragraph here.
      """
    When the file is selected
    Then the widget shows a words count of 9
    And the widget shows a characters count
    And the widget shows a lines count of 5
    And the widget shows a paragraphs count of 3
    And the widget shows a reading time of "1 min"

  Scenario: Reading time rounds up
    Given a markdown file with 201 words
    When the file is selected
    Then the reading time is "2 min"

  Scenario: Reading time for exactly 200 words
    Given a markdown file with exactly 200 words
    When the file is selected
    Then the reading time is "1 min"

  Scenario: Characters without spaces
    Given a markdown file with content "Hello World"
    When the file is selected
    Then characters is 11
    And characters without spaces is 10

  # --- Structural Elements ---

  Scenario: Heading counts by level
    Given a markdown file with the following content:
      """
      # Title
      ## Section One
      ## Section Two
      ### Subsection
      #### Detail
      """
    When the file is selected
    Then the widget shows 1 h1 heading
    And the widget shows 2 h2 headings
    And the widget shows 1 h3 heading
    And the widget shows 1 h4 heading
    And the total headings stat displays 5

  Scenario: Code blocks counted from backtick pairs
    Given a markdown file with the following content:
      """
      Some text.

      ```js
      const x = 1;
      ```

      More text.

      ```python
      print("hi")
      ```
      """
    When the file is selected
    Then the widget shows 2 code blocks

  Scenario: Link count
    Given a markdown file with the following content:
      """
      See [Google](https://google.com) and [GitHub](https://github.com).
      """
    When the file is selected
    Then the widget shows 2 links

  Scenario: Image count
    Given a markdown file with the following content:
      """
      ![Screenshot](img.png)
      A regular [link](url.html) is not counted as an image.
      """
    When the file is selected
    Then the widget shows 1 image
    And the widget shows 2 links

  # --- Conditional Display ---

  Scenario: Zero-count structural stats are hidden
    Given a markdown file with no headings, code blocks, links, or images
    When the file is selected
    Then the headings stat is not displayed
    And the code blocks stat is not displayed
    And the links stat is not displayed
    And the images stat is not displayed

  Scenario: Non-zero structural stats are shown
    Given a markdown file with 3 headings and 1 link
    When the file is selected
    Then the headings stat is displayed with value 3
    And the links stat is displayed with value 1

  # --- Error Handling ---

  Scenario: File read failure
    Given the file cannot be read
    When the file is selected
    Then an error is logged via context.platform.error
    And the widget falls back to the empty state

  # --- Reactivity ---

  Scenario: Stats update when switching files
    Given file A has 100 words
    And file B has 500 words
    When file A is selected
    Then the word count is 100
    When file B is selected
    Then the word count is 500
