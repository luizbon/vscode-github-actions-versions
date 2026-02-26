/**
 * Rate Limiter
 * Throttles requests to avoid overwhelming GitHub Marketplace
 * 
 * Implementation: Task 6
 * Uses a sliding window algorithm to limit requests to 10 per minute
 */

interface QueuedRequest {
  resolve: () => void;
  priority: 'high' | 'normal';
  timestamp: number;
}

export class RateLimiter {
  private readonly maxRequests: number = 10;
  private readonly windowMs: number = 60000; // 1 minute in milliseconds
  private requestTimestamps: number[] = [];
  private queue: QueuedRequest[] = [];
  private activeRequests: number = 0;
  private processingTimer: NodeJS.Timeout | null = null;

  /**
   * Acquire a slot for making a request
   * Waits if rate limit is reached
   * @param priority Priority level for the request ('high' for active file, 'normal' otherwise)
   */
  async acquire(priority: 'high' | 'normal' = 'normal'): Promise<void> {
    // Clean up old timestamps outside the current window
    this.pruneOldTimestamps();

    // If we're under the limit, allow the request immediately
    if (this.requestTimestamps.length < this.maxRequests) {
      this.requestTimestamps.push(Date.now());
      this.activeRequests++;
      return Promise.resolve();
    }

    // Otherwise, queue the request
    return new Promise<void>((resolve) => {
      this.queue.push({
        resolve,
        priority,
        timestamp: Date.now(),
      });
      
      // Sort queue by priority (high priority first), then by timestamp (FIFO within same priority)
      this.queue.sort((a, b) => {
        if (a.priority === b.priority) {
          return a.timestamp - b.timestamp;
        }
        return a.priority === 'high' ? -1 : 1;
      });

      // Schedule queue processing
      this.scheduleQueueProcessing();
    });
  }

  /**
   * Release a request slot
   * Allows queued requests to proceed
   */
  release(): void {
    this.activeRequests = Math.max(0, this.activeRequests - 1);
    this.processQueue();
  }

  /**
   * Get the current queue size
   * @returns Number of requests waiting in queue
   */
  getQueueSize(): number {
    return this.queue.length;
  }

  /**
   * Remove timestamps that are outside the current time window
   */
  private pruneOldTimestamps(): void {
    const now = Date.now();
    const cutoff = now - this.windowMs;
    this.requestTimestamps = this.requestTimestamps.filter(
      (timestamp) => timestamp > cutoff
    );
  }

  /**
   * Process queued requests if slots are available
   */
  private processQueue(): void {
    // Clean up old timestamps
    this.pruneOldTimestamps();

    // Process as many queued requests as possible
    while (this.queue.length > 0 && this.requestTimestamps.length < this.maxRequests) {
      const request = this.queue.shift();
      if (request) {
        this.requestTimestamps.push(Date.now());
        this.activeRequests++;
        request.resolve();
      }
    }

    // Schedule next processing if there are still queued requests
    if (this.queue.length > 0) {
      this.scheduleQueueProcessing();
    }
  }

  /**
   * Schedule queue processing for when the next slot becomes available
   */
  private scheduleQueueProcessing(): void {
    // Clear any existing timer
    if (this.processingTimer) {
      clearTimeout(this.processingTimer);
      this.processingTimer = null;
    }

    // If there are queued requests and we're at the limit
    if (this.queue.length > 0 && this.requestTimestamps.length >= this.maxRequests) {
      // Calculate when the oldest timestamp will expire
      const oldestTimestamp = this.requestTimestamps[0];
      if (oldestTimestamp) {
        const timeUntilExpiry = oldestTimestamp + this.windowMs - Date.now();
        if (timeUntilExpiry > 0) {
          this.processingTimer = setTimeout(() => {
            this.processingTimer = null;
            this.processQueue();
          }, timeUntilExpiry);
          // Prevent timer from keeping process alive
          this.processingTimer.unref();
        }
      }
    }
  }

  /**
   * Get the number of active requests
   * @returns Number of requests currently in progress
   */
  getActiveRequestCount(): number {
    return this.activeRequests;
  }

  /**
   * Get the number of requests in the current window
   * @returns Number of requests made in the last minute
   */
  getRequestCount(): number {
    this.pruneOldTimestamps();
    return this.requestTimestamps.length;
  }

  /**
   * Clear all state (useful for testing)
   */
  clear(): void {
    if (this.processingTimer) {
      clearTimeout(this.processingTimer);
      this.processingTimer = null;
    }
    this.requestTimestamps = [];
    this.queue = [];
    this.activeRequests = 0;
  }
}
