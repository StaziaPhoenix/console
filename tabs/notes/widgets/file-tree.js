// File tree widget - proof of concept
export default {
  id: 'file-tree',
  displayName: 'File Tree',
  version: '1.0.0',
  description: 'Navigate markdown files in current directory',

  async render(context) {
    try {
      // Use platform API to get files
      const files = await context.platform.listFiles('**/*.md');

      // Build tree HTML
      const treeHTML = files.map(file => {
        const fileName = typeof file === 'string' ? file : file.path || file;
        return `
          <div class="file-item" data-path="${fileName}">
            <span class="file-icon">📄</span>
            <span class="file-name">${fileName}</span>
          </div>
        `;
      }).join('');

      return `
        <div class="widget-file-tree">
          <div class="widget-header">
            <h3>${this.displayName}</h3>
          </div>
          <div class="widget-body">
            ${treeHTML || '<p style="color: var(--text-tertiary); padding: 1rem;">No markdown files found</p>'}
          </div>
        </div>
      `;
    } catch (error) {
      return `
        <div class="widget-error">
          <h3>Failed to load file tree</h3>
          <p>${error.message}</p>
        </div>
      `;
    }
  }
};
