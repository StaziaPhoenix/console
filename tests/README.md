# Console Test Suite

Comprehensive test coverage for the console markdown viewer.

## Quick Start

```bash
# Run all unit tests (~20 seconds)
npm run test:unit

# Run all integration tests (~45 seconds)
npm run test:integration

# Run specific test file
node --test tests/unit/file-discovery.test.js

# Watch mode for TDD
npm run test:watch
```

## Test Organization

### Unit Tests (`tests/unit/`)

Test individual functions in isolation:
- **file-discovery.test.js** - File scanning, title extraction
- **comment-storage.test.js** - Comment loading/saving
- **roadmap-generation.test.js** - Roadmap card generation
- **theme-loading.test.js** - Theme system
- **claude-integration.test.js** - Claude prompt/diff generation
- **path-validation.test.js** - Path resolution
- **mermaid-wrapping.test.js** - Mermaid file handling

### Integration Tests (`tests/integration/`)

Test API contracts and system integration:
- **api-endpoints.test.js** - All HTTP endpoints
- **sse-events.test.js** - Server-Sent Events
- **file-watchers.test.js** - File watching system
- **widget-loading.test.js** - Widget configuration
- **widget-events.test.js** - Widget event system
- **tab-persistence.test.js** - Tab navigation
- **theme-switching.test.js** - Theme loading
- **system-tab-docs.test.js** - Documentation loading

### Test Helpers (`tests/helpers/`)

- **temp-dir.js** - Temp directory management
- **fixtures.js** - Test data creation
- **test-server.js** - Server lifecycle management
- **sse-client.js** - SSE testing utilities

## Test Coverage

**~117 tests** covering:
- ✅ File operations (discovery, reading, watching)
- ✅ Comment system (storage, validation)
- ✅ Theme system (loading, injection)
- ✅ Claude integration (prompts, diffs)
- ✅ API endpoints (files, content, comments, SSE)
- ✅ Real-time features (SSE, file watchers)
- ✅ Path security and validation

## Writing Tests

See `tests/TESTING.md` for patterns and conventions.

## Status

**All unit and integration tests complete and passing.**

E2E/UI tests with Playwright can be added in the future if needed.
