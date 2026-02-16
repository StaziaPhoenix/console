---
name: console
description: Start the developer console with hot-reload, commenting, and Claude integration
---

# Console Skill

Starts the interactive developer console for markdown documentation with hot-reload, file tree navigation, commenting, and Claude integration.

## How to use this skill

When invoked as `/console [port] [directory]`:

1. **Parse arguments**:
   - Port: Extract number (default 3456), validate 1024-65535
   - Directory: Extract path (current directory), validate exists

2. **Check for existing console**:
   ```bash
   lsof -ti:${PORT}
   ```
   - If port in use, ask user: "Port ${PORT} is in use. Restart console?"
   - If yes: `pkill -f console.js`

3. **Read theme preference** (optional):
   - Check `.claude/settings.json` in project or `~/.claude/settings.json`
   - Look for `consoleTheme` key
   - Export as: `export CONSOLE_THEME=<theme-name>`

4. **Start the console**:
   ```bash
   node ${CLAUDE_PLUGIN_ROOT}/console.js ${PORT} ${DIRECTORY} &
   ```

5. **Open in browser**:
   ```bash
   open http://localhost:${PORT}
   ```

6. **Inform user**:
   - "Console started on http://localhost:${PORT}"
   - "Serving files from: ${DIRECTORY}"
   - "Theme: ${THEME_NAME} (use /console-theme to change)"

## Examples

```bash
/console              # Defaults: port 3456, current directory
/console 8080         # Custom port
/console 3456 ~/docs  # Custom port and directory
```
