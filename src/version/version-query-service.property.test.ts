/**
 * Property-based tests for VersionQueryService
 * 
 * **Validates: Requirements 3.1, 3.3**
 */

import * as fc from 'fast-check';
import { VersionQueryService } from './version-query-service';
import { CacheManager } from '../cache/cache-manager';
import { RateLimiter } from '../rate-limiter/rate-limiter';
import { SemanticVersionComparator } from './semantic-version-comparator';
import { ReleaseInfo } from '../types';

describe('VersionQueryService - Property-Based Tests', () => {
  describe('Property 6: Cache TTL Enforcement', () => {
    /**
     * **Validates: Requirements 3.3**
     * 
     * For any cached version information, retrieving the same action's version
     * within the cache TTL should return the cached data without making a new
     * marketplace request.
     */
    it('should return cached data within TTL without marketplace request', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 1, maxLength: 20 }).filter(s => !s.includes('/')),
          fc.string({ minLength: 1, maxLength: 20 }).filter(s => !s.includes('/')),
          fc.date({ min: new Date(), max: new Date(Date.now() + 7200000) }), // Future date within 2 hours
          async (owner, repo, releaseDate) => {
            // Arrange
            const cacheManager = new CacheManager();
            let marketplaceCallCount = 0;
            
            const mockMarketplaceClient = {
              fetchLatestRelease: jest.fn().mockImplementation(async () => {
                marketplaceCallCount++;
                return {
                  tagName: 'v1.0.0',
                  publishedAt: releaseDate,
                  isPrerelease: false,
                } as ReleaseInfo;
              }),
              handleRateLimit: jest.fn(),
            } as any;

            const service = new VersionQueryService(
              cacheManager,
              new RateLimiter(),
              mockMarketplaceClient,
              new SemanticVersionComparator()
            );

            // Act - First call should hit marketplace
            const firstResult = await service.getLatestVersion(owner, repo);
            const firstCallCount = marketplaceCallCount;

            // Act - Second call within TTL should use cache
            const secondResult = await service.getLatestVersion(owner, repo);
            const secondCallCount = marketplaceCallCount;

            // Assert
            expect(firstCallCount).toBe(1); // First call hits marketplace
            expect(secondCallCount).toBe(1); // Second call uses cache, no additional marketplace call
            expect(firstResult.latestVersion).toBe('v1.0.0');
            expect(secondResult.latestVersion).toBe('v1.0.0');
            expect(secondResult.cached).toBe(true); // Second result is from cache
          }
        ),
        { numRuns: 20 }
      );
    });
  });

  describe('Version Comparison Properties', () => {
    /**
     * For any two versions where current equals latest, isUpToDate should be true
     * and upgradeAvailable should be false
     */
    it('should correctly identify when versions are equal', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1, maxLength: 20 }),
          (version) => {
            // Arrange
            const service = new VersionQueryService();

            // Act
            const result = service.compareVersions(version, version);

            // Assert
            expect(result.isUpToDate).toBe(true);
            expect(result.upgradeAvailable).toBe(false);
            expect(result.currentVersion).toBe(version);
            expect(result.latestVersion).toBe(version);
          }
        ),
        { numRuns: 50 }
      );
    });

    /**
     * For any version comparison, isUpToDate and upgradeAvailable should be mutually exclusive
     */
    it('should have mutually exclusive isUpToDate and upgradeAvailable flags', () => {
      fc.assert(
        fc.property(
          fc.string({ minLength: 1, maxLength: 20 }),
          fc.string({ minLength: 1, maxLength: 20 }),
          (current, latest) => {
            // Arrange
            const service = new VersionQueryService();

            // Act
            const result = service.compareVersions(current, latest);

            // Assert - Both cannot be true at the same time
            expect(result.isUpToDate && result.upgradeAvailable).toBe(false);
          }
        ),
        { numRuns: 50 }
      );
    });
  });

  describe('Cache Key Generation', () => {
    /**
     * For any owner/repo combination, the cache key should be consistent
     * and follow the format "owner/repo"
     */
    it('should generate consistent cache keys for same owner/repo', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 1, maxLength: 20 }).filter(s => !s.includes('/')),
          fc.string({ minLength: 1, maxLength: 20 }).filter(s => !s.includes('/')),
          async (owner, repo) => {
            // Arrange
            const cacheManager = new CacheManager();
            const mockMarketplaceClient = {
              fetchLatestRelease: jest.fn().mockResolvedValue({
                tagName: 'v1.0.0',
                publishedAt: new Date(),
                isPrerelease: false,
              }),
              handleRateLimit: jest.fn(),
            } as any;

            const service = new VersionQueryService(
              cacheManager,
              new RateLimiter(),
              mockMarketplaceClient,
              new SemanticVersionComparator()
            );

            // Act - Query twice
            await service.getLatestVersion(owner, repo);
            const cachedResult = await service.getLatestVersion(owner, repo);

            // Assert - Second call should return cached data
            expect(cachedResult.cached).toBe(true);
            expect(mockMarketplaceClient.fetchLatestRelease).toHaveBeenCalledTimes(1);
          }
        ),
        { numRuns: 20 }
      );
    });
  });

  describe('Rate Limiter Integration', () => {
    /**
     * For any marketplace request, the rate limiter should be acquired before
     * the request and released after, even if the request fails
     */
    it('should always release rate limiter after marketplace request', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 1, maxLength: 20 }).filter(s => !s.includes('/')),
          fc.string({ minLength: 1, maxLength: 20 }).filter(s => !s.includes('/')),
          fc.boolean(), // Whether the request should succeed or fail
          async (owner, repo, shouldSucceed) => {
            // Arrange
            const rateLimiter = new RateLimiter();
            const acquireSpy = jest.spyOn(rateLimiter, 'acquire');
            const releaseSpy = jest.spyOn(rateLimiter, 'release');

            const mockMarketplaceClient = {
              fetchLatestRelease: jest.fn().mockImplementation(async () => {
                if (shouldSucceed) {
                  return {
                    tagName: 'v1.0.0',
                    publishedAt: new Date(),
                    isPrerelease: false,
                  } as ReleaseInfo;
                } else {
                  throw new Error('Network error');
                }
              }),
              handleRateLimit: jest.fn(),
            } as any;

            const service = new VersionQueryService(
              new CacheManager(),
              rateLimiter,
              mockMarketplaceClient,
              new SemanticVersionComparator()
            );

            // Act
            try {
              await service.getLatestVersion(owner, repo);
            } catch (error) {
              // Expected for failure case
            }

            // Assert - Rate limiter should be acquired and released
            expect(acquireSpy).toHaveBeenCalled();
            expect(releaseSpy).toHaveBeenCalled();
            
            // Cleanup
            acquireSpy.mockRestore();
            releaseSpy.mockRestore();
          }
        ),
        { numRuns: 20 }
      );
    });
  });

  describe('Clear Cache Behavior', () => {
    /**
     * For any cached data, clearing the cache should force a new marketplace
     * request on the next query
     */
    it('should force marketplace request after cache clear', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.string({ minLength: 1, maxLength: 20 }).filter(s => !s.includes('/')),
          fc.string({ minLength: 1, maxLength: 20 }).filter(s => !s.includes('/')),
          async (owner, repo) => {
            // Arrange
            let callCount = 0;
            const mockMarketplaceClient = {
              fetchLatestRelease: jest.fn().mockImplementation(async () => {
                callCount++;
                return {
                  tagName: `v1.0.${callCount}`,
                  publishedAt: new Date(),
                  isPrerelease: false,
                } as ReleaseInfo;
              }),
              handleRateLimit: jest.fn(),
            } as any;

            const service = new VersionQueryService(
              new CacheManager(),
              new RateLimiter(),
              mockMarketplaceClient,
              new SemanticVersionComparator()
            );

            // Act
            const firstResult = await service.getLatestVersion(owner, repo);
            service.clearCache();
            const secondResult = await service.getLatestVersion(owner, repo);

            // Assert
            expect(callCount).toBe(2); // Both calls should hit marketplace
            expect(firstResult.latestVersion).toBe('v1.0.1');
            expect(secondResult.latestVersion).toBe('v1.0.2');
            expect(firstResult.cached).toBe(false);
            expect(secondResult.cached).toBe(false);
          }
        ),
        { numRuns: 20 }
      );
    });
  });

  describe('Property 18: Concurrent Request Limiting', () => {
    /**
     * **Validates: Requirements 9.4**
     * 
     * For any set of marketplace requests initiated simultaneously, no more than 5
     * should be in-flight at the same time, with others waiting for available slots.
     */
    it('should limit concurrent requests to maximum of 5', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 6, max: 15 }), // Number of concurrent requests (always > 5)
          async (numRequests) => {
            // Arrange
            let maxConcurrent = 0;
            let currentConcurrent = 0;

            // Mock rate limiter to not interfere with concurrent limiting test
            const mockRateLimiter = {
              acquire: jest.fn().mockResolvedValue(undefined),
              release: jest.fn(),
              getQueueSize: jest.fn().mockReturnValue(0),
            } as any;

            const mockMarketplaceClient = {
              fetchLatestRelease: jest.fn().mockImplementation(async () => {
                currentConcurrent++;
                maxConcurrent = Math.max(maxConcurrent, currentConcurrent);
                await new Promise(resolve => setTimeout(resolve, 10)); // Simulate async work
                currentConcurrent--;
                return {
                  tagName: 'v1.0.0',
                  publishedAt: new Date(),
                  isPrerelease: false,
                } as ReleaseInfo;
              }),
              handleRateLimit: jest.fn(),
            } as any;

            const service = new VersionQueryService(
              new CacheManager(),
              mockRateLimiter,
              mockMarketplaceClient,
              new SemanticVersionComparator()
            );

            // Act - Initiate multiple concurrent requests
            const promises = Array.from({ length: numRequests }, (_, i) =>
              service.getLatestVersion('owner', `repo-${i}`)
            );
            await Promise.all(promises);

            // Assert - Maximum concurrent requests should not exceed 5
            expect(maxConcurrent).toBeLessThanOrEqual(5);
            expect(maxConcurrent).toBeGreaterThan(0);
          }
        ),
        { numRuns: 20 }
      );
    }, 30000);

    /**
     * For any set of concurrent requests, all requests should eventually complete
     * even when the concurrent limit is reached
     */
    it('should process all queued requests eventually', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 20 }),
          async (numRequests) => {
            // Arrange
            const completedRequests: string[] = [];

            // Mock rate limiter to not interfere
            const mockRateLimiter = {
              acquire: jest.fn().mockResolvedValue(undefined),
              release: jest.fn(),
              getQueueSize: jest.fn().mockReturnValue(0),
            } as any;

            const mockMarketplaceClient = {
              fetchLatestRelease: jest.fn().mockImplementation(async (_owner, repo) => {
                await new Promise(resolve => setTimeout(resolve, 5));
                completedRequests.push(repo);
                return {
                  tagName: 'v1.0.0',
                  publishedAt: new Date(),
                  isPrerelease: false,
                } as ReleaseInfo;
              }),
              handleRateLimit: jest.fn(),
            } as any;

            const service = new VersionQueryService(
              new CacheManager(),
              mockRateLimiter,
              mockMarketplaceClient,
              new SemanticVersionComparator()
            );

            // Act
            const promises = Array.from({ length: numRequests }, (_, i) =>
              service.getLatestVersion('owner', `repo-${i}`)
            );
            await Promise.all(promises);

            // Assert - All requests should complete
            expect(completedRequests.length).toBe(numRequests);
            expect(service.getActiveConcurrentRequests()).toBe(0);
            expect(service.getConcurrentQueueSize()).toBe(0);
          }
        ),
        { numRuns: 20 }
      );
    }, 30000);

    /**
     * For any failed request, the concurrent slot should be released
     * allowing other requests to proceed
     */
    it('should release concurrent slot on request failure', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 1, max: 10 }),
          async (numRequests) => {
            // Arrange
            // Mock rate limiter to not interfere
            const mockRateLimiter = {
              acquire: jest.fn().mockResolvedValue(undefined),
              release: jest.fn(),
              getQueueSize: jest.fn().mockReturnValue(0),
            } as any;

            const mockMarketplaceClient = {
              fetchLatestRelease: jest.fn().mockRejectedValue(new Error('Network error')),
              handleRateLimit: jest.fn(),
            } as any;

            const service = new VersionQueryService(
              new CacheManager(),
              mockRateLimiter,
              mockMarketplaceClient,
              new SemanticVersionComparator()
            );

            // Act - All requests will fail
            const promises = Array.from({ length: numRequests }, (_, i) =>
              service.getLatestVersion('owner', `repo-${i}`).catch(() => null)
            );
            await Promise.all(promises);

            // Assert - All concurrent slots should be released
            expect(service.getActiveConcurrentRequests()).toBe(0);
            expect(service.getConcurrentQueueSize()).toBe(0);
          }
        ),
        { numRuns: 20 }
      );
    });
  });
});
