/**
 * Unit tests for CacheManager
 * Tests cache expiration, size limits, and key generation
 * 
 * Requirements: 3.3
 */

import { CacheManager } from './cache-manager';
import { VersionInfo } from '../types';

describe('CacheManager', () => {
  let cacheManager: CacheManager;

  beforeEach(() => {
    cacheManager = new CacheManager();
  });

  describe('get() and set()', () => {
    it('should store and retrieve version info', () => {
      const key = 'actions/checkout';
      const versionInfo: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        releaseDate: new Date('2023-01-01'),
        cached: false,
      };

      cacheManager.set(key, versionInfo, 3600);
      const retrieved = cacheManager.get(key);

      expect(retrieved).not.toBeNull();
      expect(retrieved?.latestVersion).toBe('v4.0.0');
      expect(retrieved?.latestVersionType).toBe('tag');
      expect(retrieved?.cached).toBe(true);
      expect(retrieved?.cacheExpiry).toBeDefined();
    });

    it('should return null for non-existent key', () => {
      const retrieved = cacheManager.get('non/existent');
      expect(retrieved).toBeNull();
    });

    it('should update existing cache entry', () => {
      const key = 'actions/setup-node';
      const versionInfo1: VersionInfo = {
        latestVersion: 'v3.0.0',
        latestVersionType: 'tag',
        cached: false,
      };
      const versionInfo2: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      cacheManager.set(key, versionInfo1, 3600);
      cacheManager.set(key, versionInfo2, 3600);
      
      const retrieved = cacheManager.get(key);
      expect(retrieved?.latestVersion).toBe('v4.0.0');
    });

    it('should handle multiple different keys', () => {
      const key1 = 'actions/checkout';
      const key2 = 'actions/setup-node';
      const versionInfo1: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };
      const versionInfo2: VersionInfo = {
        latestVersion: 'v3.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      cacheManager.set(key1, versionInfo1, 3600);
      cacheManager.set(key2, versionInfo2, 3600);

      expect(cacheManager.get(key1)?.latestVersion).toBe('v4.0.0');
      expect(cacheManager.get(key2)?.latestVersion).toBe('v3.0.0');
    });

    it('should set cached flag to true', () => {
      const key = 'actions/checkout';
      const versionInfo: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      cacheManager.set(key, versionInfo, 3600);
      const retrieved = cacheManager.get(key);

      expect(retrieved?.cached).toBe(true);
    });

    it('should set cacheExpiry to future date', () => {
      const key = 'actions/checkout';
      const versionInfo: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };
      const ttl = 3600; // 1 hour

      const beforeSet = Date.now();
      cacheManager.set(key, versionInfo, ttl);
      const afterSet = Date.now();
      
      const retrieved = cacheManager.get(key);

      expect(retrieved?.cacheExpiry).toBeDefined();
      if (retrieved?.cacheExpiry) {
        const expiryTime = retrieved.cacheExpiry.getTime();
        expect(expiryTime).toBeGreaterThanOrEqual(beforeSet + ttl * 1000);
        expect(expiryTime).toBeLessThanOrEqual(afterSet + ttl * 1000);
      }
    });
  });

  describe('cache expiration', () => {
    it('should return null for expired entry', (done) => {
      const key = 'actions/checkout';
      const versionInfo: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      // Set with very short TTL (50ms)
      cacheManager.set(key, versionInfo, 0.05);

      // Verify it's initially available
      expect(cacheManager.get(key)).not.toBeNull();

      // Wait for expiration
      setTimeout(() => {
        const retrieved = cacheManager.get(key);
        expect(retrieved).toBeNull();
        done();
      }, 100);
    });

    it('should remove expired entry from cache on get', (done) => {
      const key = 'actions/checkout';
      const versionInfo: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      cacheManager.set(key, versionInfo, 0.05);

      setTimeout(() => {
        // First get should return null and remove the entry
        cacheManager.get(key);
        
        // Second get should also return null (entry was removed)
        const retrieved = cacheManager.get(key);
        expect(retrieved).toBeNull();
        done();
      }, 100);
    });

    it('should not expire entry before TTL', () => {
      const key = 'actions/checkout';
      const versionInfo: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      // Set with 10 second TTL
      cacheManager.set(key, versionInfo, 10);

      // Should still be available immediately
      const retrieved = cacheManager.get(key);
      expect(retrieved).not.toBeNull();
      expect(retrieved?.latestVersion).toBe('v4.0.0');
    });
  });

  describe('cache size limits', () => {
    it('should enforce maximum cache size of 1000 entries', () => {
      const maxSize = 1000;
      const entriesToAdd = maxSize + 10;

      // Add more than max entries
      for (let i = 0; i < entriesToAdd; i++) {
        const key = `owner${i}/repo${i}`;
        const versionInfo: VersionInfo = {
          latestVersion: `v1.0.${i}`,
          latestVersionType: 'tag',
          cached: false,
        };
        cacheManager.set(key, versionInfo, 3600);
      }

      // Count how many entries are still retrievable
      let count = 0;
      for (let i = 0; i < entriesToAdd; i++) {
        const key = `owner${i}/repo${i}`;
        if (cacheManager.get(key) !== null) {
          count++;
        }
      }

      // Should not exceed max size
      expect(count).toBeLessThanOrEqual(maxSize);
    });

    it('should evict oldest entry when cache is full', () => {
      const maxSize = 1000;

      // Fill cache to max
      for (let i = 0; i < maxSize; i++) {
        const key = `owner${i}/repo${i}`;
        const versionInfo: VersionInfo = {
          latestVersion: `v1.0.${i}`,
          latestVersionType: 'tag',
          cached: false,
        };
        cacheManager.set(key, versionInfo, 3600);
      }

      // Add one more entry
      const newKey = 'new/repo';
      const newVersionInfo: VersionInfo = {
        latestVersion: 'v2.0.0',
        latestVersionType: 'tag',
        cached: false,
      };
      cacheManager.set(newKey, newVersionInfo, 3600);

      // New entry should be present
      expect(cacheManager.get(newKey)).not.toBeNull();

      // First entry should have been evicted
      const firstKey = 'owner0/repo0';
      expect(cacheManager.get(firstKey)).toBeNull();
    });

    it('should not evict entry when updating existing key', () => {
      const maxSize = 1000;

      // Fill cache to max
      for (let i = 0; i < maxSize; i++) {
        const key = `owner${i}/repo${i}`;
        const versionInfo: VersionInfo = {
          latestVersion: `v1.0.${i}`,
          latestVersionType: 'tag',
          cached: false,
        };
        cacheManager.set(key, versionInfo, 3600);
      }

      // Update an existing entry
      const existingKey = 'owner500/repo500';
      const updatedVersionInfo: VersionInfo = {
        latestVersion: 'v2.0.0',
        latestVersionType: 'tag',
        cached: false,
      };
      cacheManager.set(existingKey, updatedVersionInfo, 3600);

      // Updated entry should have new value
      expect(cacheManager.get(existingKey)?.latestVersion).toBe('v2.0.0');

      // No entries should have been evicted
      let count = 0;
      for (let i = 0; i < maxSize; i++) {
        const key = `owner${i}/repo${i}`;
        if (cacheManager.get(key) !== null) {
          count++;
        }
      }
      expect(count).toBe(maxSize);
    });
  });

  describe('cache key generation', () => {
    it('should use owner/repo format as cache key', () => {
      const key = 'actions/checkout';
      const versionInfo: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      cacheManager.set(key, versionInfo, 3600);
      
      // Should be retrievable with same key
      expect(cacheManager.get(key)).not.toBeNull();
      
      // Should not be retrievable with different key
      expect(cacheManager.get('actions/checkout-v2')).toBeNull();
    });

    it('should treat keys as case-sensitive', () => {
      const key1 = 'actions/checkout';
      const key2 = 'Actions/Checkout';
      const versionInfo1: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };
      const versionInfo2: VersionInfo = {
        latestVersion: 'v3.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      cacheManager.set(key1, versionInfo1, 3600);
      cacheManager.set(key2, versionInfo2, 3600);

      // Should be stored as separate entries
      expect(cacheManager.get(key1)?.latestVersion).toBe('v4.0.0');
      expect(cacheManager.get(key2)?.latestVersion).toBe('v3.0.0');
    });

    it('should handle keys with special characters', () => {
      const key = 'my-org/my-repo_v2';
      const versionInfo: VersionInfo = {
        latestVersion: 'v1.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      cacheManager.set(key, versionInfo, 3600);
      expect(cacheManager.get(key)).not.toBeNull();
    });
  });

  describe('clear()', () => {
    it('should remove all cached entries', () => {
      const keys = ['actions/checkout', 'actions/setup-node', 'actions/upload-artifact'];
      const versionInfo: VersionInfo = {
        latestVersion: 'v1.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      // Add multiple entries
      keys.forEach(key => {
        cacheManager.set(key, versionInfo, 3600);
      });

      // Verify entries exist
      keys.forEach(key => {
        expect(cacheManager.get(key)).not.toBeNull();
      });

      // Clear cache
      cacheManager.clear();

      // Verify all entries are gone
      keys.forEach(key => {
        expect(cacheManager.get(key)).toBeNull();
      });
    });

    it('should allow adding entries after clear', () => {
      const key = 'actions/checkout';
      const versionInfo: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      cacheManager.set(key, versionInfo, 3600);
      cacheManager.clear();
      
      // Add new entry after clear
      cacheManager.set(key, versionInfo, 3600);
      expect(cacheManager.get(key)).not.toBeNull();
    });
  });

  describe('prune()', () => {
    it('should remove only expired entries', (done) => {
      const key1 = 'actions/checkout';
      const key2 = 'actions/setup-node';
      const versionInfo1: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };
      const versionInfo2: VersionInfo = {
        latestVersion: 'v3.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      // Set one entry with short TTL (expired)
      cacheManager.set(key1, versionInfo1, 0.05);
      
      // Set another entry with long TTL (not expired)
      cacheManager.set(key2, versionInfo2, 3600);

      setTimeout(() => {
        // Prune expired entries
        cacheManager.prune();

        // Expired entry should be gone
        expect(cacheManager.get(key1)).toBeNull();

        // Non-expired entry should still be there
        expect(cacheManager.get(key2)).not.toBeNull();
        done();
      }, 100);
    });

    it('should not remove non-expired entries', () => {
      const keys = ['actions/checkout', 'actions/setup-node', 'actions/upload-artifact'];
      const versionInfo: VersionInfo = {
        latestVersion: 'v1.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      // Add multiple entries with long TTL
      keys.forEach(key => {
        cacheManager.set(key, versionInfo, 3600);
      });

      // Prune (should not remove anything)
      cacheManager.prune();

      // All entries should still be there
      keys.forEach(key => {
        expect(cacheManager.get(key)).not.toBeNull();
      });
    });

    it('should handle empty cache', () => {
      // Should not throw error on empty cache
      expect(() => cacheManager.prune()).not.toThrow();
    });

    it('should handle cache with all expired entries', (done) => {
      const keys = ['actions/checkout', 'actions/setup-node', 'actions/upload-artifact'];
      const versionInfo: VersionInfo = {
        latestVersion: 'v1.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      // Add multiple entries with short TTL
      keys.forEach(key => {
        cacheManager.set(key, versionInfo, 0.05);
      });

      setTimeout(() => {
        // Prune all expired entries
        cacheManager.prune();

        // All entries should be gone
        keys.forEach(key => {
          expect(cacheManager.get(key)).toBeNull();
        });
        done();
      }, 100);
    });
  });

  describe('edge cases', () => {
    it('should handle empty string as key', () => {
      const versionInfo: VersionInfo = {
        latestVersion: 'v1.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      cacheManager.set('', versionInfo, 3600);
      expect(cacheManager.get('')).not.toBeNull();
    });

    it('should handle very long keys', () => {
      const longKey = 'a'.repeat(1000) + '/' + 'b'.repeat(1000);
      const versionInfo: VersionInfo = {
        latestVersion: 'v1.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      cacheManager.set(longKey, versionInfo, 3600);
      expect(cacheManager.get(longKey)).not.toBeNull();
    });

    it('should handle zero TTL (immediate expiry)', () => {
      const key = 'actions/checkout';
      const versionInfo: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      cacheManager.set(key, versionInfo, 0);
      
      // Should be immediately expired
      const retrieved = cacheManager.get(key);
      expect(retrieved).toBeNull();
    });

    it('should handle very large TTL', () => {
      const key = 'actions/checkout';
      const versionInfo: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      // Set with very large TTL (1 year in seconds)
      const oneYear = 365 * 24 * 60 * 60;
      cacheManager.set(key, versionInfo, oneYear);

      const retrieved = cacheManager.get(key);
      expect(retrieved).not.toBeNull();
      
      if (retrieved?.cacheExpiry) {
        const expiryTime = retrieved.cacheExpiry.getTime();
        const expectedExpiry = Date.now() + oneYear * 1000;
        // Allow 1 second tolerance
        expect(Math.abs(expiryTime - expectedExpiry)).toBeLessThan(1000);
      }
    });

    it('should preserve releaseDate in cached version info', () => {
      const key = 'actions/checkout';
      const releaseDate = new Date('2023-06-15T10:30:00Z');
      const versionInfo: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        releaseDate,
        cached: false,
      };

      cacheManager.set(key, versionInfo, 3600);
      const retrieved = cacheManager.get(key);

      expect(retrieved?.releaseDate).toEqual(releaseDate);
    });

    it('should handle version info without optional fields', () => {
      const key = 'actions/checkout';
      const versionInfo: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false,
      };

      cacheManager.set(key, versionInfo, 3600);
      const retrieved = cacheManager.get(key);

      expect(retrieved).not.toBeNull();
      expect(retrieved?.releaseDate).toBeUndefined();
    });
  });
});
