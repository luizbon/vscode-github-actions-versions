/**
 * Semantic Version Comparator
 * Parses and compares semantic versions following semver rules
 * 
 * Implementation: Task 2
 */

import { SemanticVersion } from '../types';

export class SemanticVersionComparator {
  /**
   * Parse a version string into a SemanticVersion object
   * @param version - Version string (with or without 'v' prefix)
   * @returns Parsed SemanticVersion or null if invalid
   */
  parse(version: string): SemanticVersion | null {
    if (!version || typeof version !== 'string') {
      return null;
    }

    // Remove 'v' prefix if present
    const cleanVersion = version.startsWith('v') ? version.slice(1) : version;

    // Regex to parse semantic version with optional pre-release and build metadata
    // Format: major.minor.patch[-prerelease][+buildmetadata]
    const semverRegex = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?(?:\+([0-9A-Za-z-]+(?:\.[0-9A-Za-z-]+)*))?$/;
    
    const match = cleanVersion.match(semverRegex);
    
    if (!match) {
      return null;
    }

    const [, major, minor, patch, prerelease, buildMetadata] = match;

    return {
      major: parseInt(major, 10),
      minor: parseInt(minor, 10),
      patch: parseInt(patch, 10),
      prerelease: prerelease || undefined,
      buildMetadata: buildMetadata || undefined,
    };
  }

  /**
   * Compare two semantic versions
   * @param v1 - First version
   * @param v2 - Second version
   * @returns -1 if v1 < v2, 0 if equal, 1 if v1 > v2
   */
  compare(v1: SemanticVersion, v2: SemanticVersion): number {
    // Compare major version first
    if (v1.major !== v2.major) {
      return v1.major < v2.major ? -1 : 1;
    }

    // If major is equal, compare minor version
    if (v1.minor !== v2.minor) {
      return v1.minor < v2.minor ? -1 : 1;
    }

    // If minor is equal, compare patch version
    if (v1.patch !== v2.patch) {
      return v1.patch < v2.patch ? -1 : 1;
    }

    // If major.minor.patch are equal, compare pre-release
    // Versions without pre-release have higher precedence than with pre-release
    // e.g., 1.0.0 > 1.0.0-beta
    if (v1.prerelease && !v2.prerelease) {
      return -1; // v1 is pre-release, v2 is release -> v1 < v2
    }
    if (!v1.prerelease && v2.prerelease) {
      return 1; // v1 is release, v2 is pre-release -> v1 > v2
    }

    // Both have pre-release or both don't have pre-release
    if (v1.prerelease && v2.prerelease) {
      // Compare pre-release identifiers lexicographically
      if (v1.prerelease < v2.prerelease) {
        return -1;
      }
      if (v1.prerelease > v2.prerelease) {
        return 1;
      }
    }

    // Build metadata should be ignored in comparison (per semver spec)
    // If we reach here, versions are equal
    return 0;
  }

  /**
   * Check if current version is newer than latest
   * @param current - Current version string
   * @param latest - Latest version string
   * @returns True if latest is newer than current
   */
  isNewer(current: string, latest: string): boolean {
    // Parse both version strings
    const currentVersion = this.parse(current);
    const latestVersion = this.parse(latest);

    // If either version is invalid, we can't determine if newer
    if (!currentVersion || !latestVersion) {
      return false;
    }

    // Use compare() to determine if latest is newer
    // compare returns -1 if v1 < v2, so if current < latest, then latest is newer
    return this.compare(currentVersion, latestVersion) < 0;
  }
}
