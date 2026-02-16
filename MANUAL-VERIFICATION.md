# Manual Console Verification Guide

Quick checklist to verify the console still works after testing changes.

## 1. Start the Console

```bash
cd /Users/stazia.tronboll/work/_public_notes/console
node console.cjs 3456 /Users/stazia.tronboll/work/_public_notes
```

**Expected output:**
```
✓ Loaded theme: cyberpunk-pastel

✓ Console running at http://localhost:3456

  Watching 65 markdown files for changes...
```

## 2. Visual Checks

Browser should automatically open to `http://localhost:3456`

### ✅ Sidebar (Left)
- [ ] File tree visible with folders and files
- [ ] Command Center section at bottom (if it exists)
- [ ] Search box at top (`/` to focus)
- [ ] Files show titles (not filenames)

### ✅ Main Content (Center)
- [ ] Click a file → markdown renders
- [ ] Headings colored (H1=pink, H2=orange, H3=blue, H4=purple)
- [ ] Code blocks formatted
- [ ] Links are teal/mint color

### ✅ Outline Panel (Right, if document has headings)
- [ ] Heading list appears
- [ ] Indented by level (H2, H3, H4)
- [ ] Click heading → scrolls to it
- [ ] Active heading highlighted while scrolling

### ✅ Hot Reload
1. Open a markdown file in editor
2. Make a change and save
3. Console should show: `Changed: path/to/file.md`
4. Browser content updates automatically (no refresh)
5. "Reloaded" indicator appears briefly

### ✅ Comments (if enabled)
- [ ] FAB button (pencil icon) in bottom-right
- [ ] Click → comment panel slides in from right
- [ ] Can add/edit/delete comments

### ✅ Keyboard Shortcuts
- [ ] `?` → shortcuts modal
- [ ] `/` → focus search
- [ ] `J` → next file
- [ ] `K` → previous file
- [ ] `C` → toggle comments
- [ ] `Esc` → close modals

## 3. API Verification

With console running, in another terminal:

```bash
# Get file list
curl -s http://localhost:3456/api/files | jq 'length'
# Should return number of files (e.g., 65)

# Get specific file content
curl -s "http://localhost:3456/api/file?path=CLAUDE.md" | head -5
# Should return markdown content

# Test SSE connection
curl http://localhost:3456/events
# Should hang (connected), Ctrl+C to stop
```

## 4. No Errors

Check browser console (F12 → Console tab):
- [ ] No red error messages
- [ ] No "undefined" warnings
- [ ] No 404s for resources

## ✅ All Good?

If everything above works, the console is functioning correctly!

**Note:** The rename from `console.js` to `console.cjs` and added exports don't affect functionality at all—they only enable testing.
