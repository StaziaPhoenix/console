Feature: Widget System
  The Console supports modular widgets that load as ES6 modules,
  run in sandboxed contexts, and communicate through a pub/sub event bus.

  Background:
    Given the Console server is running
    And console.config.json exists with widget configuration

  # --- Widget Loading ---

  Scenario: Load a widget into a tab
    Given a widget module exists at "/tabs/notes/widgets/recent-files.js"
    And console.config.json has "notes/recent-files" with visible true
    When WidgetLoader.loadWidget("recent-files", "notes") is called
    Then the module is dynamically imported from "/tabs/notes/widgets/recent-files.js"
    And onLoad is called with the widget context
    And render is called with the widget context
    And the returned HTML is inserted into the widget slot

  Scenario: Widget module not found
    Given no widget module exists at "/tabs/notes/widgets/missing.js"
    When WidgetLoader.loadWidget("missing", "notes") is called
    Then an error div is rendered with the import failure message
    And no onLoad or render calls are made

  Scenario: Widget onLoad throws an error
    Given a widget module exists that throws during onLoad
    When the widget is loaded
    Then an error div is rendered with the thrown error message
    And the rest of the tab continues to function

  Scenario: Widget render throws an error
    Given a widget module exists that throws during render
    When the widget is loaded and onLoad succeeds
    Then an error div is rendered with the thrown error message

  # --- Widget Interface ---

  Scenario: Widget exports required interface
    Given a widget module is imported
    Then it must export id as a string
    And it must export displayName as a string
    And it must export version as a string
    And it must export description as a string
    And it must export onLoad as a function accepting context
    And it must export onUnload as a function accepting context
    And it must export render as a function accepting context
    And it may export configSchema as an object

  # --- Widget Context (Client) ---

  Scenario: Client-side widget context is provided
    When a widget's onLoad is called
    Then the context contains cwd as a string
    And the context contains theme as an object
    And the context contains widgetId matching the widget's id
    And the context contains platform.listFiles as a function
    And the context contains platform.readFile as a function
    And the context contains platform.log as a function
    And the context contains platform.error as a function
    And the context contains on as a function
    And the context contains emit as a function
    And the context contains refresh as a function

  # --- Widget Context (Server) ---

  Scenario: Server-side readFile is sandboxed to ROOT_DIR
    Given createWidgetContext() is called on the server
    When readFile is called with a path inside ROOT_DIR
    Then the file contents are returned

  Scenario: Server-side readFile rejects paths outside ROOT_DIR
    Given createWidgetContext() is called on the server
    When readFile is called with a path outside ROOT_DIR
    Then the request is rejected

  # --- Widget Events (Pub/Sub) ---

  Scenario: Subscribe to an event
    When on("file:selected", "recent-files", callback) is called
    Then the callback is registered for "file:selected" scoped to "recent-files"

  Scenario: Emit an event
    Given a callback is registered for "file:selected"
    When emit("file:selected", { path: "notes/readme.md" }) is called
    Then the callback is invoked with { path: "notes/readme.md" }

  Scenario: Unsubscribe a widget's listeners
    Given "recent-files" has listeners for "file:selected" and "theme:changed"
    When off("file:selected", "recent-files") is called
    Then the "file:selected" listener for "recent-files" is removed
    And the "theme:changed" listener for "recent-files" remains

  Scenario: Automatic cleanup on widget unload
    Given "recent-files" has registered event listeners
    When the widget is unloaded
    Then onUnload is called with the widget context
    And all event listeners for "recent-files" are removed

  # --- Widget Discovery ---

  Scenario: Discover available widgets
    Given console.config.json lists "notes/recent-files" and "system/doc-stats"
    And /tabs/notes/widgets/recent-files.js exists
    And /tabs/system/widgets/doc-stats.js exists
    When GET /api/widgets is called
    Then the response includes both widgets with their config

  # --- Widget Lifecycle ---

  Scenario: Full widget lifecycle
    Given a valid widget module exists
    When the widget is loaded
    Then onLoad is called first
    And render is called to produce HTML
    When the widget is later removed
    Then onUnload is called
    And all event listeners are cleaned up
    And the widget DOM is removed

  # --- Event Delegation ---

  Scenario: Widget click interaction via event delegation
    Given a widget renders HTML containing elements with class "recent-file-item"
    When the user clicks a "recent-file-item" element
    Then the document-level click handler detects the click
    And the appropriate widget action is triggered

  # --- Configuration ---

  Scenario: Widget visibility controlled by config
    Given console.config.json has "notes/recent-files" with visible false
    When the notes tab is loaded
    Then the recent-files widget is not rendered

  Scenario: Widget personalized config
    Given console.config.json has "notes/recent-files" with config { "maxItems": 5 }
    When the widget is loaded
    Then the widget's configSchema can validate the config
    And the config values are available in the widget context
