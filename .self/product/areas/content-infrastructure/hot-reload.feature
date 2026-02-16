Feature: Hot Reload
  The viewer automatically re-renders markdown content when files change on disk,
  using Server-Sent Events to push notifications from server to browser.

  Background:
    Given the console server is running
    And the server has called setupWatchers() on startup
    And a browser client is connected to the SSE endpoint at "/events"

  # --- Happy path: markdown file save triggers reload ---

  Scenario: Saving the currently viewed markdown file triggers a reload
    Given the client is viewing "ai_enablement/01-ai-enablement-goals.md"
    When the user saves changes to "ai_enablement/01-ai-enablement-goals.md"
    Then the server sends an SSE event with type "reload" and file "ai_enablement/01-ai-enablement-goals.md"
    And the client re-fetches the content of "ai_enablement/01-ai-enablement-goals.md"
    And the client re-renders the markdown in the viewer

  # --- Comments file changes trigger comment reload ---

  Scenario: Saving a comments file triggers a comments-reload event
    Given the client is viewing "ai_enablement/01-ai-enablement-goals.md"
    And a comments file exists at "ai_enablement/01-ai-enablement-goals.md.comments.json"
    When the comments file "ai_enablement/01-ai-enablement-goals.md.comments.json" changes on disk
    Then the server sends an SSE event with type "comments-reload" and file "ai_enablement/01-ai-enablement-goals.md"
    And the client refreshes the comment panel

  # --- Only the current file triggers re-render ---

  Scenario: A change to a different file does not re-render the viewer
    Given the client is viewing "ai_enablement/01-ai-enablement-goals.md"
    When the user saves changes to "ai_enablement/skill-tree-notes.md"
    Then the server sends an SSE event with type "reload" and file "ai_enablement/skill-tree-notes.md"
    And the client does not re-fetch or re-render the viewed file

  # --- Status indicator appears and fades ---

  Scenario: Reloaded status indicator appears and fades after reload
    Given the client is viewing "ai_enablement/01-ai-enablement-goals.md"
    When the user saves changes to "ai_enablement/01-ai-enablement-goals.md"
    And the client completes the re-render
    Then a "Reloaded" status indicator appears in the viewer
    And the status indicator fades out after 1.5 seconds

  # --- SSE connection lifecycle ---

  Scenario: Client connects to the SSE endpoint
    When a browser client opens an EventSource to "/events"
    Then the server responds with Content-Type "text/event-stream"
    And the server responds with Cache-Control "no-cache"
    And the server responds with Connection "keep-alive"
    And the client is added to the sseClients array

  Scenario: Client disconnects from the SSE endpoint
    Given a browser client is connected to the SSE endpoint at "/events"
    And the client is in the sseClients array
    When the client closes the connection
    Then the client is removed from the sseClients array

  # --- Multiple connected clients ---

  Scenario: Multiple clients all receive the SSE event
    Given client A is connected to the SSE endpoint at "/events"
    And client B is connected to the SSE endpoint at "/events"
    And client C is connected to the SSE endpoint at "/events"
    When the user saves changes to "ai_enablement/01-ai-enablement-goals.md"
    Then client A receives an SSE event with type "reload" and file "ai_enablement/01-ai-enablement-goals.md"
    And client B receives an SSE event with type "reload" and file "ai_enablement/01-ai-enablement-goals.md"
    And client C receives an SSE event with type "reload" and file "ai_enablement/01-ai-enablement-goals.md"

  Scenario: A disconnected client does not block other clients from receiving events
    Given client A is connected to the SSE endpoint at "/events"
    And client B is connected to the SSE endpoint at "/events"
    When client A closes the connection
    And the user saves changes to "ai_enablement/01-ai-enablement-goals.md"
    Then client B receives an SSE event with type "reload" and file "ai_enablement/01-ai-enablement-goals.md"
    And client A does not receive any event

  # --- New file creation triggers watcher rebuild ---

  Scenario: Creating a roadmap card rebuilds file watchers
    Given the server is watching files discovered by findMarkdownFiles()
    When a new roadmap card is created via the commenting system
    Then the server calls setupWatchers()
    And all existing watchers in the Map are cleared
    And new watchers are created for every .md and .comments.json file
    And the newly created roadmap card file is now watched

  Scenario: A newly watched file triggers reload on save
    Given a new roadmap card was created and setupWatchers() has been called
    And the client is viewing the newly created roadmap card
    When the user saves changes to the newly created roadmap card
    Then the server sends an SSE event with type "reload" and the new file path
    And the client re-fetches and re-renders the content
