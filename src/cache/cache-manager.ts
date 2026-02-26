/**
 * Cache Manager
 * Stores and retrieves cached version information with TTL
 * 
 * Implementation: Task 5
 */

import { VersionInfo, CacheEntry } from '../types';

const MAX_CACHE_SIZE = 1000;

export class CacheManager {
  private cache: Map<string, CacheEntry>;

  constructor() {
    this.cache = new Map();
  }

  /**
   * Get cached version info
   * @param key - Cache key (owner/repo)
   * @returns Cached VersionInfo or null if not found/expired
   */
  get(key: string): VersionInfo | null {
    const entry = this.cache.get(key);
    
    if (!entry) {
      return null;
    }

    // Check if entry has expired
    const now = new Date();
    if (entry.expiry <= now) {
      this.cache.delete(key);
      return null;
    }

    return entry.value;
  }

  /**
   * Store version info in cache
   * @param key - Cache key (owner/repo)
   * @param value - Version info to cache
   * @param ttl - Time to live in seconds
   */
  set(key: string, value: VersionInfo, ttl: number): void {
    // Enforce cache size limit
    if (this.cache.size >= MAX_CACHE_SIZE && !this.cache.has(key)) {
      // Remove oldest entry (first entry in Map)
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }

    const expiry = new Date(Date.now() + ttl * 1000);
    const entry: CacheEntry = {
      key,
      value: {
        ...value,
        cached: true,
        cacheExpiry: expiry
      },
      expiry
    };

    this.cache.set(key, entry);
  }

  /**
   * Clear all cached entries
   */
  clear(): void {
    this.cache.clear();
  }

  /**
   * Remove expired entries from cache
   */
  prune(): void {
    const now = new Date();
    const keysToDelete: string[] = [];

    this.cache.forEach((entry, key) => {
      if (entry.expiry <= now) {
        keysToDelete.push(key);
      }
    });

    keysToDelete.forEach(key => {
      this.cache.delete(key);
    });
  }
}
