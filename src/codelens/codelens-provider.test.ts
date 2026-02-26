/**
 * Unit tests for ActionVersionCodeLensProvider
 * 
 * **Validates: Requirements 4.1, 4.2, 4.3, 4.4, 4.5, 7.3**
 */

// Mock vscode module before imports
jest.mock('vscode', () => {
  class MockPosition {
    line: number;
    character: number;
    constructor(line: number, character: number) {
      this.line = line;
      this.character = character;
    }
  }
  
  class MockRange {
    start: MockPosition;
    end: MockPosition;
    constructor(startLine: number | MockPosition, startChar?: number, endLine?: number, endChar?: number) {
      if (typeof startLine === 'object') {
        this.start = startLine;
        this.end = startChar as unknown as MockPosition;
      } else {
        this.start = new MockPosition(startLine, startChar!);
        this.end = new MockPosition(endLine!, endChar!);
      }
    }
  }
  
  return {
    Range: MockRange,
    Position: MockPosition,
    CodeLens: jest.fn(function(range) {
      this.range = range;
    }),
    Uri: {
      file: (path: string) => ({ fsPath: path, path })
    },
    EndOfLine: {
      LF: 1,
      CRLF: 2
    }
  };
}, { virtual: true });

import * as vscode from 'vscode';
import { ActionVersionCodeLensProvider, ActionCodeLens } from './codelens-provider';

