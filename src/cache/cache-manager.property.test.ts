/**
 * Property-based tests for CacheManager
 * 
 * **Validates: Requirements 3.3**
 * 
 * Feature: github-actions-version-lens, Property 6: For any cached version info, retrieving within TTL should return cached data without new request
 */

import * as fc from 'fast-check';
import { CacheManager } from './cache-manager';
import { VersionInfo } from '../types';

describe('CacheManager - Property Tests', () => {
  let cacheManager: CacheManager;

  beforeEach(() => {
    cacheManager = new CacheManager();
  });

  describe('Property 6: Cache TTL Enforcement', () => {
    /**
     * Arbitrary generator for cache keys (owner/repo format)
     */
    const cacheKeyArbitrary = fc.tuple(
      fc.stringMatching(/^[a-zA-Z0-9_-]+$/),
      fc.stringMatching(/^[a-zA-Z0-9_-]+$/)
    ).map(([owner, repo]) => `${owner}/${repo}`);

    /**
     * Arbitrary generator for version strings
     */
    const versionStringArbitrary = fc.oneof(
      fc.tuple(
        fc.integer({ min: 0, max: 99 }),
        fc.integer({ min: 0, max: 99 }),
        fc.integer({ min: 0, max: 99 })
      ).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
      fc.stringMatching(/^[a-zA-Z0-9_.-]+$/)
    );

    /**
     * Arbitrary generator for VersionInfo objects
     */
    const versionInfoArbitrary = fc.record({
      latestVersion: versionStringArbitrary,
      latestVersionType: fc.constantFrom('tag' as const, 'branch' as const),
      releaseDate: fc.option(fc.date(), { nil: undefined }),
      cached: fc.constant(false), // Will be set to true by cache manager
      cacheExpiry: fc.constant(undefined), // Will be set by cache manager
    });

    /**
     * Arbitrary generator for TTL values (1 second to 1 hour)
     */
    const ttlArbitrary = fc.integer({ min: 1, max: 3600 });

    it('should return cached data when retrieved within TTL', () => {
      fc.assert(
        fc.property(
          cacheKeyArbitrary,
          versionInfoArbitrary,
          ttlArbitrary,
          (key, versionInfo, ttl) => {
            // Store the version info in cache
            cacheManager.set(key, versionInfo, ttl);

            // Immediately retrieve it (within TTL)
            const retrieved = cacheManager.get(key);

            // Should return the cached data
            expect(retrieved).not.toBeNull();
            
            if (retrieved) {
              // Should have cached flag set to true
              expect(retrieved.cached).toBe(true);
              
              // Should have cacheExpiry set
              expect(retrieved.cacheExpiry).toBeDefined();
              
              // Core version info should match
              expect(retrieved.latestVersion).toBe(versionInfo.latestVersion);
              expect(retrieved.latestVersionType).toBe(versionInfo.latestVersionType);
              
              // Cache expiry should be in the future
              if (retrieved.cacheExpiry) {
                expect(retrieved.cacheExpiry.getTime()).toBeGreaterThan(Date.now());
              }
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should return null for non-existent keys', () => {
      fc.assert(
        fc.property(cacheKeyArbitrary, (key) => {
          // Try to retrieve a key that was never set
          const retrieved = cacheManager.get(key);

          // Should return null
          expect(retrieved).toBeNull();
        }),
        { numRuns: 25 }
      );
    });

    it('should return null for expired entries', () => {
      fc.assert(
        fc.property(
          cacheKeyArbitrary,
          versionInfoArbitrary,
          (key, versionInfo) => {
            // Use a very short TTL (0 seconds means immediate expiry)
            const ttl = 0;
            
            // Store the version info in cache
            cacheManager.set(key, versionInfo, ttl);

            // Wait a tiny bit to ensure expiry
            const start = Date.now();
            while (Date.now() - start < 10) {
              // Busy wait for 10ms
            }

            // Try to retrieve it (should be expired)
            const retrieved = cacheManager.get(key);

            // Should return null because entry is expired
            expect(retrieved).toBeNull();
          }
        ),
        { numRuns: 10 } // Fewer runs because of the wait
      );
    });

    it('should allow updating existing cache entries', () => {
      fc.assert(
        fc.property(
          cacheKeyArbitrary,
          versionInfoArbitrary,
          versionInfoArbitrary,
          ttlArbitrary,
          (key, versionInfo1, versionInfo2, ttl) => {
            // Ensure the two version infos are different
            fc.pre(versionInfo1.latestVersion !== versionInfo2.latestVersion);

            // Store first version
            cacheManager.set(key, versionInfo1, ttl);

            // Update with second version
            cacheManager.set(key, versionInfo2, ttl);

            // Retrieve the cached data
            const retrieved = cacheManager.get(key);

            // Should return the second version
            expect(retrieved).not.toBeNull();
            
            if (retrieved) {
              expect(retrieved.latestVersion).toBe(versionInfo2.latestVersion);
              expect(retrieved.latestVersionType).toBe(versionInfo2.latestVersionType);
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should handle multiple different keys independently', () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.tuple(cacheKeyArbitrary, versionInfoArbitrary, ttlArbitrary),
            { minLength: 2, maxLength: 10 }
          ),
          (entries) => {
            // Ensure all keys are unique
            const uniqueKeys = new Set(entries.map(([key]) => key));
            fc.pre(uniqueKeys.size === entries.length);

            // Store all entries
            for (const [key, versionInfo, ttl] of entries) {
              cacheManager.set(key, versionInfo, ttl);
            }

            // Verify all entries can be retrieved independently
            for (const [key, versionInfo] of entries) {
              const retrieved = cacheManager.get(key);
              
              expect(retrieved).not.toBeNull();
              
              if (retrieved) {
                expect(retrieved.latestVersion).toBe(versionInfo.latestVersion);
                expect(retrieved.latestVersionType).toBe(versionInfo.latestVersionType);
              }
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should clear all entries when clear() is called', () => {
      fc.assert(
        fc.property(
          fc.array(
            fc.tuple(cacheKeyArbitrary, versionInfoArbitrary, ttlArbitrary),
            { minLength: 1, maxLength: 10 }
          ),
          (entries) => {
            // Ensure all keys are unique
            const uniqueKeys = new Set(entries.map(([key]) => key));
            fc.pre(uniqueKeys.size === entries.length);

            // Store all entries
            for (const [key, versionInfo, ttl] of entries) {
              cacheManager.set(key, versionInfo, ttl);
            }

            // Clear the cache
            cacheManager.clear();

            // Verify all entries are gone
            for (const [key] of entries) {
              const retrieved = cacheManager.get(key);
              expect(retrieved).toBeNull();
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should remove only expired entries when prune() is called', () => {
      fc.assert(
        fc.property(
          cacheKeyArbitrary,
          cacheKeyArbitrary,
          versionInfoArbitrary,
          versionInfoArbitrary,
          ttlArbitrary,
          (key1, key2, versionInfo1, versionInfo2, longTtl) => {
            // Ensure keys are different
            fc.pre(key1 !== key2);

            // Store one entry with very short TTL (expired)
            cacheManager.set(key1, versionInfo1, 0);

            // Store another entry with long TTL (not expired)
            cacheManager.set(key2, versionInfo2, longTtl);

            // Wait a bit to ensure first entry expires
            const start = Date.now();
            while (Date.now() - start < 10) {
              // Busy wait for 10ms
            }

            // Prune expired entries
            cacheManager.prune();

            // First entry should be gone
            const retrieved1 = cacheManager.get(key1);
            expect(retrieved1).toBeNull();

            // Second entry should still be there
            const retrieved2 = cacheManager.get(key2);
            expect(retrieved2).not.toBeNull();
            
            if (retrieved2) {
              expect(retrieved2.latestVersion).toBe(versionInfo2.latestVersion);
            }
          }
        ),
        { numRuns: 10 } // Fewer runs because of the wait
      );
    });

    it('should enforce cache size limit of 1000 entries', () => {
      // This test verifies that the cache doesn't grow beyond 1000 entries
      const maxSize = 1000;
      const entriesToAdd = maxSize + 10;

      // Generate unique keys
      const keys: string[] = [];
      for (let i = 0; i < entriesToAdd; i++) {
        keys.push(`owner${i}/repo${i}`);
      }

      // Add more than max entries
      for (let i = 0; i < entriesToAdd; i++) {
        const versionInfo: VersionInfo = {
          latestVersion: `v1.0.${i}`,
          latestVersionType: 'tag',
          cached: false,
        };
        cacheManager.set(keys[i], versionInfo, 3600);
      }

      // Count how many entries are still retrievable
      let count = 0;
      for (const key of keys) {
        if (cacheManager.get(key) !== null) {
          count++;
        }
      }

      // Should not exceed max size
      expect(count).toBeLessThanOrEqual(maxSize);

      // The most recent entries should still be there
      // (oldest entries should have been evicted)
      const lastKey = keys[entriesToAdd - 1];
      const lastEntry = cacheManager.get(lastKey);
      expect(lastEntry).not.toBeNull();
    });
  });
});
