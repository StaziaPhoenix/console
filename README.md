# Console Plugin

**This is the canonical version of the console.** All development happens here.

## Quick Start

### As a Plugin
```bash
# Coming soon: Install from marketplace
# For now, symlink for testing:
mkdir -p ~/.claude/plugins/cache/local-testing/
ln -s ~/work/console \
      ~/.claude/plugins/cache/local-testing/console/1.0.0
```

Enable in `~/.claude/settings.json`:
```json
{
  "enabledPlugins": {
    "console@local-testing": true
  }
}
```

Then use skills:
- `/console` - Start console (port 3456, current dir)
- `/console 8080` - Custom port
- `/console 3456 ~/docs` - Custom port and directory
- `/console-theme` - List available themes
- `/console-theme minimal-light` - Apply theme

### Standalone
```bash
node console.js 3456 /path/to/docs
# Or with theme:
CONSOLE_THEME=minimal-light node console.js 3456 /path/to/docs
```

## Features

- **Hot reload** - Changes appear instantly
- **Theme system** - 4 included themes, fully customizable via JSON
- **Commenting + Claude** - Inline comments with Claude CLI integration
- **Command Center** - Meta-documentation, error dogwatch, available tools
- **Outline panel** - Auto-generated TOC with scroll tracking
- **Rich text editor** - WYSIWYG comment editor with TipTap
- **Accessibility** - WCAG AA compliant colors

## Development

Always develop on this version (`console/console.js`).

**Test changes:**
```bash
pkill -f console.js
node console.js 3456 ..
open http://localhost:3456
```

**Commit changes:**
```bash
git add console/
git commit -m "Description"
```

## Structure

```
console/
├── .claude-plugin/
│   └── plugin.json             # Plugin metadata
├── skills/
│   ├── console/SKILL.md        # /console skill
│   └── console-theme/SKILL.md  # /console-theme skill
├── themes/
│   ├── cyberpunk-pastel.json
│   ├── minimal-light.json
│   ├── solarized-dark.json
│   └── high-contrast.json
├── console.js                  # Main console (~4400 lines)
└── README.md                   # This file
```

## Themes

Themes are JSON files with color palettes. Example:
```json
{
  "name": "my-theme",
  "description": "Brief description",
  "author": "Your Name",
  "colors": {
    "bgPrimary": "#1a1a28",
    "textPrimary": "#e8e8f0",
    "h1Color": "#ffb6c1",
    // ... 15 more colors
  }
}
```

See existing themes in `themes/` for full schema.
