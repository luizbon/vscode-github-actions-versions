/**
 * Unit tests for SemanticVersionComparator
 * Tests the parse() method for various version formats
 */

import { SemanticVersionComparator } from './semantic-version-comparator';

describe('SemanticVersionComparator', () => {
  let comparator: SemanticVersionComparator;

  beforeEach(() => {
    comparator = new SemanticVersionComparator();
  });

  describe('parse()', () => {
    it('should parse basic semantic version without prefix', () => {
      const result = comparator.parse('1.2.3');
      expect(result).toEqual({
        major: 1,
        minor: 2,
        patch: 3,
        prerelease: undefined,
        buildMetadata: undefined,
      });
    });

    it('should parse semantic version with v prefix', () => {
      const result = comparator.parse('v1.2.3');
      expect(result).toEqual({
        major: 1,
        minor: 2,
        patch: 3,
        prerelease: undefined,
        buildMetadata: undefined,
      });
    });

    it('should parse version with pre-release identifier', () => {
      const result = comparator.parse('v1.0.0-beta.1');
      expect(result).toEqual({
        major: 1,
        minor: 0,
        patch: 0,
        prerelease: 'beta.1',
        buildMetadata: undefined,
      });
    });

    it('should parse version with alpha pre-release', () => {
      const result = comparator.parse('2.0.0-alpha');
      expect(result).toEqual({
        major: 2,
        minor: 0,
        patch: 0,
        prerelease: 'alpha',
        buildMetadata: undefined,
      });
    });

    it('should parse version with rc pre-release', () => {
      const result = comparator.parse('v3.1.0-rc.2');
      expect(result).toEqual({
        major: 3,
        minor: 1,
        patch: 0,
        prerelease: 'rc.2',
        buildMetadata: undefined,
      });
    });

    it('should parse version with build metadata', () => {
      const result = comparator.parse('v1.0.0+20230101');
      expect(result).toEqual({
        major: 1,
        minor: 0,
        patch: 0,
        prerelease: undefined,
        buildMetadata: '20230101',
      });
    });

    it('should parse version with both pre-release and build metadata', () => {
      const result = comparator.parse('v2.1.0-beta.1+exp.sha.5114f85');
      expect(result).toEqual({
        major: 2,
        minor: 1,
        patch: 0,
        prerelease: 'beta.1',
        buildMetadata: 'exp.sha.5114f85',
      });
    });

    it('should return null for invalid version format', () => {
      expect(comparator.parse('invalid')).toBeNull();
      expect(comparator.parse('1.2')).toBeNull();
      expect(comparator.parse('1.2.3.4')).toBeNull();
      expect(comparator.parse('v1.2.x')).toBeNull();
    });

    it('should return null for empty string', () => {
      expect(comparator.parse('')).toBeNull();
    });

    it('should return null for null or undefined', () => {
      expect(comparator.parse(null as any)).toBeNull();
      expect(comparator.parse(undefined as any)).toBeNull();
    });

    it('should handle version with multiple dots in pre-release', () => {
      const result = comparator.parse('1.0.0-beta.1.2.3');
      expect(result).toEqual({
        major: 1,
        minor: 0,
        patch: 0,
        prerelease: 'beta.1.2.3',
        buildMetadata: undefined,
      });
    });

    it('should handle version with hyphens in pre-release', () => {
      const result = comparator.parse('1.0.0-beta-test');
      expect(result).toEqual({
        major: 1,
        minor: 0,
        patch: 0,
        prerelease: 'beta-test',
        buildMetadata: undefined,
      });
    });

    it('should parse large version numbers', () => {
      const result = comparator.parse('v100.200.300');
      expect(result).toEqual({
        major: 100,
        minor: 200,
        patch: 300,
        prerelease: undefined,
        buildMetadata: undefined,
      });
    });
  });

  describe('compare() - pre-release version comparison', () => {
    it('should consider alpha < beta < rc < release', () => {
      const alpha = comparator.parse('1.0.0-alpha');
      const beta = comparator.parse('1.0.0-beta');
      const rc = comparator.parse('1.0.0-rc');
      const release = comparator.parse('1.0.0');

      expect(comparator.compare(alpha!, beta!)).toBe(-1);
      expect(comparator.compare(beta!, rc!)).toBe(-1);
      expect(comparator.compare(rc!, release!)).toBe(-1);
    });

    it('should consider release version greater than pre-release', () => {
      const prerelease = comparator.parse('v1.0.0-beta.1');
      const release = comparator.parse('v1.0.0');

      expect(comparator.compare(prerelease!, release!)).toBe(-1);
      expect(comparator.compare(release!, prerelease!)).toBe(1);
    });

    it('should compare pre-release identifiers lexicographically', () => {
      const beta1 = comparator.parse('1.0.0-beta.1');
      const beta2 = comparator.parse('1.0.0-beta.2');
      const beta10 = comparator.parse('1.0.0-beta.10');

      expect(comparator.compare(beta1!, beta2!)).toBe(-1);
      expect(comparator.compare(beta2!, beta1!)).toBe(1);
      // Lexicographic comparison: "beta.10" < "beta.2"
      expect(comparator.compare(beta10!, beta2!)).toBe(-1);
    });

    it('should handle complex pre-release identifiers', () => {
      const v1 = comparator.parse('1.0.0-alpha.beta');
      const v2 = comparator.parse('1.0.0-alpha.1');
      const v3 = comparator.parse('1.0.0-alpha');

      expect(comparator.compare(v3!, v1!)).toBe(-1);
      expect(comparator.compare(v2!, v1!)).toBe(-1);
    });
  });

  describe('compare() - build metadata handling', () => {
    it('should ignore build metadata in comparison', () => {
      const v1 = comparator.parse('1.0.0+20230101');
      const v2 = comparator.parse('1.0.0+20230102');
      const v3 = comparator.parse('1.0.0');

      // Build metadata should be ignored, so all are equal
      expect(comparator.compare(v1!, v2!)).toBe(0);
      expect(comparator.compare(v1!, v3!)).toBe(0);
      expect(comparator.compare(v2!, v3!)).toBe(0);
    });

    it('should ignore build metadata even with pre-release', () => {
      const v1 = comparator.parse('1.0.0-beta+build1');
      const v2 = comparator.parse('1.0.0-beta+build2');
      const v3 = comparator.parse('1.0.0-beta');

      expect(comparator.compare(v1!, v2!)).toBe(0);
      expect(comparator.compare(v1!, v3!)).toBe(0);
    });
  });

  describe('compare() - invalid version formats', () => {
    it('should handle null versions gracefully in isNewer()', () => {
      expect(comparator.isNewer('invalid', '1.0.0')).toBe(false);
      expect(comparator.isNewer('1.0.0', 'invalid')).toBe(false);
      expect(comparator.isNewer('invalid', 'also-invalid')).toBe(false);
    });

    it('should handle empty strings in isNewer()', () => {
      expect(comparator.isNewer('', '1.0.0')).toBe(false);
      expect(comparator.isNewer('1.0.0', '')).toBe(false);
    });

    it('should handle malformed versions in isNewer()', () => {
      expect(comparator.isNewer('1.2', '1.2.3')).toBe(false);
      expect(comparator.isNewer('1.2.3', '1.2')).toBe(false);
      expect(comparator.isNewer('v1.2.x', 'v1.2.3')).toBe(false);
    });
  });

  describe('isNewer() - edge cases', () => {
    it('should correctly identify newer versions with pre-releases', () => {
      expect(comparator.isNewer('1.0.0-alpha', '1.0.0-beta')).toBe(true);
      expect(comparator.isNewer('1.0.0-beta', '1.0.0')).toBe(true);
      expect(comparator.isNewer('1.0.0', '1.0.0-beta')).toBe(false);
    });

    it('should ignore build metadata when determining newer version', () => {
      expect(comparator.isNewer('1.0.0+build1', '1.0.0+build2')).toBe(false);
      expect(comparator.isNewer('1.0.0', '1.0.0+build1')).toBe(false);
    });

    it('should handle versions with and without v prefix', () => {
      expect(comparator.isNewer('v1.0.0', '1.1.0')).toBe(true);
      expect(comparator.isNewer('1.0.0', 'v1.1.0')).toBe(true);
      expect(comparator.isNewer('v1.0.0', 'v1.0.0')).toBe(false);
    });
  });
});
