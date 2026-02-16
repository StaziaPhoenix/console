# Console Platform Vision

**Last Updated:** 2026-02-15

---

## What Console Becomes

Console starts as a markdown viewer and grows into a **personalized developer dashboard platform** where every user's instance reflects their role, preferences, and workflows -- all maintained through Claude-assisted customization.

The key insight: Console is not a product that ships fixed features. It's a *meta-development platform* where the act of using it *is* the act of developing it, guided by an AI agent that understands both the platform and the user.

---

## Core Philosophy

### Fork, Customize, Rebase

Console follows a git-native distribution model:

1. **Fork** -- Clone Console into your project
2. **Customize** -- Modify tabs, widgets, and themes with Claude's help
3. **Rebase** -- Pull upstream updates, Claude helps resolve conflicts between your changes and new features

This is intentional. Customization *should* create merge conflicts. Claude mediates them, ensuring your personal changes survive platform updates.

### Fractal Modularity

Every level of Console is a container for the level below:

- **Console** contains **Tabs**
- **Tabs** contain **Widgets**
- **Widgets** contain **Components** (future)

Each level supports: visibility control, ordering, configuration, and personalization tracking. When a user modifies a widget, it's marked `personalized: true` in `console.config.json`, signaling to the rebase process that conflicts here require user attention.

### Agent-Assisted Everything

Claude doesn't just edit files for Console -- Claude *is* the development interface:

- **Building**: Claude writes widgets, tabs, and themes from natural language descriptions
- **Customizing**: Claude modifies existing components based on user preferences
- **Merging**: Claude resolves conflicts between personal changes and upstream updates
- **Documenting**: Claude keeps the Command Center in sync with code changes

---

## What Exists Today (Phases 1-3)

- Single-file Node.js server with hot-reload
- Three-tab layout (Notes, Tutorial, System)
- Widget system with lifecycle hooks and event pub/sub
- 4 themes with dynamic switching
- Commenting system with Claude CLI integration
- Self-documenting Command Center with full PRD and feature specs

See [Product Roadmap](../product-roadmap.md) and [PRD](../prd.md) for complete shipped feature inventory.

---

## Future Phases

### Phase 4: Community Seed

The first step beyond solo use.

**SE Dashboard Tab** -- Widgets for software engineers:
- PR review queue and status
- CI/CD pipeline monitoring
- Code review metrics

**PM Workflow Tab** -- Widgets for product managers:
- PRD definition workflow
- Feature status tracking
- Roadmap visualization

**Widget Development Guide** -- Enable others to build widgets:
- API reference for widget context
- Event system documentation
- Theme integration patterns
- Testing widgets locally

### Phase 5: Discovery & Growth

**Widget Gallery** -- Browse and install widgets directly in Console.

**Package Registry** -- Formal distribution for community widgets with versioning and dependency management.

### Phase 6: Advanced Personalization

**MySpace 2.0 Theming** -- Custom backgrounds, music, animations, fonts.

**Claude Plan Iterations** -- Multi-turn design conversations with branching and version comparison.

**Conflict Resolution UI** -- Visual diff when rebasing, Claude-guided merge decisions that persist.

---

## Agent-Assisted Conflict Resolution

The defining capability of Console as a platform:

1. **Detection** -- When a widget is personalized, it's marked in config. Rebase detects conflicts between your version and upstream.

2. **Presentation** -- Claude explains what changed upstream vs what you customized, in natural language.

3. **Resolution** -- Three modes:
   - *Integrate* -- Claude merges both sets of changes
   - *Ignore* -- Keep your version, record decision (won't re-ask)
   - *Replace* -- Take upstream, mark widget as stock again

4. **Persistence** -- Ignored decisions stored in config with commit hash. Only new upstream work triggers re-evaluation.

---

## Design Constraints

These constraints are deliberate and should be preserved:

1. **Single-file server** -- Portability over architecture. If it can't run with `node console.js`, it's too complex.
2. **Zero npm dependencies** -- CDN for browser libs, built-in modules for server. No package.json.
3. **Git-native persistence** -- Config and code in git. Preferences in localStorage. No databases.
4. **Claude Code integration** -- The AI is a first-class interface, not an afterthought.
5. **Accessibility baseline** -- WCAG AA. Not negotiable.

---

## What Success Looks Like

**For individual users**: Console reflects their role and workflow. Opening it is like opening their personalized command center.

**For teams**: Each member's Console shares a common base but looks different. New features propagate via rebase, conflicts resolved by Claude.

**For the platform**: A growing library of community widgets. The fork-customize-rebase model proves that AI can maintain personalized software at scale.

---

## Open Questions

1. Widget communication scope -- within a tab, across tabs, or platform API only?
2. Widget permissions model -- declared capabilities or trust-based?
3. Breaking changes migration -- Claude-assisted migration scripts?
4. Performance -- lazy-load, upfront, or predictive preload?
5. Conflict granularity -- widget-level or function-level?
6. Snapshot storage -- config, `.console/` directory, or git history?
7. Change detection -- commit hashes, content hashes, or semantic versioning?
8. Testing -- dry-run mode for checking customizations against upstream?
9. Dependencies -- widget dependency tracking and enforcement?
10. Rollback -- easy revert to previous widget version?

---

*This vision document evolves as we learn from building and using Console. Expect revisions as patterns emerge.*
