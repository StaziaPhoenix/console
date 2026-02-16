// Document stats widget - word count, reading time, metadata
export default {
  id: 'document-stats',
  displayName: 'Document Stats',
  version: '1.0.0',
  description: 'Shows word count, reading time, and document metadata',

  stats: null,

  async onLoad(context) {
    // Listen for file selection to update stats
    context.on('file:selected', async (data) => {
      await this.calculateStats(data.path, context);
      context.refresh();
    });
  },

  async calculateStats(filePath, context) {
    try {
      const content = await context.platform.readFile(filePath);

      // Calculate stats
      const words = content.trim().split(/\s+/).length;
      const characters = content.length;
      const charactersNoSpaces = content.replace(/\s/g, '').length;
      const lines = content.split('\n').length;
      const paragraphs = content.split(/\n\s*\n/).length;

      // Estimate reading time (average 200 words per minute)
      const readingMinutes = Math.ceil(words / 200);

      // Count headings
      const headings = {
        h1: (content.match(/^# /gm) || []).length,
        h2: (content.match(/^## /gm) || []).length,
        h3: (content.match(/^### /gm) || []).length,
        h4: (content.match(/^#### /gm) || []).length
      };

      // Count code blocks
      const codeBlocks = (content.match(/```/g) || []).length / 2;

      // Count links
      const links = (content.match(/\[.*?\]\(.*?\)/g) || []).length;

      // Count images
      const images = (content.match(/!\[.*?\]\(.*?\)/g) || []).length;

      this.stats = {
        words,
        characters,
        charactersNoSpaces,
        lines,
        paragraphs,
        readingMinutes,
        headings,
        codeBlocks,
        links,
        images
      };
    } catch (error) {
      context.platform.error('Failed to calculate stats: ' + error.message);
      this.stats = null;
    }
  },

  async render(context) {
    try {
      if (!this.stats) {
        return `
          <div class="widget-document-stats">
            <div class="widget-header">
              <h3>${this.displayName}</h3>
            </div>
            <div class="widget-body">
              <p style="color: var(--text-tertiary); padding: 1rem; text-align: center;">
                Select a file to see stats
              </p>
            </div>
          </div>
        `;
      }

      const { words, characters, charactersNoSpaces, lines, paragraphs, readingMinutes, headings, codeBlocks, links, images } = this.stats;

      const totalHeadings = headings.h1 + headings.h2 + headings.h3 + headings.h4;

      return `
        <div class="widget-document-stats">
          <div class="widget-header">
            <h3>${this.displayName}</h3>
          </div>
          <div class="widget-body">
            <div class="stats-grid">
              <div class="stat-item">
                <span class="stat-value">${words.toLocaleString()}</span>
                <span class="stat-label">Words</span>
              </div>
              <div class="stat-item">
                <span class="stat-value">${readingMinutes} min</span>
                <span class="stat-label">Reading Time</span>
              </div>
              <div class="stat-item">
                <span class="stat-value">${characters.toLocaleString()}</span>
                <span class="stat-label">Characters</span>
              </div>
              <div class="stat-item">
                <span class="stat-value">${lines.toLocaleString()}</span>
                <span class="stat-label">Lines</span>
              </div>
              ${totalHeadings > 0 ? `
                <div class="stat-item">
                  <span class="stat-value">${totalHeadings}</span>
                  <span class="stat-label">Headings</span>
                </div>
              ` : ''}
              ${codeBlocks > 0 ? `
                <div class="stat-item">
                  <span class="stat-value">${codeBlocks}</span>
                  <span class="stat-label">Code Blocks</span>
                </div>
              ` : ''}
              ${links > 0 ? `
                <div class="stat-item">
                  <span class="stat-value">${links}</span>
                  <span class="stat-label">Links</span>
                </div>
              ` : ''}
              ${images > 0 ? `
                <div class="stat-item">
                  <span class="stat-value">${images}</span>
                  <span class="stat-label">Images</span>
                </div>
              ` : ''}
            </div>
          </div>
        </div>
      `;
    } catch (error) {
      return `
        <div class="widget-error">
          <h3>Failed to render document stats</h3>
          <p>${error.message}</p>
        </div>
      `;
    }
  }
};
