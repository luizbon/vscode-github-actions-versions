/**
 * Property-based tests for SemanticVersionComparator
 * 
 * **Validates: Requirements 10.1**
 * 
 * Feature: github-actions-version-lens, Property 19: For any valid semver, parsing then formatting should preserve semantic meaning
 */

import * as fc from 'fast-check';
import { SemanticVersionComparator } from './semantic-version-comparator';

describe('SemanticVersionComparator - Property Tests', () => {
  let comparator: SemanticVersionComparator;

  beforeEach(() => {
    comparator = new SemanticVersionComparator();
  });

  describe('Property 19: Semantic Version Parsing', () => {
    /**
     * Arbitrary generator for valid semantic version numbers (0-999)
     */
    const versionNumberArbitrary = fc.integer({ min: 0, max: 999 });

    /**
     * Arbitrary generator for pre-release identifiers
     * Format: alphanumeric with dots and hyphens (e.g., 'beta.1', 'alpha', 'rc-2')
     */
    const prereleaseArbitrary = fc.oneof(
      fc.constant(undefined),
      fc.stringMatching(/^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/).filter(s => s.length > 0 && s.length < 50)
    );

    /**
     * Arbitrary generator for build metadata
     * Format: alphanumeric with dots and hyphens (e.g., '20230101', 'exp.sha.5114f85')
     */
    const buildMetadataArbitrary = fc.oneof(
      fc.constant(undefined),
      fc.stringMatching(/^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/).filter(s => s.length > 0 && s.length < 50)
    );

    /**
     * Arbitrary generator for 'v' prefix (optional)
     */
    const prefixArbitrary = fc.oneof(
      fc.constant(''),
      fc.constant('v')
    );

    /**
     * Arbitrary generator for complete semantic version strings
     */
    const semverArbitrary = fc.tuple(
      prefixArbitrary,
      versionNumberArbitrary,
      versionNumberArbitrary,
      versionNumberArbitrary,
      prereleaseArbitrary,
      buildMetadataArbitrary
    ).map(([prefix, major, minor, patch, prerelease, buildMetadata]) => {
      let version = `${prefix}${major}.${minor}.${patch}`;
      if (prerelease) {
        version += `-${prerelease}`;
      }
      if (buildMetadata) {
        version += `+${buildMetadata}`;
      }
      return version;
    });

    it('should parse any valid semver string and extract correct components', () => {
      fc.assert(
        fc.property(
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          prefixArbitrary,
          prereleaseArbitrary,
          buildMetadataArbitrary,
          (major, minor, patch, prefix, prerelease, buildMetadata) => {
            // Construct version string
            let versionString = `${prefix}${major}.${minor}.${patch}`;
            if (prerelease) {
              versionString += `-${prerelease}`;
            }
            if (buildMetadata) {
              versionString += `+${buildMetadata}`;
            }

            // Parse the version
            const parsed = comparator.parse(versionString);

            // Should successfully parse
            expect(parsed).not.toBeNull();
            
            if (parsed) {
              // Verify all components are correctly extracted
              expect(parsed.major).toBe(major);
              expect(parsed.minor).toBe(minor);
              expect(parsed.patch).toBe(patch);
              expect(parsed.prerelease).toBe(prerelease);
              expect(parsed.buildMetadata).toBe(buildMetadata);
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should preserve semantic meaning when parsing and formatting', () => {
      fc.assert(
        fc.property(semverArbitrary, (versionString) => {
          // Parse the version
          const parsed = comparator.parse(versionString);

          // Should successfully parse
          expect(parsed).not.toBeNull();

          if (parsed) {
            // Reconstruct version string from parsed components
            let reconstructed = `${parsed.major}.${parsed.minor}.${parsed.patch}`;
            if (parsed.prerelease) {
              reconstructed += `-${parsed.prerelease}`;
            }
            if (parsed.buildMetadata) {
              reconstructed += `+${parsed.buildMetadata}`;
            }

            // Parse the reconstructed version
            const reparsed = comparator.parse(reconstructed);

            // Should parse successfully
            expect(reparsed).not.toBeNull();

            if (reparsed) {
              // Semantic components should be identical
              expect(reparsed.major).toBe(parsed.major);
              expect(reparsed.minor).toBe(parsed.minor);
              expect(reparsed.patch).toBe(parsed.patch);
              expect(reparsed.prerelease).toBe(parsed.prerelease);
              expect(reparsed.buildMetadata).toBe(parsed.buildMetadata);
            }
          }
        }),
        { numRuns: 25 }
      );
    });

    it('should handle version strings with or without v prefix consistently', () => {
      fc.assert(
        fc.property(
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          prereleaseArbitrary,
          buildMetadataArbitrary,
          (major, minor, patch, prerelease, buildMetadata) => {
            // Construct version without prefix
            let versionWithoutPrefix = `${major}.${minor}.${patch}`;
            if (prerelease) {
              versionWithoutPrefix += `-${prerelease}`;
            }
            if (buildMetadata) {
              versionWithoutPrefix += `+${buildMetadata}`;
            }

            // Construct version with prefix
            const versionWithPrefix = `v${versionWithoutPrefix}`;

            // Parse both versions
            const parsedWithout = comparator.parse(versionWithoutPrefix);
            const parsedWith = comparator.parse(versionWithPrefix);

            // Both should parse successfully
            expect(parsedWithout).not.toBeNull();
            expect(parsedWith).not.toBeNull();

            if (parsedWithout && parsedWith) {
              // Should produce identical results
              expect(parsedWith.major).toBe(parsedWithout.major);
              expect(parsedWith.minor).toBe(parsedWithout.minor);
              expect(parsedWith.patch).toBe(parsedWithout.patch);
              expect(parsedWith.prerelease).toBe(parsedWithout.prerelease);
              expect(parsedWith.buildMetadata).toBe(parsedWithout.buildMetadata);
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should correctly parse versions with only pre-release identifiers', () => {
      fc.assert(
        fc.property(
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          fc.stringMatching(/^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/).filter(s => s.length > 0 && s.length < 50),
          (major, minor, patch, prerelease) => {
            const versionString = `${major}.${minor}.${patch}-${prerelease}`;
            const parsed = comparator.parse(versionString);

            expect(parsed).not.toBeNull();
            
            if (parsed) {
              expect(parsed.major).toBe(major);
              expect(parsed.minor).toBe(minor);
              expect(parsed.patch).toBe(patch);
              expect(parsed.prerelease).toBe(prerelease);
              expect(parsed.buildMetadata).toBeUndefined();
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should correctly parse versions with only build metadata', () => {
      fc.assert(
        fc.property(
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          fc.stringMatching(/^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/).filter(s => s.length > 0 && s.length < 50),
          (major, minor, patch, buildMetadata) => {
            const versionString = `${major}.${minor}.${patch}+${buildMetadata}`;
            const parsed = comparator.parse(versionString);

            expect(parsed).not.toBeNull();
            
            if (parsed) {
              expect(parsed.major).toBe(major);
              expect(parsed.minor).toBe(minor);
              expect(parsed.patch).toBe(patch);
              expect(parsed.prerelease).toBeUndefined();
              expect(parsed.buildMetadata).toBe(buildMetadata);
            }
          }
        ),
        { numRuns: 25 }
      );
    });
  });

  describe('Property 20: Semantic Version Comparison Correctness', () => {
    /**
     * **Validates: Requirements 10.2, 10.5, 10.6**
     * 
     * Feature: github-actions-version-lens, Property 20: For any two semvers, comparison should follow semver precedence rules
     * 
     * This property validates that version comparison follows semantic versioning precedence:
     * - Major version takes precedence over minor and patch
     * - Minor version takes precedence over patch
     * - Pre-release versions have lower precedence than release versions
     * - Comparison satisfies mathematical properties: reflexivity, antisymmetry, transitivity
     */

    /**
     * Arbitrary generator for valid semantic version numbers (0-999)
     */
    const versionNumberArbitrary = fc.integer({ min: 0, max: 999 });

    /**
     * Arbitrary generator for pre-release identifiers
     */
    const prereleaseArbitrary = fc.oneof(
      fc.constant(undefined),
      fc.stringMatching(/^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/).filter(s => s.length > 0 && s.length < 50)
    );

    /**
     * Arbitrary generator for build metadata
     */
    const buildMetadataArbitrary = fc.oneof(
      fc.constant(undefined),
      fc.stringMatching(/^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/).filter(s => s.length > 0 && s.length < 50)
    );

    /**
     * Arbitrary generator for SemanticVersion objects
     */
    const semanticVersionArbitrary = fc.record({
      major: versionNumberArbitrary,
      minor: versionNumberArbitrary,
      patch: versionNumberArbitrary,
      prerelease: prereleaseArbitrary,
      buildMetadata: buildMetadataArbitrary,
    });

    it('should satisfy reflexivity: any version equals itself', () => {
      fc.assert(
        fc.property(semanticVersionArbitrary, (version) => {
          const result = comparator.compare(version, version);
          expect(result).toBe(0);
        }),
        { numRuns: 25 }
      );
    });

    it('should satisfy antisymmetry: if v1 < v2, then v2 > v1', () => {
      fc.assert(
        fc.property(semanticVersionArbitrary, semanticVersionArbitrary, (v1, v2) => {
          const result1 = comparator.compare(v1, v2);
          const result2 = comparator.compare(v2, v1);

          // If v1 < v2 (result1 = -1), then v2 > v1 (result2 = 1)
          // If v1 > v2 (result1 = 1), then v2 < v1 (result2 = -1)
          // If v1 == v2 (result1 = 0), then v2 == v1 (result2 = 0)
          expect(result1).toBe(-result2);
        }),
        { numRuns: 25 }
      );
    });

    it('should satisfy transitivity: if v1 < v2 and v2 < v3, then v1 < v3', () => {
      fc.assert(
        fc.property(
          semanticVersionArbitrary,
          semanticVersionArbitrary,
          semanticVersionArbitrary,
          (v1, v2, v3) => {
            const cmp12 = comparator.compare(v1, v2);
            const cmp23 = comparator.compare(v2, v3);
            const cmp13 = comparator.compare(v1, v3);

            // If v1 < v2 and v2 < v3, then v1 < v3
            if (cmp12 < 0 && cmp23 < 0) {
              expect(cmp13).toBeLessThan(0);
            }

            // If v1 > v2 and v2 > v3, then v1 > v3
            if (cmp12 > 0 && cmp23 > 0) {
              expect(cmp13).toBeGreaterThan(0);
            }

            // If v1 == v2 and v2 == v3, then v1 == v3
            if (cmp12 === 0 && cmp23 === 0) {
              expect(cmp13).toBe(0);
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should prioritize major version over minor and patch', () => {
      fc.assert(
        fc.property(
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          (major1, major2, minor, patch) => {
            // Ensure major versions are different
            fc.pre(major1 !== major2);

            const v1 = { major: major1, minor, patch };
            const v2 = { major: major2, minor, patch };

            const result = comparator.compare(v1, v2);

            // Result should depend only on major version
            if (major1 < major2) {
              expect(result).toBe(-1);
            } else {
              expect(result).toBe(1);
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should prioritize minor version over patch when major is equal', () => {
      fc.assert(
        fc.property(
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          (major, minor1, minor2, patch) => {
            // Ensure minor versions are different
            fc.pre(minor1 !== minor2);

            const v1 = { major, minor: minor1, patch };
            const v2 = { major, minor: minor2, patch };

            const result = comparator.compare(v1, v2);

            // Result should depend only on minor version
            if (minor1 < minor2) {
              expect(result).toBe(-1);
            } else {
              expect(result).toBe(1);
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should compare patch version when major and minor are equal', () => {
      fc.assert(
        fc.property(
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          (major, minor, patch1, patch2) => {
            // Ensure patch versions are different
            fc.pre(patch1 !== patch2);

            const v1 = { major, minor, patch: patch1 };
            const v2 = { major, minor, patch: patch2 };

            const result = comparator.compare(v1, v2);

            // Result should depend only on patch version
            if (patch1 < patch2) {
              expect(result).toBe(-1);
            } else {
              expect(result).toBe(1);
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should treat release versions as higher precedence than pre-release versions', () => {
      fc.assert(
        fc.property(
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          fc.stringMatching(/^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/).filter(s => s.length > 0 && s.length < 50),
          (major, minor, patch, prerelease) => {
            const releaseVersion = { major, minor, patch };
            const prereleaseVersion = { major, minor, patch, prerelease };

            const result = comparator.compare(prereleaseVersion, releaseVersion);

            // Pre-release version should be less than release version
            expect(result).toBe(-1);

            // Verify the reverse comparison
            const reverseResult = comparator.compare(releaseVersion, prereleaseVersion);
            expect(reverseResult).toBe(1);
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should compare pre-release identifiers lexicographically when major.minor.patch are equal', () => {
      fc.assert(
        fc.property(
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          fc.stringMatching(/^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/).filter(s => s.length > 0 && s.length < 50),
          fc.stringMatching(/^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/).filter(s => s.length > 0 && s.length < 50),
          (major, minor, patch, prerelease1, prerelease2) => {
            // Ensure pre-releases are different
            fc.pre(prerelease1 !== prerelease2);

            const v1 = { major, minor, patch, prerelease: prerelease1 };
            const v2 = { major, minor, patch, prerelease: prerelease2 };

            const result = comparator.compare(v1, v2);

            // Result should match lexicographic comparison
            if (prerelease1 < prerelease2) {
              expect(result).toBe(-1);
            } else if (prerelease1 > prerelease2) {
              expect(result).toBe(1);
            } else {
              expect(result).toBe(0);
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should ignore build metadata in comparison', () => {
      fc.assert(
        fc.property(
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          prereleaseArbitrary,
          fc.stringMatching(/^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/).filter(s => s.length > 0 && s.length < 50),
          fc.stringMatching(/^[0-9A-Za-z-]+(\.[0-9A-Za-z-]+)*$/).filter(s => s.length > 0 && s.length < 50),
          (major, minor, patch, prerelease, buildMetadata1, buildMetadata2) => {
            // Ensure build metadata are different
            fc.pre(buildMetadata1 !== buildMetadata2);

            const v1 = { major, minor, patch, prerelease, buildMetadata: buildMetadata1 };
            const v2 = { major, minor, patch, prerelease, buildMetadata: buildMetadata2 };

            const result = comparator.compare(v1, v2);

            // Versions should be equal despite different build metadata
            expect(result).toBe(0);
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should correctly identify when a version is newer using isNewer()', () => {
      fc.assert(
        fc.property(
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          (major1, minor1, patch1, major2, minor2, patch2) => {
            const v1String = `${major1}.${minor1}.${patch1}`;
            const v2String = `${major2}.${minor2}.${patch2}`;

            const v1 = { major: major1, minor: minor1, patch: patch1 };
            const v2 = { major: major2, minor: minor2, patch: patch2 };

            const compareResult = comparator.compare(v1, v2);
            const isNewerResult = comparator.isNewer(v1String, v2String);

            // isNewer should return true if v2 > v1 (compareResult < 0)
            if (compareResult < 0) {
              expect(isNewerResult).toBe(true);
            } else {
              expect(isNewerResult).toBe(false);
            }
          }
        ),
        { numRuns: 25 }
      );
    });

    it('should handle version strings with v prefix in isNewer()', () => {
      fc.assert(
        fc.property(
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          versionNumberArbitrary,
          fc.boolean(),
          fc.boolean(),
          (major1, minor1, patch1, major2, minor2, patch2, usePrefix1, usePrefix2) => {
            const prefix1 = usePrefix1 ? 'v' : '';
            const prefix2 = usePrefix2 ? 'v' : '';
            
            const v1String = `${prefix1}${major1}.${minor1}.${patch1}`;
            const v2String = `${prefix2}${major2}.${minor2}.${patch2}`;

            const v1 = { major: major1, minor: minor1, patch: patch1 };
            const v2 = { major: major2, minor: minor2, patch: patch2 };

            const compareResult = comparator.compare(v1, v2);
            const isNewerResult = comparator.isNewer(v1String, v2String);

            // isNewer should work regardless of v prefix
            if (compareResult < 0) {
              expect(isNewerResult).toBe(true);
            } else {
              expect(isNewerResult).toBe(false);
            }
          }
        ),
        { numRuns: 25 }
      );
    });
  });
});
