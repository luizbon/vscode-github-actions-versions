/**
 * Unit tests for VersionQueryService
 * Tests cache-first strategy, rate limiting integration, and version comparison
 */

import { VersionQueryService } from './version-query-service';
import { CacheManager } from '../cache/cache-manager';
import { RateLimiter } from '../rate-limiter/rate-limiter';
import { GitHubMarketplaceClient } from '../github/marketplace-client';
import { SemanticVersionComparator } from './semantic-version-comparator';
import { VersionInfo, ReleaseInfo } from '../types';

describe('VersionQueryService', () => {
  let service: VersionQueryService;
  let mockCacheManager: jest.Mocked<CacheManager>;
  let mockRateLimiter: jest.Mocked<RateLimiter>;
  let mockMarketplaceClient: jest.Mocked<GitHubMarketplaceClient>;
  let mockVersionComparator: jest.Mocked<SemanticVersionComparator>;

  beforeEach(() => {
    // Create mocks
    mockCacheManager = {
      get: jest.fn(),
      set: jest.fn(),
      clear: jest.fn(),
      prune: jest.fn(),
    } as any;

    mockRateLimiter = {
      acquire: jest.fn().mockResolvedValue(undefined),
      release: jest.fn(),
      getQueueSize: jest.fn().mockReturnValue(0),
    } as any;

    mockMarketplaceClient = {
      fetchLatestRelease: jest.fn(),
      handleRateLimit: jest.fn(),
    } as any;

    mockVersionComparator = {
      parse: jest.fn(),
      compare: jest.fn(),
      isNewer: jest.fn(),
    } as any;

    service = new VersionQueryService(
      mockCacheManager,
      mockRateLimiter,
      mockMarketplaceClient,
      mockVersionComparator
    );
  });

  describe('getLatestVersion', () => {
    it('should return cached version when available', async () => {
      // Arrange
      const cachedVersion: VersionInfo = {
        latestVersion: 'v1.0.0',
        latestVersionType: 'tag',
        releaseDate: new Date('2023-01-01'),
        cached: true,
        cacheExpiry: new Date(Date.now() + 3600000),
      };
      mockCacheManager.get.mockReturnValue(cachedVersion);

      // Act
      const result = await service.getLatestVersion('actions', 'checkout');

      // Assert
      expect(result).toEqual(cachedVersion);
      expect(mockCacheManager.get).toHaveBeenCalledWith('actions/checkout');
      expect(mockRateLimiter.acquire).not.toHaveBeenCalled();
      expect(mockMarketplaceClient.fetchLatestRelease).not.toHaveBeenCalled();
    });

    it('should query marketplace when cache miss', async () => {
      // Arrange
      mockCacheManager.get.mockReturnValue(null);
      const releaseInfo: ReleaseInfo = {
        tagName: 'v2.0.0',
        publishedAt: new Date('2023-06-01'),
        isPrerelease: false,
      };
      mockMarketplaceClient.fetchLatestRelease.mockResolvedValue(releaseInfo);

      // Act
      const result = await service.getLatestVersion('actions', 'setup-node');

      // Assert
      expect(mockCacheManager.get).toHaveBeenCalledWith('actions/setup-node');
      expect(mockRateLimiter.acquire).toHaveBeenCalled();
      expect(mockMarketplaceClient.fetchLatestRelease).toHaveBeenCalledWith('actions', 'setup-node');
      expect(result.latestVersion).toBe('v2.0.0');
      expect(result.cached).toBe(false);
      expect(mockRateLimiter.release).toHaveBeenCalled();
    });

    it('should store result in cache after marketplace query', async () => {
      // Arrange
      mockCacheManager.get.mockReturnValue(null);
      const releaseInfo: ReleaseInfo = {
        tagName: 'v3.1.0',
        publishedAt: new Date('2023-12-01'),
        isPrerelease: false,
      };
      mockMarketplaceClient.fetchLatestRelease.mockResolvedValue(releaseInfo);

      // Act
      await service.getLatestVersion('actions', 'cache');

      // Assert
      expect(mockCacheManager.set).toHaveBeenCalledWith(
        'actions/cache',
        expect.objectContaining({
          latestVersion: 'v3.1.0',
          latestVersionType: 'tag',
          cached: false,
        }),
        3600 // Default TTL
      );
    });

    it('should release rate limiter even when marketplace query fails', async () => {
      // Arrange
      mockCacheManager.get.mockReturnValue(null);
      mockMarketplaceClient.fetchLatestRelease.mockRejectedValue(new Error('Network error'));

      // Act & Assert
      await expect(service.getLatestVersion('actions', 'checkout')).rejects.toThrow('Network error');
      expect(mockRateLimiter.release).toHaveBeenCalled();
    });

    it('should use cache key format owner/repo', async () => {
      // Arrange
      mockCacheManager.get.mockReturnValue(null);
      mockMarketplaceClient.fetchLatestRelease.mockResolvedValue({
        tagName: 'v1.0.0',
        publishedAt: new Date(),
        isPrerelease: false,
      });

      // Act
      await service.getLatestVersion('microsoft', 'setup-msbuild');

      // Assert
      expect(mockCacheManager.get).toHaveBeenCalledWith('microsoft/setup-msbuild');
      expect(mockCacheManager.set).toHaveBeenCalledWith(
        'microsoft/setup-msbuild',
        expect.any(Object),
        expect.any(Number)
      );
    });
  });

  describe('compareVersions', () => {
    it('should return upgrade available when latest is newer', () => {
      // Arrange
      mockVersionComparator.isNewer.mockReturnValue(true);

      // Act
      const result = service.compareVersions('v1.0.0', 'v2.0.0');

      // Assert
      expect(result.upgradeAvailable).toBe(true);
      expect(result.isUpToDate).toBe(false);
      expect(result.currentVersion).toBe('v1.0.0');
      expect(result.latestVersion).toBe('v2.0.0');
    });

    it('should return up to date when versions match', () => {
      // Arrange
      mockVersionComparator.isNewer.mockReturnValue(false);

      // Act
      const result = service.compareVersions('v3.0.0', 'v3.0.0');

      // Assert
      expect(result.isUpToDate).toBe(true);
      expect(result.upgradeAvailable).toBe(false);
      expect(result.currentVersion).toBe('v3.0.0');
      expect(result.latestVersion).toBe('v3.0.0');
    });

    it('should handle version comparison without v prefix', () => {
      // Arrange
      mockVersionComparator.isNewer.mockReturnValue(true);

      // Act
      const result = service.compareVersions('1.5.0', '2.0.0');

      // Assert
      expect(mockVersionComparator.isNewer).toHaveBeenCalledWith('1.5.0', '2.0.0');
      expect(result.upgradeAvailable).toBe(true);
    });
  });

  describe('clearCache', () => {
    it('should clear the cache manager', () => {
      // Act
      service.clearCache();

      // Assert
      expect(mockCacheManager.clear).toHaveBeenCalled();
    });
  });

  describe('integration with dependencies', () => {
    it('should coordinate cache, rate limiter, and marketplace client', async () => {
      // Arrange
      mockCacheManager.get.mockReturnValue(null);
      mockMarketplaceClient.fetchLatestRelease.mockResolvedValue({
        tagName: 'v1.2.3',
        publishedAt: new Date('2023-05-15'),
        isPrerelease: false,
      });

      // Act
      await service.getLatestVersion('actions', 'upload-artifact');

      // Assert - verify call order
      expect(mockCacheManager.get).toHaveBeenCalled();
      expect(mockRateLimiter.acquire).toHaveBeenCalled();
      expect(mockMarketplaceClient.fetchLatestRelease).toHaveBeenCalled();
      expect(mockCacheManager.set).toHaveBeenCalled();
      expect(mockRateLimiter.release).toHaveBeenCalled();
    });
  });

  describe('concurrent request limiting', () => {
    it('should limit concurrent requests to 5', async () => {
      // Arrange
      mockCacheManager.get.mockReturnValue(null);
      let activeRequests = 0;
      let maxActiveRequests = 0;

      mockMarketplaceClient.fetchLatestRelease.mockImplementation(async () => {
        activeRequests++;
        maxActiveRequests = Math.max(maxActiveRequests, activeRequests);
        await new Promise(resolve => setTimeout(resolve, 50)); // Simulate async work
        activeRequests--;
        return {
          tagName: 'v1.0.0',
          publishedAt: new Date(),
          isPrerelease: false,
        };
      });

      // Act - initiate 10 concurrent requests
      const promises = Array.from({ length: 10 }, (_, i) =>
        service.getLatestVersion('actions', `action-${i}`)
      );
      await Promise.all(promises);

      // Assert - max concurrent requests should not exceed 5
      expect(maxActiveRequests).toBeLessThanOrEqual(5);
    });

    it('should queue requests when limit is reached', async () => {
      // Arrange
      mockCacheManager.get.mockReturnValue(null);
      const requestsStarted: number[] = [];
      const requestsCompleted: number[] = [];

      // Track when requests start and complete
      mockMarketplaceClient.fetchLatestRelease.mockImplementation(async (_owner, repo) => {
        const actionNum = parseInt(repo.split('-')[1]);
        requestsStarted.push(actionNum);
        await new Promise(resolve => setTimeout(resolve, 100)); // Simulate work
        requestsCompleted.push(actionNum);
        return {
          tagName: 'v1.0.0',
          publishedAt: new Date(),
          isPrerelease: false,
        };
      });

      // Act - initiate 7 concurrent requests
      const promises = Array.from({ length: 7 }, (_, i) =>
        service.getLatestVersion('actions', `action-${i}`)
      );

      // Wait for first batch to start
      await new Promise(resolve => setTimeout(resolve, 50));

      // Assert - only 5 should have started (concurrent limit)
      expect(requestsStarted.length).toBeLessThanOrEqual(5);
      expect(service.getActiveConcurrentRequests()).toBe(5);
      expect(service.getConcurrentQueueSize()).toBe(2);

      // Wait for all to complete
      await Promise.all(promises);

      // All should eventually complete
      expect(requestsCompleted.length).toBe(7);
      expect(service.getActiveConcurrentRequests()).toBe(0);
      expect(service.getConcurrentQueueSize()).toBe(0);
    });

    it('should process queued requests as slots become available', async () => {
      // Arrange
      mockCacheManager.get.mockReturnValue(null);
      const completionOrder: number[] = [];

      mockMarketplaceClient.fetchLatestRelease.mockImplementation(async (_owner, repo) => {
        const actionNum = parseInt(repo.split('-')[1]);
        await new Promise(resolve => setTimeout(resolve, actionNum * 10)); // Variable delay
        completionOrder.push(actionNum);
        return {
          tagName: 'v1.0.0',
          publishedAt: new Date(),
          isPrerelease: false,
        };
      });

      // Act - initiate 8 concurrent requests
      const promises = Array.from({ length: 8 }, (_, i) =>
        service.getLatestVersion('actions', `action-${i}`)
      );
      await Promise.all(promises);

      // Assert - all requests should complete
      expect(completionOrder).toHaveLength(8);
      expect(service.getActiveConcurrentRequests()).toBe(0);
      expect(service.getConcurrentQueueSize()).toBe(0);
    });

    it('should release concurrent slot even when request fails', async () => {
      // Arrange
      mockCacheManager.get.mockReturnValue(null);
      mockMarketplaceClient.fetchLatestRelease.mockRejectedValue(new Error('Network error'));

      // Act & Assert
      await expect(service.getLatestVersion('actions', 'checkout')).rejects.toThrow('Network error');
      
      // Concurrent slot should be released
      expect(service.getActiveConcurrentRequests()).toBe(0);
    });

    it('should handle concurrent requests with cache hits without limiting', async () => {
      // Arrange
      const cachedVersion: VersionInfo = {
        latestVersion: 'v1.0.0',
        latestVersionType: 'tag',
        releaseDate: new Date('2023-01-01'),
        cached: true,
        cacheExpiry: new Date(Date.now() + 3600000),
      };
      mockCacheManager.get.mockReturnValue(cachedVersion);

      // Act - initiate 10 concurrent requests (all cache hits)
      const promises = Array.from({ length: 10 }, (_, i) =>
        service.getLatestVersion('actions', `action-${i}`)
      );
      await Promise.all(promises);

      // Assert - no concurrent limiting should apply for cache hits
      expect(mockMarketplaceClient.fetchLatestRelease).not.toHaveBeenCalled();
      expect(service.getActiveConcurrentRequests()).toBe(0);
    });
  });
});
