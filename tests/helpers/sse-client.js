/**
 * SSE client helper for testing Server-Sent Events
 */

export class SSETestClient {
  constructor(url) {
    this.url = url;
    this.events = [];
    this.controller = null;
    this.reader = null;
  }

  async connect() {
    this.controller = new AbortController();

    const response = await fetch(this.url, {
      signal: this.controller.signal,
      headers: {
        'Accept': 'text/event-stream'
      }
    });

    if (!response.ok) {
      throw new Error(`SSE connection failed: ${response.status}`);
    }

    this.reader = response.body.getReader();
    this.decoder = new TextDecoder();

    // Start reading events in background
    this._readEvents();

    return this;
  }

  async _readEvents() {
    try {
      while (true) {
        const { done, value } = await this.reader.read();
        if (done) break;

        const chunk = this.decoder.decode(value);
        const lines = chunk.split('\n');

        for (const line of lines) {
          if (line.startsWith('data: ')) {
            const data = line.substring(6);
            try {
              const event = JSON.parse(data);
              this.events.push(event);
            } catch (e) {
              // Not JSON, store as-is
              this.events.push({ raw: data });
            }
          }
        }
      }
    } catch (err) {
      if (err.name !== 'AbortError') {
        throw err;
      }
    }
  }

  async waitForEvent(type, timeout = 5000) {
    const startTime = Date.now();

    while (Date.now() - startTime < timeout) {
      const event = this.events.find(e => e.type === type);
      if (event) return event;

      await new Promise(resolve => setTimeout(resolve, 100));
    }

    throw new Error(`Timeout waiting for event: ${type}`);
  }

  getEvents() {
    return [...this.events];
  }

  clearEvents() {
    this.events = [];
  }

  disconnect() {
    if (this.controller) {
      this.controller.abort();
    }
  }
}
