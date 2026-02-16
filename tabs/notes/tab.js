// Tab metadata and widget registry
export default {
  id: 'notes',
  displayName: 'Notes',
  icon: '📝',
  description: 'Markdown viewer for current directory',

  widgets: [
    { id: 'file-tree', file: './widgets/file-tree.js' },
    { id: 'markdown-renderer', file: './widgets/markdown-renderer.js' },
    { id: 'outline-panel', file: './widgets/outline-panel.js' },
    { id: 'comment-panel', file: './widgets/comment-panel.js' }
  ]
};
