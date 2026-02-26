/**
 * Version Query Service
 * Queries GitHub Marketplace for latest action versions
 * 
 * Implementation: Task 8
 */

import { VersionInfo, VersionComparison } from '../types';
import { CacheManager } from '../cache/cache-manager';
import { RateLimiter } from '../rate-limiter/rate-limiter';
import { GitHubMarketplaceClient } from '../github/marketplace-client';
import { SemanticVersionComparator } from './semantic-version-comparator';

export class VersionQueryService {
  private cacheManager: CacheManager;
  private rateLimiter: RateLimiter;
  private marketplaceClient: GitHubMarketplaceClient;
  private versionComparator: SemanticVersionComparator;
  private readonly defaultCacheTTL: number = 3600; // 1 hour in seconds
  private readonly maxConcurrentRequests: number = 5;
  private activeConcurrentRequests: number = 0;
  private concurrentQueue: Array<() => void> = [];

  constructor(
    cacheManager?: CacheManager,
    rateLimiter?: RateLimiter,
    marketplaceClient?: GitHubMarketplaceClient,
    versionComparator?: SemanticVersionComparator
  ) {
    this.cacheManager = cacheManager || new CacheManager();
    this.rateLimiter = rateLimiter || new RateLimiter();
    this.marketplaceClient = marketplaceClient || new GitHubMarketplaceClient();
    this.versionComparator = versionComparator || new SemanticVersionComparator();
  }

  /**
   * Get the latest version for an action
   * Implements cache-first strategy: checks cache before making marketplace requests
   * @param owner - GitHub owner/organization
   * @param repo - Repository name
   * @returns Version information
   */
  async getLatestVersion(owner: string, repo: string): Promise<VersionInfo> {
    // Generate cache key
    const cacheKey = `${owner}/${repo}`;

    // Check cache first
    const cachedVersion = this.cacheManager.get(cacheKey);
    if (cachedVersion) {
      return cachedVersion;
    }

    // Cache miss - acquire concurrent request slot
    await this.acquireConcurrentSlot();

    try {
      // Acquire rate limiter slot
      await this.rateLimiter.acquire();

      try {
        // Query marketplace for latest release
        const releaseInfo = await this.marketplaceClient.fetchLatestRelease(owner, repo);

        // Create version info from release
        const versionInfo: VersionInfo = {
          latestVersion: releaseInfo.tagName,
          latestVersionType: 'tag',
          releaseDate: releaseInfo.publishedAt,
          cached: false
        };

        // Store in cache with configured TTL
        this.cacheManager.set(cacheKey, versionInfo, this.defaultCacheTTL);

        return versionInfo;
      } finally {
        // Always release the rate limiter slot
        this.rateLimiter.release();
      }
    } finally {
      // Always release the concurrent request slot
      this.releaseConcurrentSlot();
    }
  }

  /**
   * Compare current version with latest version
   * @param current - Current version string
   * @param latest - Latest version string
   * @returns Version comparison result
   */
  compareVersions(current: string, latest: string): VersionComparison {
    // Use semantic version comparator to check if latest is newer
    const upgradeAvailable = this.versionComparator.isNewer(current, latest);
    const isUpToDate = !upgradeAvailable && current === latest;

    return {
      isUpToDate,
      currentVersion: current,
      latestVersion: latest,
      upgradeAvailable
    };
  }

  /**
   * Clear the version cache
   */
  clearCache(): void {
    this.cacheManager.clear();
  }

  /**
   * Acquire a concurrent request slot
   * Waits if maximum concurrent requests are already in progress
   */
  private async acquireConcurrentSlot(): Promise<void> {
    if (this.activeConcurrentRequests < this.maxConcurrentRequests) {
      this.activeConcurrentRequests++;
      return Promise.resolve();
    }

    // Queue the request if we're at the limit
    return new Promise<void>((resolve) => {
      this.concurrentQueue.push(resolve);
    });
  }

  /**
   * Release a concurrent request slot
   * Allows queued requests to proceed
   */
  private releaseConcurrentSlot(): void {
    this.activeConcurrentRequests = Math.max(0, this.activeConcurrentRequests - 1);

    // Process next queued request if any
    if (this.concurrentQueue.length > 0) {
      const nextRequest = this.concurrentQueue.shift();
      if (nextRequest) {
        this.activeConcurrentRequests++;
        nextRequest();
      }
    }
  }

  /**
   * Get the number of active concurrent requests
   * @returns Number of requests currently in progress
   */
  getActiveConcurrentRequests(): number {
    return this.activeConcurrentRequests;
  }

  /**
   * Get the number of queued concurrent requests
   * @returns Number of requests waiting for a concurrent slot
   */
  getConcurrentQueueSize(): number {
    return this.concurrentQueue.length;
  }
}
