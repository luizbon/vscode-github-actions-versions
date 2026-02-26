/**
 * Unit tests for ConfigurationManager
 * Tests configuration reading and change handling
 */

// Mock VS Code API before imports
const mockGet = jest.fn();
const mockOnDidChangeConfiguration = jest.fn();

jest.mock('vscode', () => ({
  workspace: {
    getConfiguration: jest.fn(() => ({
      get: mockGet,
    })),
    onDidChangeConfiguration: mockOnDidChangeConfiguration,
  },
}), { virtual: true });

import { ConfigurationManager } from './configuration-manager';

describe('ConfigurationManager', () => {
  let configManager: ConfigurationManager;

  beforeEach(() => {
    configManager = new ConfigurationManager();
    jest.clearAllMocks();
  });

  describe('isEnabled', () => {
    it('should return true when enabled is true', () => {
      mockGet.mockReturnValue(true);
      expect(configManager.isEnabled()).toBe(true);
    });

    it('should return false when enabled is false', () => {
      mockGet.mockReturnValue(false);
      expect(configManager.isEnabled()).toBe(false);
    });

    it('should use default value true when config is not set', () => {
      // Mock the get method to use the default value (second parameter)
      mockGet.mockImplementation((_key: string, defaultValue: any) => defaultValue);
      expect(configManager.isEnabled()).toBe(true);
    });
  });

  describe('getCacheDuration', () => {
    it('should return configured cache duration', () => {
      mockGet.mockReturnValue(7200);
      expect(configManager.getCacheDuration()).toBe(7200);
    });

    it('should use default value 3600 when not configured', () => {
      mockGet.mockImplementation((_key: string, defaultValue: any) => defaultValue);
      expect(configManager.getCacheDuration()).toBe(3600);
    });

    it('should handle zero cache duration', () => {
      mockGet.mockReturnValue(0);
      expect(configManager.getCacheDuration()).toBe(0);
    });

    it('should handle large cache duration values', () => {
      mockGet.mockReturnValue(86400); // 24 hours
      expect(configManager.getCacheDuration()).toBe(86400);
    });
  });

  describe('getExcludedActions', () => {
    it('should return empty array when no exclusions configured', () => {
      mockGet.mockReturnValue([]);
      expect(configManager.getExcludedActions()).toEqual([]);
    });

    it('should return configured excluded actions', () => {
      const excluded = ['actions/checkout', 'actions/setup-node'];
      mockGet.mockReturnValue(excluded);
      expect(configManager.getExcludedActions()).toEqual(excluded);
    });

    it('should use default empty array when not configured', () => {
      mockGet.mockImplementation((_key: string, defaultValue: any) => defaultValue);
      expect(configManager.getExcludedActions()).toEqual([]);
    });

    it('should handle single excluded action', () => {
      mockGet.mockReturnValue(['actions/checkout']);
      expect(configManager.getExcludedActions()).toEqual(['actions/checkout']);
    });
  });

  describe('shouldShowCodeLens', () => {
    it('should return true when showCodeLens is true', () => {
      mockGet.mockReturnValue(true);
      expect(configManager.shouldShowCodeLens()).toBe(true);
    });

    it('should return false when showCodeLens is false', () => {
      mockGet.mockReturnValue(false);
      expect(configManager.shouldShowCodeLens()).toBe(false);
    });

    it('should use default value true when not configured', () => {
      mockGet.mockImplementation((_key: string, defaultValue: any) => defaultValue);
      expect(configManager.shouldShowCodeLens()).toBe(true);
    });
  });

  describe('isDebugMode', () => {
    it('should return true when debugMode is true', () => {
      mockGet.mockReturnValue(true);
      expect(configManager.isDebugMode()).toBe(true);
    });

    it('should return false when debugMode is false', () => {
      mockGet.mockReturnValue(false);
      expect(configManager.isDebugMode()).toBe(false);
    });

    it('should use default value false when not configured', () => {
      mockGet.mockImplementation((_key: string, defaultValue: any) => defaultValue);
      expect(configManager.isDebugMode()).toBe(false);
    });
  });

  describe('onConfigurationChange', () => {
    it('should register configuration change listener', () => {
      const callback = jest.fn();
      const mockDisposable = { dispose: jest.fn() };
      mockOnDidChangeConfiguration.mockReturnValue(mockDisposable);

      const disposable = configManager.onConfigurationChange(callback);

      expect(mockOnDidChangeConfiguration).toHaveBeenCalled();
      expect(disposable).toBe(mockDisposable);
    });

    it('should call callback when relevant configuration changes', () => {
      const callback = jest.fn();
      let registeredCallback: ((event: any) => void) | undefined;

      mockOnDidChangeConfiguration.mockImplementation((cb) => {
        registeredCallback = cb;
        return { dispose: jest.fn() };
      });

      configManager.onConfigurationChange(callback);

      // Simulate configuration change event
      const mockEvent = {
        affectsConfiguration: jest.fn().mockReturnValue(true),
      };

      registeredCallback?.(mockEvent);

      expect(mockEvent.affectsConfiguration).toHaveBeenCalledWith('githubActionsVersionLens');
      expect(callback).toHaveBeenCalled();
    });

    it('should not call callback when unrelated configuration changes', () => {
      const callback = jest.fn();
      let registeredCallback: ((event: any) => void) | undefined;

      mockOnDidChangeConfiguration.mockImplementation((cb) => {
        registeredCallback = cb;
        return { dispose: jest.fn() };
      });

      configManager.onConfigurationChange(callback);

      // Simulate configuration change event for different section
      const mockEvent = {
        affectsConfiguration: jest.fn().mockReturnValue(false),
      };

      registeredCallback?.(mockEvent);

      expect(mockEvent.affectsConfiguration).toHaveBeenCalledWith('githubActionsVersionLens');
      expect(callback).not.toHaveBeenCalled();
    });

    it('should apply new settings within 1 second (Requirement 7.5)', () => {
      const callback = jest.fn();
      let registeredCallback: ((event: any) => void) | undefined;

      mockOnDidChangeConfiguration.mockImplementation((cb) => {
        registeredCallback = cb;
        return { dispose: jest.fn() };
      });

      configManager.onConfigurationChange(callback);

      const startTime = Date.now();

      // Simulate configuration change event
      const mockEvent = {
        affectsConfiguration: jest.fn().mockReturnValue(true),
      };

      registeredCallback?.(mockEvent);

      const endTime = Date.now();
      const elapsedTime = endTime - startTime;

      // Verify callback was called
      expect(callback).toHaveBeenCalled();
      
      // Verify it happened within 1 second (1000ms)
      // In practice, this should be nearly instantaneous (< 10ms)
      expect(elapsedTime).toBeLessThan(1000);
    });
  });

  describe('integration scenarios', () => {
    it('should handle multiple configuration reads', () => {
      mockGet
        .mockReturnValueOnce(true)  // isEnabled
        .mockReturnValueOnce(7200)  // getCacheDuration
        .mockReturnValueOnce(['actions/checkout']); // getExcludedActions

      expect(configManager.isEnabled()).toBe(true);
      expect(configManager.getCacheDuration()).toBe(7200);
      expect(configManager.getExcludedActions()).toEqual(['actions/checkout']);
    });

    it('should use defaults when all configs are undefined', () => {
      mockGet.mockImplementation((_key: string, defaultValue: any) => defaultValue);

      expect(configManager.isEnabled()).toBe(true);
      expect(configManager.getCacheDuration()).toBe(3600);
      expect(configManager.getExcludedActions()).toEqual([]);
      expect(configManager.shouldShowCodeLens()).toBe(true);
      expect(configManager.isDebugMode()).toBe(false);
    });
  });
});
