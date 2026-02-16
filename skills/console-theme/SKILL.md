---
name: console-theme
description: List available themes or apply a theme to the console
---

# Console Theme Skill

Lists available themes and applies theme preferences for the console.

## How to use this skill

### List mode (no arguments):

1. **List available themes**:
   ```bash
   ls ${CLAUDE_PLUGIN_ROOT}/themes/
   ```

2. **Read each theme** to extract name and description:
   ```bash
   cat ${CLAUDE_PLUGIN_ROOT}/themes/*.json
   ```

3. **Display formatted list**:
   ```
   Available themes:

   1. cyberpunk-pastel (default)
      Soft pastels with cyberpunk aesthetic

   2. minimal-light
      Clean, high-contrast light theme
   ...

   Current theme: <current>

   Use: /console-theme <name> to apply
   ```

### Apply mode (with theme name):

1. **Validate theme exists**:
   ```bash
   test -f ${CLAUDE_PLUGIN_ROOT}/themes/${THEME}.json
   ```
   - If not found, list available themes and exit

2. **Show preview** of theme:
   - Read theme file
   - Display name, description, sample colors
   - Ask: "Apply theme '${THEME}'?"

3. **Determine settings location**:
   - Check for `.claude/settings.json` (project-level)
   - Otherwise use `~/.claude/settings.json` (global)
   - Create directory if missing

4. **Update settings**:
   - Read existing settings.json or create `{}`
   - Set `consoleTheme` key to theme name
   - Write back with proper formatting

5. **Inform user**:
   ```
   Theme set to: ${THEME}
   Settings saved to: ${PATH}

   Restart console for changes:
   - Stop: pkill -f console.js
   - Start: /console
   ```

## Examples

```bash
/console-theme               # List all themes
/console-theme minimal-light # Apply theme
```