describe('ActionVersionCodeLensProvider - Unit Tests', () => {
  let provider: ActionVersionCodeLensProvider;
  let mockVersionService: any;
  let mockConfigManager: any;

  beforeEach(() => {
    // Create mock version service
    mockVersionService = {
      getLatestVersion: jest.fn(),
      compareVersions: jest.fn()
    };

    // Create mock config manager
    mockConfigManager = {
      getExcludedActions: jest.fn().mockReturnValue([]),
      isEnabled: jest.fn().mockReturnValue(true),
      shouldShowCodeLens: jest.fn().mockReturnValue(true),
      getCacheDuration: jest.fn().mockReturnValue(3600),
      isDebugMode: jest.fn().mockReturnValue(false),
      onConfigurationChange: jest.fn()
    };

    provider = new ActionVersionCodeLensProvider(mockVersionService, mockConfigManager);
  });

  /**
   * Helper to create mock document
   */
  function createMockDocument(content: string): vscode.TextDocument {
    const lines = content.split('\n');
    
    const lineAt = (lineOrPosition: number | vscode.Position) => {
      const lineNum = typeof lineOrPosition === 'number' ? lineOrPosition : lineOrPosition.line;
      return {
        text: lines[lineNum] || '',
        lineNumber: lineNum,
        range: new vscode.Range(lineNum, 0, lineNum, (lines[lineNum] || '').length),
        rangeIncludingLineBreak: new vscode.Range(lineNum, 0, lineNum + 1, 0),
        firstNonWhitespaceCharacterIndex: 0,
        isEmptyOrWhitespace: (lines[lineNum] || '').trim().length === 0
      };
    };
    
    return {
      getText: () => content,
      lineAt,
      lineCount: lines.length,
      uri: vscode.Uri.file('/test/workflow.yml'),
      fileName: '/test/workflow.yml',
      isUntitled: false,
      languageId: 'yaml',
      version: 1,
      isDirty: false,
      isClosed: false,
      save: async () => true,
      eol: vscode.EndOfLine.LF,
      positionAt: (offset: number) => new vscode.Position(0, offset),
      offsetAt: (position: vscode.Position) => position.character,
      validateRange: (range: vscode.Range) => range,
      validatePosition: (position: vscode.Position) => position,
      getWordRangeAtPosition: () => undefined,
      encoding: 'utf8'
    } as vscode.TextDocument;
  }

  describe('provideCodeLenses', () => {
    it('should create CodeLens for single action', async () => {
      const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3`;

      const document = createMockDocument(yaml);
      const codeLenses = await provider.provideCodeLenses(document);

      expect(codeLenses).toHaveLength(1);
      expect((codeLenses[0] as ActionCodeLens).actionReference.owner).toBe('actions');
      expect((codeLenses[0] as ActionCodeLens).actionReference.repo).toBe('checkout');
      expect((codeLenses[0] as ActionCodeLens).actionReference.version).toBe('v3');
    });

    it('should create CodeLens for multiple actions', async () => {
      const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v4
      - uses: docker/build-push-action@v5`;

      const document = createMockDocument(yaml);
      const codeLenses = await provider.provideCodeLenses(document);

      expect(codeLenses).toHaveLength(3);
      expect((codeLenses[0] as ActionCodeLens).actionReference.fullReference).toBe('actions/checkout@v3');
      expect((codeLenses[1] as ActionCodeLens).actionReference.fullReference).toBe('actions/setup-node@v4');
      expect((codeLenses[2] as ActionCodeLens).actionReference.fullReference).toBe('docker/build-push-action@v5');
    });

    it('should return empty array for workflow with no actions', async () => {
      const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - run: echo "Hello"`;

      const document = createMockDocument(yaml);
      const codeLenses = await provider.provideCodeLenses(document);

      expect(codeLenses).toHaveLength(0);
    });

    it('should return empty array for invalid YAML', async () => {
      const yaml = `name: Test
on: push
jobs:
  test: [unclosed`;

      const document = createMockDocument(yaml);
      const codeLenses = await provider.provideCodeLenses(document);

      expect(codeLenses).toHaveLength(0);
    });

    it('should exclude local path references', async () => {
      const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: ./local-action
      - uses: ../parent-action
      - uses: actions/checkout@v3`;

      const document = createMockDocument(yaml);
      const codeLenses = await provider.provideCodeLenses(document);

      expect(codeLenses).toHaveLength(1);
      expect((codeLenses[0] as ActionCodeLens).actionReference.fullReference).toBe('actions/checkout@v3');
    });

    it('should exclude actions in exclusion list', async () => {
      mockConfigManager.getExcludedActions.mockReturnValue(['actions/checkout']);

      const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v4`;

      const document = createMockDocument(yaml);
      const codeLenses = await provider.provideCodeLenses(document);

      expect(codeLenses).toHaveLength(1);
      expect((codeLenses[0] as ActionCodeLens).actionReference.fullReference).toBe('actions/setup-node@v4');
    });

    it('should handle multiple jobs with actions', async () => {
      const yaml = `name: Test
on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/setup-node@v4`;

      const document = createMockDocument(yaml);
      const codeLenses = await provider.provideCodeLenses(document);

      expect(codeLenses).toHaveLength(2);
    });

    it('should create CodeLens at correct line position', async () => {
      const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3`;

      const document = createMockDocument(yaml);
      const codeLenses = await provider.provideCodeLenses(document);

      expect(codeLenses).toHaveLength(1);
      const actionCodeLens = codeLenses[0] as ActionCodeLens;
      
      // CodeLens should be at the line of the action reference
      expect(codeLenses[0].range.start.line).toBe(actionCodeLens.actionReference.line);
    });
  });

  describe('resolveCodeLens', () => {
    it('should resolve CodeLens with version information when up-to-date', async () => {
      mockVersionService.getLatestVersion.mockResolvedValue({
        latestVersion: 'v3.0.0',
        latestVersionType: 'tag',
        cached: false
      });

      mockVersionService.compareVersions.mockReturnValue({
        isUpToDate: true,
        currentVersion: 'v3.0.0',
        latestVersion: 'v3.0.0',
        upgradeAvailable: false
      });

      const codeLens: ActionCodeLens = {
        range: new vscode.Range(0, 0, 0, 0),
        actionReference: {
          owner: 'actions',
          repo: 'checkout',
          version: 'v3.0.0',
          versionType: 'tag',
          line: 6,
          startColumn: 14,
          endColumn: 37,
          fullReference: 'actions/checkout@v3.0.0'
        },
        isResolved: false
      };

      const resolved = await provider.resolveCodeLens(codeLens);

      expect(resolved.command).toBeDefined();
      expect(resolved.command?.title).toContain('✓');
      expect(resolved.command?.title).toContain('v3.0.0');
      expect(resolved.command?.title).toContain('latest');
      expect((resolved as ActionCodeLens).isResolved).toBe(true);
    });

    it('should resolve CodeLens with upgrade indicator when newer version available', async () => {
      mockVersionService.getLatestVersion.mockResolvedValue({
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false
      });

      mockVersionService.compareVersions.mockReturnValue({
        isUpToDate: false,
        currentVersion: 'v3.0.0',
        latestVersion: 'v4.0.0',
        upgradeAvailable: true
      });

      const codeLens: ActionCodeLens = {
        range: new vscode.Range(0, 0, 0, 0),
        actionReference: {
          owner: 'actions',
          repo: 'checkout',
          version: 'v3.0.0',
          versionType: 'tag',
          line: 6,
          startColumn: 14,
          endColumn: 37,
          fullReference: 'actions/checkout@v3.0.0'
        },
        isResolved: false
      };

      const resolved = await provider.resolveCodeLens(codeLens);

      expect(resolved.command).toBeDefined();
      expect(resolved.command?.title).toContain('⬆');
      expect(resolved.command?.title).toContain('v3.0.0');
      expect(resolved.command?.title).toContain('v4.0.0');
      expect((resolved as ActionCodeLens).isResolved).toBe(true);
    });

    it('should include command with upgrade action', async () => {
      mockVersionService.getLatestVersion.mockResolvedValue({
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false
      });

      mockVersionService.compareVersions.mockReturnValue({
        isUpToDate: false,
        currentVersion: 'v3.0.0',
        latestVersion: 'v4.0.0',
        upgradeAvailable: true
      });

      const codeLens: ActionCodeLens = {
        range: new vscode.Range(0, 0, 0, 0),
        actionReference: {
          owner: 'actions',
          repo: 'checkout',
          version: 'v3.0.0',
          versionType: 'tag',
          line: 6,
          startColumn: 14,
          endColumn: 37,
          fullReference: 'actions/checkout@v3.0.0'
        },
        isResolved: false
      };

      const resolved = await provider.resolveCodeLens(codeLens);

      expect(resolved.command?.command).toBe('githubActionsVersionLens.upgradeAction');
      expect(resolved.command?.arguments).toHaveLength(2);
      expect(resolved.command?.arguments?.[0]).toEqual(codeLens.actionReference);
    });

    it('should handle version query errors gracefully', async () => {
      mockVersionService.getLatestVersion.mockRejectedValue(new Error('Network error'));

      const codeLens: ActionCodeLens = {
        range: new vscode.Range(0, 0, 0, 0),
        actionReference: {
          owner: 'actions',
          repo: 'checkout',
          version: 'v3.0.0',
          versionType: 'tag',
          line: 6,
          startColumn: 14,
          endColumn: 37,
          fullReference: 'actions/checkout@v3.0.0'
        },
        isResolved: false
      };

      const resolved = await provider.resolveCodeLens(codeLens);

      expect(resolved.command).toBeDefined();
      expect(resolved.command?.title).toContain('v3.0.0');
      expect(resolved.command?.title).toContain('version check failed');
      expect((resolved as ActionCodeLens).isResolved).toBe(true);
    });

    it('should return immediately if already resolved', async () => {
      const codeLens: ActionCodeLens = {
        range: new vscode.Range(0, 0, 0, 0),
        actionReference: {
          owner: 'actions',
          repo: 'checkout',
          version: 'v3.0.0',
          versionType: 'tag',
          line: 6,
          startColumn: 14,
          endColumn: 37,
          fullReference: 'actions/checkout@v3.0.0'
        },
        isResolved: true,
        command: {
          title: 'Already resolved',
          command: 'test'
        }
      };

      const resolved = await provider.resolveCodeLens(codeLens);

      expect(mockVersionService.getLatestVersion).not.toHaveBeenCalled();
      expect(resolved).toBe(codeLens);
    });

    it('should store version info in resolved CodeLens', async () => {
      const versionInfo = {
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag' as const,
        cached: false
      };

      mockVersionService.getLatestVersion.mockResolvedValue(versionInfo);

      mockVersionService.compareVersions.mockReturnValue({
        isUpToDate: false,
        currentVersion: 'v3.0.0',
        latestVersion: 'v4.0.0',
        upgradeAvailable: true
      });

      const codeLens: ActionCodeLens = {
        range: new vscode.Range(0, 0, 0, 0),
        actionReference: {
          owner: 'actions',
          repo: 'checkout',
          version: 'v3.0.0',
          versionType: 'tag',
          line: 6,
          startColumn: 14,
          endColumn: 37,
          fullReference: 'actions/checkout@v3.0.0'
        },
        isResolved: false
      };

      const resolved = await provider.resolveCodeLens(codeLens) as ActionCodeLens;

      expect(resolved.versionInfo).toEqual(versionInfo);
    });
  });

  describe('Integration', () => {
    it('should provide and resolve CodeLens end-to-end', async () => {
      mockVersionService.getLatestVersion.mockResolvedValue({
        latestVersion: 'v4.0.0',
        latestVersionType: 'tag',
        cached: false
      });

      mockVersionService.compareVersions.mockReturnValue({
        isUpToDate: false,
        currentVersion: 'v3.0.0',
        latestVersion: 'v4.0.0',
        upgradeAvailable: true
      });

      const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3.0.0`;

      const document = createMockDocument(yaml);
      
      // Provide CodeLenses
      const codeLenses = await provider.provideCodeLenses(document);
      expect(codeLenses).toHaveLength(1);

      // Resolve CodeLens
      const resolved = await provider.resolveCodeLens(codeLenses[0]);
      
      expect(resolved.command).toBeDefined();
      expect(resolved.command?.title).toContain('⬆');
      expect(resolved.command?.title).toContain('v3.0.0');
      expect(resolved.command?.title).toContain('v4.0.0');
    });

    it('should handle multiple actions with different version statuses', async () => {
      mockVersionService.getLatestVersion
        .mockResolvedValueOnce({
          latestVersion: 'v3.0.0',
          latestVersionType: 'tag',
          cached: false
        })
        .mockResolvedValueOnce({
          latestVersion: 'v5.0.0',
          latestVersionType: 'tag',
          cached: false
        });

      mockVersionService.compareVersions
        .mockReturnValueOnce({
          isUpToDate: true,
          currentVersion: 'v3.0.0',
          latestVersion: 'v3.0.0',
          upgradeAvailable: false
        })
        .mockReturnValueOnce({
          isUpToDate: false,
          currentVersion: 'v4.0.0',
          latestVersion: 'v5.0.0',
          upgradeAvailable: true
        });

      const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3.0.0
      - uses: actions/setup-node@v4.0.0`;

      const document = createMockDocument(yaml);
      
      const codeLenses = await provider.provideCodeLenses(document);
      expect(codeLenses).toHaveLength(2);

      const resolved1 = await provider.resolveCodeLens(codeLenses[0]);
      const resolved2 = await provider.resolveCodeLens(codeLenses[1]);

      expect(resolved1.command?.title).toContain('✓');
      expect(resolved2.command?.title).toContain('⬆');
    });
  });
});
