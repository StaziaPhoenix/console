Feature: Claude Integration
  As a user of the markdown viewer
  I want to submit comments to Claude for AI-assisted editing
  So that I can improve documents through conversational feedback

  Background:
    Given the viewer is running and a markdown file is loaded
    And the Claude CLI is available in the PATH

  # --- Submit Comments ---

  Scenario: Submit a single comment to Claude
    Given a comment exists with id "abc123" on the current file
    When I submit that comment to Claude
    Then a POST request is sent to "/api/submit-to-claude" with path and commentId "abc123"
    And a prompt is generated containing the single comment
    And Claude is spawned in the top-level folder of the file

  Scenario: Submit all comments to Claude
    Given the file has 3 comments
    When I submit all comments to Claude
    Then a POST request is sent to "/api/submit-to-claude" with path and no commentId
    And a prompt is generated containing all 3 comments as a numbered list
    And the prompt includes the file path and folder-wide editing instructions

  # --- Folder-wide Editing ---

  Scenario: Claude edits multiple files in the folder
    Given the folder contains "intro.md", "overview.md", and "appendix.md"
    When I submit comments and Claude modifies "intro.md" and "overview.md"
    Then snapshotFolderMtimes captures all .md file mtimes before execution
    And detectChangedFiles returns ["intro.md", "overview.md"] after execution
    And a "claude-complete" SSE event is sent with changedFiles and changedCount of 2
    And submitted comments are cleared
    And the sidebar refreshes to reflect any new or renamed files

  Scenario: Claude creates a new file in the folder
    Given the folder contains "intro.md" only
    When Claude creates a new file "glossary.md" during its session
    Then detectChangedFiles includes "glossary.md" in the changed files array
    And the sidebar refreshes to show the new file

  # --- Execution Environment ---

  Scenario: Claude process environment is configured correctly
    When Claude is spawned
    Then the working directory is the top-level folder of the current file
    And the CLAUDECODE environment variable is deleted to allow nested sessions
    And the command pipes the prompt file through "otto agents claude --short-session -- --continue --permission-mode acceptEdits"

  Scenario: Temporary prompt file is cleaned up
    When Claude completes execution
    Then the temporary prompt file in "/tmp/claude-review-*.md" is deleted
    And this happens regardless of whether Claude succeeded or failed

  # --- SSE Event Responses ---

  Scenario: Claude makes changes to files
    When Claude completes and files have changed
    Then a "claude-complete" SSE event is sent with the changedFiles array
    And submitted comments are cleared from the comment panel
    And the sidebar refreshes unconditionally
    And content reloads only if the currently viewed file was changed

  Scenario: Claude asks a question instead of editing
    When Claude completes and no files have changed
    Then a "claude-question" SSE event is sent
    And the viewer prompts the user to continue the conversation

  Scenario: Claude encounters an MFA expiration error
    When Claude fails with an MFA-related error
    Then a "claude-error" SSE event is sent with errorType "mfa_expired"
    And a persistent modal appears with re-authentication instructions
    And the error is logged to the error dogwatch

  Scenario: Claude encounters a session conflict
    When Claude fails because another session is running
    Then a "claude-error" SSE event is sent with errorType "session_conflict"
    And the user is informed to wait or terminate the other session

  Scenario: Claude CLI is not found
    When Claude fails because the CLI is not installed
    Then a "claude-error" SSE event is sent with errorType "claude_not_found"
    And the error appears in the error dogwatch panel

  # --- Continue Conversation ---

  Scenario: Continue a conversation when Claude asks a question
    Given Claude asked a question and a "claude-question" event was received
    When I type a response and submit it
    Then a POST request is sent to "/api/continue-claude" with filePath and message
    And the message is appended to ".claude-conversation.txt" in the folder
    And the same change-detection flow runs again after Claude responds

  Scenario: Conversation log accumulates across exchanges
    Given I have continued the conversation 3 times
    Then ".claude-conversation.txt" contains all 3 exchanges appended sequentially

  # --- Preview Changes ---

  Scenario: Preview Claude's proposed changes
    Given Claude has completed and proposed changes to the file
    When I click "Preview Changes"
    Then a POST request is sent to "/api/preview-changes"
    And a line-by-line diff is generated between original and proposed content
    And the diff is displayed in a modal for review

  # --- Apply Changes ---

  Scenario: Apply Claude's proposed changes
    Given I have reviewed the diff and want to apply changes
    When I click "Apply Changes"
    Then a POST request is sent to "/api/apply-changes"
    And a backup is created at the original path with ".md.backup" extension
    And the new content is written atomically via a temp file and rename
    And all comments for the file are cleared
    And the file watcher detects the change and triggers hot reload

  Scenario: Backup is created before every apply
    Given the file "notes.md" has current content
    When I apply Claude's changes
    Then "notes.md.backup" is created with the original content
    And "notes.md" is updated with Claude's proposed content

  Scenario: Atomic write prevents partial updates
    When the apply operation writes the new content
    Then the content is first written to a temporary file
    And the temporary file is renamed over the original
    And at no point is the original file in a partially written state

  # --- Error Handling ---

  Scenario: MFA modal provides re-auth instructions
    Given an MFA error modal is displayed
    Then the modal is persistent and cannot be dismissed by clicking outside
    And it instructs the user to run "otto agents claude" in a terminal
    And once dismissed, the user can retry the submission

  Scenario: All errors are logged to the dogwatch
    When any Claude-related error occurs
    Then the error is logged via logError with relevant context
    And an "error-logged" SSE event is broadcast to all connected clients
    And the error appears in the error dogwatch panel in the sidebar
