// Recent files widget - tracks recently viewed files
export default {
  id: 'recent-files',
  displayName: 'Recent Files',
  version: '1.0.0',
  description: 'Shows recently viewed markdown files',

  recentFiles: [],
  maxRecent: 5,

  async onLoad(context) {
    // Listen for file selection events
    context.on('file:selected', (data) => {
      this.addRecentFile(data.path, data.title);
      context.refresh();
    });

    // Load from localStorage if available
    try {
      const stored = localStorage.getItem('recentFiles');
      if (stored) {
        this.recentFiles = JSON.parse(stored);
      }
    } catch (e) {
      context.platform.error('Failed to load recent files from storage');
    }
  },

  addRecentFile(path, title) {
    // Remove if already exists
    this.recentFiles = this.recentFiles.filter(f => f.path !== path);

    // Add to front
    this.recentFiles.unshift({ path, title, timestamp: Date.now() });

    // Limit size
    if (this.recentFiles.length > this.maxRecent) {
      this.recentFiles = this.recentFiles.slice(0, this.maxRecent);
    }

    // Save to localStorage
    try {
      localStorage.setItem('recentFiles', JSON.stringify(this.recentFiles));
    } catch (e) {
      console.error('Failed to save recent files');
    }
  },

  async render(context) {
    try {
      if (this.recentFiles.length === 0) {
        return `
          <div class="widget-recent-files">
            <div class="widget-header">
              <h3>${this.displayName}</h3>
            </div>
            <div class="widget-body">
              <p style="color: var(--text-tertiary); padding: 1rem; text-align: center;">
                No recent files yet
              </p>
            </div>
          </div>
        `;
      }

      const filesHTML = this.recentFiles.map(file => {
        const timeAgo = this.formatTimeAgo(file.timestamp);
        return `
          <div class="recent-file-item" data-path="${file.path}">
            <span class="file-icon">📄</span>
            <div class="file-info">
              <span class="file-name">${file.title}</span>
              <span class="file-time">${timeAgo}</span>
            </div>
          </div>
        `;
      }).join('');

      return `
        <div class="widget-recent-files">
          <div class="widget-header">
            <h3>${this.displayName}</h3>
          </div>
          <div class="widget-body">
            ${filesHTML}
          </div>
        </div>
      `;
    } catch (error) {
      return `
        <div class="widget-error">
          <h3>Failed to load recent files</h3>
          <p>${error.message}</p>
        </div>
      `;
    }
  },

  formatTimeAgo(timestamp) {
    const seconds = Math.floor((Date.now() - timestamp) / 1000);
    if (seconds < 60) return 'just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes}m ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours}h ago`;
    const days = Math.floor(hours / 24);
    return `${days}d ago`;
  }
};
