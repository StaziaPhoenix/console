// Outline panel widget - document navigation
export default {
  id: 'outline-panel',
  displayName: 'Outline',
  version: '1.0.0',
  description: 'Document outline and table of contents',

  async render(context) {
    try {
      // The outline is populated by the markdown-renderer widget
      // This widget just provides the container and structure
      return `
        <div class="widget-outline">
          <div class="widget-header">
            <h3>${this.displayName}</h3>
          </div>
          <div class="widget-body">
            <div id="outline-content">
              <div class="outline-empty">No headings</div>
            </div>
          </div>
        </div>
      `;
    } catch (error) {
      return `
        <div class="widget-error">
          <h3>Failed to load outline</h3>
          <p>${error.message}</p>
        </div>
      `;
    }
  }
};
