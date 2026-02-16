Feature: Commenting System
  As a reader of markdown documents
  I want to leave comments, edit them, and promote them to roadmap cards
  So that I can provide feedback without modifying the original document

  Background:
    Given the viewer is running and a markdown file is loaded
    And comments are stored in a sibling ".md.comments.json" file

  # --- CRUD Operations ---

  Scenario: Add a comment
    When I open the comment panel via the FAB button
    And I type "Fix the heading structure" in the TipTap editor
    And I submit the comment
    Then a POST request is sent to "/api/comments" with path and text
    And the new comment appears in the panel with a unique ID and timestamp
    And the FAB badge shows "1"

  Scenario: Read comments for a file
    Given the file has 3 existing comments
    When I open the comment panel
    Then a GET request is sent to "/api/comments?path=" with the current file path
    And all 3 comments are displayed in the panel
    And the FAB badge shows "3"

  Scenario: Update a comment
    Given a comment exists with text "Original feedback"
    When I click the edit button on the comment
    Then an inline TipTap editor replaces the comment text
    When I change the text to "Updated feedback" and click Save
    Then a PUT request is sent to "/api/comments/update" with path, id, and new text
    And the comment timestamp is updated

  Scenario: Cancel editing a comment
    Given a comment exists and I click the edit button
    When I click Cancel
    Then the original comment text is restored
    And no API request is made

  Scenario: Delete a specific comment
    Given the file has 3 comments
    When I click the delete button on the second comment
    Then a DELETE request is sent to "/api/comments?path=&id=" with the comment ID
    And the panel shows 2 remaining comments
    And the FAB badge shows "2"

  Scenario: Delete all comments for a file
    Given the file has 3 comments
    When I delete all comments
    Then a DELETE request is sent to "/api/comments?path=" without an id parameter
    And the panel is empty
    And the FAB badge is hidden

  # --- Validation ---

  Scenario: Enforce maximum comment length
    When I type a comment that exceeds 5000 characters
    Then client-side validation prevents submission
    And an error message is shown

  # --- Rich Text Editor ---

  Scenario: Use rich text formatting in a comment
    When I open the comment editor
    Then the TipTap editor supports headings 1 through 3
    And the TipTap editor supports bold formatting
    And the TipTap editor supports italic formatting
    And the TipTap editor supports inline code
    And the TipTap editor supports ordered and unordered lists
    And the TipTap editor supports blockquotes
    And the TipTap editor supports links
    And the TipTap editor supports horizontal rules

  Scenario: Convert between HTML and Markdown
    When I write a comment with bold and italic formatting
    Then the TipTap editor renders it as HTML internally
    And the comment is stored as Markdown in the JSON file
    When the comment is loaded for display
    Then the Markdown is converted back to HTML for TipTap rendering

  # --- Comment Quoting ---

  Scenario: Quote selected text in a new comment
    Given I have selected the text "important paragraph" in the rendered document
    When I press "C"
    Then the comment panel opens
    And the editor is pre-filled with 'Re: "important paragraph"'
    And the cursor is positioned after the quoted text

  Scenario: Open panel without quote when no text is selected
    Given no text is selected in the document
    When I press "C"
    Then the comment panel toggles open or closed
    And the editor is empty

  # --- Roadmap Promotion ---

  Scenario: Promote a comment to a roadmap card
    Given a comment exists with text "We should add dark mode support"
    When I click the clipboard button on the comment
    Then a POST request is sent to "/api/create-roadmap-card" with comment text and source file
    And a new card is created in ".self/product/roadmap/" with the standard template
    And the filename is derived from a slugified title
    And the sidebar refreshes to show the new card
    And the original comment remains in the panel

  Scenario: Handle duplicate roadmap card filenames
    Given a roadmap card "add-dark-mode.md" already exists
    When I promote a comment that would generate the same slug
    Then the server creates "add-dark-mode-1.md" instead
    And subsequent duplicates increment the suffix

  # --- Panel Toggle ---

  Scenario: Toggle comment panel with FAB button
    Given the comment panel is closed
    When I click the FAB button
    Then the panel slides in from the right at 400px wide
    When I click the FAB button again
    Then the panel slides closed

  Scenario: FAB badge reflects comment count
    Given the file has 5 comments
    Then the FAB badge shows "5"
    When all comments are deleted
    Then the FAB badge is hidden

  # --- Submitted State ---

  Scenario: Comment shows submitted state after Claude submission
    Given a comment has been submitted to Claude
    Then the comment displays with reduced opacity of 0.5
    And the text " — sent to Claude" is appended to the comment

  Scenario: Submitted comments clear after Claude makes changes
    Given 2 comments are marked as submitted
    When Claude completes and files have changed
    Then the submitted comments are cleared from the panel
