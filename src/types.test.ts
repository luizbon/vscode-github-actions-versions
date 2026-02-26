/**
 * Basic test to verify Jest setup
 */

import { ActionReference, VersionInfo, SemanticVersion } from './types';

describe('Types', () => {
  describe('ActionReference', () => {
    it('should have correct structure', () => {
      const ref: ActionReference = {
        owner: 'actions',
        repo: 'checkout',
        version: 'v3',
        versionType: 'tag',
        line: 10,
        startColumn: 15,
        endColumn: 35,
        fullReference: 'actions/checkout@v3'
      };

      expect(ref.owner).toBe('actions');
      expect(ref.repo).toBe('checkout');
      expect(ref.version).toBe('v3');
      expect(ref.versionType).toBe('tag');
    });
  });

  describe('VersionInfo', () => {
    it('should have correct structure', () => {
      const info: VersionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false
      };

      expect(info.latestVersion).toBe('v4.0.0');
      expect(info.cached).toBe(false);
    });
  });

  describe('SemanticVersion', () => {
    it('should have correct structure', () => {
      const version: SemanticVersion = {
        major: 1,
        minor: 2,
        patch: 3
      };

      expect(version.major).toBe(1);
      expect(version.minor).toBe(2);
      expect(version.patch).toBe(3);
    });

    it('should support optional fields', () => {
      const version: SemanticVersion = {
        major: 1,
        minor: 0,
        patch: 0,
        prerelease: 'beta.1',
        buildMetadata: '20230101'
      };

      expect(version.prerelease).toBe('beta.1');
      expect(version.buildMetadata).toBe('20230101');
    });
  });
});
