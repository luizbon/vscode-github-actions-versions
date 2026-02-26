/**
 * GitHub Marketplace Client
 * HTTP communication with GitHub Marketplace/API
 * 
 * Implementation: Task 7
 */

import * as https from 'https';
import { ReleaseInfo } from '../types';

export class GitHubMarketplaceClient {
  private readonly baseUrl = 'api.github.com';
  private readonly userAgent = 'github-actions-version-lens';
  private readonly maxRetries = 4; // 1s, 2s, 4s, 8s
  private readonly maxBackoff = 30000; // 30 seconds max

  /**
   * Fetch the latest release for an action with retry logic
   * @param owner - GitHub owner/organization
   * @param repo - Repository name
   * @returns Release information
   */
  async fetchLatestRelease(owner: string, repo: string): Promise<ReleaseInfo> {
    return this.fetchWithRetry(owner, repo, 0);
  }

  /**
   * Internal method to fetch with exponential backoff retry
   * @param owner - GitHub owner/organization
   * @param repo - Repository name
   * @param attempt - Current retry attempt (0-indexed)
   * @returns Release information
   */
  private async fetchWithRetry(owner: string, repo: string, attempt: number): Promise<ReleaseInfo> {
    try {
      return await this.makeRequest(owner, repo);
    } catch (error) {
      const errorMessage = error instanceof Error ? error.message : String(error);
      
      // Don't retry on 404 (action not found) - it won't succeed on retry
      if (errorMessage.includes('not found')) {
        throw error;
      }

      // Check if we should retry
      const shouldRetry = this.isRetryableError(errorMessage) && attempt < this.maxRetries;
      
      if (shouldRetry) {
        // Calculate backoff: 1s, 2s, 4s, 8s, capped at 30s
        const backoffMs = Math.min(Math.pow(2, attempt) * 1000, this.maxBackoff);
        
        // Wait before retrying
        await this.sleep(backoffMs);
        
        // Retry
        return this.fetchWithRetry(owner, repo, attempt + 1);
      }
      
      // No more retries or non-retryable error
      throw error;
    }
  }

  /**
   * Make a single HTTP request to GitHub API
   * @param owner - GitHub owner/organization
   * @param repo - Repository name
   * @returns Release information
   */
  private async makeRequest(owner: string, repo: string): Promise<ReleaseInfo> {
    const path = `/repos/${owner}/${repo}/releases/latest`;
    
    return new Promise((resolve, reject) => {
      const options = {
        hostname: this.baseUrl,
        path: path,
        method: 'GET',
        headers: {
          'User-Agent': this.userAgent,
          'Accept': 'application/vnd.github.v3+json'
        },
        timeout: 10000 // 10 second timeout
      };

      const req = https.request(options, (res) => {
        let data = '';

        res.on('data', (chunk) => {
          data += chunk;
        });

        res.on('end', () => {
          if (res.statusCode === 200) {
            try {
              const release = JSON.parse(data);
              const releaseInfo: ReleaseInfo = {
                tagName: release.tag_name,
                publishedAt: new Date(release.published_at),
                isPrerelease: release.prerelease || false
              };
              resolve(releaseInfo);
            } catch (error) {
              reject(new Error(`Failed to parse release information: ${error}`));
            }
          } else if (res.statusCode === 404) {
            reject(new Error(`Action ${owner}/${repo} not found`));
          } else if (res.statusCode === 429) {
            // Handle rate limiting with Retry-After header
            const retryAfter = this.getRetryAfter(res.headers);
            reject(new Error(`Rate limit exceeded${retryAfter ? `, retry after ${retryAfter}ms` : ''}`));
          } else {
            reject(new Error(`GitHub API request failed with status ${res.statusCode}`));
          }
        });
      });

      req.on('error', (error) => {
        // Detect specific network failures
        const errorCode = (error as any).code;
        if (errorCode === 'ECONNREFUSED') {
          reject(new Error('Network error: Connection refused'));
        } else if (errorCode === 'ETIMEDOUT' || errorCode === 'ESOCKETTIMEDOUT') {
          reject(new Error('Network error: Timeout'));
        } else {
          reject(new Error(`Network error: ${error.message}`));
        }
      });

      req.on('timeout', () => {
        req.destroy();
        reject(new Error('Network error: Timeout'));
      });

      req.end();
    });
  }

  /**
   * Determine if an error is retryable
   * @param errorMessage - Error message to check
   * @returns True if error should be retried
   */
  private isRetryableError(errorMessage: string): boolean {
    // Retry on network failures and rate limiting
    return errorMessage.includes('Network error') || 
           errorMessage.includes('Timeout') ||
           errorMessage.includes('Connection refused') ||
           errorMessage.includes('Rate limit exceeded');
  }

  /**
   * Extract Retry-After header value in milliseconds
   * @param headers - HTTP response headers
   * @returns Retry delay in milliseconds, or null if not present
   */
  private getRetryAfter(headers: any): number | null {
    if (!headers) {
      return null;
    }
    
    const retryAfter = headers['retry-after'];
    if (!retryAfter) {
      return null;
    }

    // Retry-After can be in seconds (number) or HTTP date
    const seconds = parseInt(retryAfter, 10);
    if (!isNaN(seconds)) {
      return seconds * 1000; // Convert to milliseconds
    }

    // Try parsing as date
    const date = new Date(retryAfter);
    if (!isNaN(date.getTime())) {
      return Math.max(0, date.getTime() - Date.now());
    }

    return null;
  }

  /**
   * Sleep for specified milliseconds
   * @param ms - Milliseconds to sleep
   */
  private sleep(ms: number): Promise<void> {
    return new Promise(resolve => setTimeout(resolve, ms));
  }

  /**
   * Handle rate limiting from GitHub API
   * Respects Retry-After header if present
   * @param retryAfterMs - Milliseconds to wait before retrying
   */
  async handleRateLimit(retryAfterMs?: number): Promise<void> {
    const delay = retryAfterMs || 60000; // Default to 60 seconds if not specified
    await this.sleep(delay);
  }
}
