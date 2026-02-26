/**
 * Unit tests for DocumentManager
 * 
 * **Validates: Requirements 1.1, 1.2, 1.3, 9.2**
 */

// Mock vscode module before imports
jest.mock('vscode', () => {
  class MockPosition {
    constructor(public line: number, public character: number) {}
  }

  class MockRange {
    constructor(
      public start: MockPosition,
      public end: MockPosition
    ) {}
  }

  class MockUri {
    constructor(public fsPath: string) {}
    static file(path: string): MockUri {
      return new MockUri(path);
    }
  }

  return {
    Position: MockPosition,
    Range: MockRange,
    Uri: MockUri,
    EndOfLine: {
      LF: 1,
      CRLF: 2
    },
    commands: {
      executeCommand: jest.fn()
    }
  };
}, { virtual: true });

import { DocumentManager } from './document-manager';
import { YAMLParser } from '../parser';
import { VersionQueryService } from '../version';
import { ConfigurationManager } from '../config';
import * as vscode from 'vscode';

// Mock TextDocument
class MockTextDocument implements vscode.TextDocument {
  constructor(public uri: vscode.Uri, public languageId: string = 'yaml', private content: string = '') {}
  
  fileName = '';
  isUntitled = false;
  isDirty = false;
  isClosed = false;
  version = 1;
  eol = vscode.EndOfLine.LF;
  lineCount = 1;
  encoding = 'utf-8';
  
  save(): Thenable<boolean> { return Promise.resolve(true); }
  getText(): string { return this.content; }
  getWordRangeAtPosition(): vscode.Range | undefined { return undefined; }
  lineAt(_line: number | vscode.Position): vscode.TextLine {
    return {
      lineNumber: 0,
      text: '',
      range: new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 0)),
      rangeIncludingLineBreak: new vscode.Range(new vscode.Position(0, 0), new vscode.Position(0, 0)),
      firstNonWhitespaceCharacterIndex: 0,
      isEmptyOrWhitespace: true
    };
  }
  offsetAt(): number { return 0; }
  positionAt(): vscode.Position { return new vscode.Position(0, 0); }
  validateRange(range: vscode.Range): vscode.Range { return range; }
  validatePosition(position: vscode.Position): vscode.Position { return position; }
}

describe('DocumentManager Unit Tests', () => {
  let documentManager: DocumentManager;
  let mockParser: jest.Mocked<YAMLParser>;
  let mockVersionService: jest.Mocked<VersionQueryService>;
  let mockConfigManager: jest.Mocked<ConfigurationManager>;

  beforeEach(() => {
    mockParser = {
      parse: jest.fn(),
      extractActionReferences: jest.fn()
    } as any;

    mockVersionService = {
      getLatestVersion: jest.fn()
    } as any;

    mockConfigManager = {
      isEnabled: jest.fn().mockReturnValue(true),
      getExcludedActions: jest.fn().mockReturnValue([]),
      getCacheDuration: jest.fn().mockReturnValue(3600),
      shouldShowCodeLens: jest.fn().mockReturnValue(true),
      isDebugMode: jest.fn().mockReturnValue(false),
      onConfigurationChange: jest.fn().mockReturnValue({ dispose: jest.fn() })
    } as any;

    documentManager = new DocumentManager(mockParser, mockVersionService, mockConfigManager);
  });

  describe('isWorkflowFile', () => {
    it('should return true for .github/workflows/*.yml files', () => {
      const uri = vscode.Uri.file('.github/workflows/ci.yml');
      const document = new MockTextDocument(uri);
      
      expect(documentManager.isWorkflowFile(document)).toBe(true);
    });

    it('should return true for .github/workflows/*.yaml files', () => {
      const uri = vscode.Uri.file('.github/workflows/deploy.yaml');
      const document = new MockTextDocument(uri);
      
      expect(documentManager.isWorkflowFile(document)).toBe(true);
    });

    it('should return false for non-workflow files', () => {
      const uri = vscode.Uri.file('src/index.ts');
      const document = new MockTextDocument(uri);
      
      expect(documentManager.isWorkflowFile(document)).toBe(false);
    });

    it('should return false for files in wrong directory', () => {
      const uri = vscode.Uri.file('.github/ci.yml');
      const document = new MockTextDocument(uri);
      
      expect(documentManager.isWorkflowFile(document)).toBe(false);
    });

    it('should return false for files with wrong extension', () => {
      const uri = vscode.Uri.file('.github/workflows/ci.txt');
      const document = new MockTextDocument(uri);
      
      expect(documentManager.isWorkflowFile(document)).toBe(false);
    });
  });

  describe('onDocumentOpen', () => {
    it('should not process non-workflow files', async () => {
      const uri = vscode.Uri.file('src/index.ts');
      const document = new MockTextDocument(uri);
      
      await documentManager.onDocumentOpen(document);
      
      expect(mockParser.parse).not.toHaveBeenCalled();
    });

    it('should not process when extension is disabled', async () => {
      mockConfigManager.isEnabled.mockReturnValue(false);
      const uri = vscode.Uri.file('.github/workflows/ci.yml');
      const document = new MockTextDocument(uri);
      
      await documentManager.onDocumentOpen(document);
      
      expect(mockParser.parse).not.toHaveBeenCalled();
    });

    it('should process workflow files when enabled', async () => {
      const uri = vscode.Uri.file('.github/workflows/ci.yml');
      const content = 'name: CI\njobs:\n  test:\n    runs-on: ubuntu-latest\n    steps:\n      - uses: actions/checkout@v3';
      const document = new MockTextDocument(uri, 'yaml', content);
      
      mockParser.parse.mockReturnValue({ success: true, data: {} });
      mockParser.extractActionReferences.mockReturnValue([]);
      
      await documentManager.onDocumentOpen(document);
      
      expect(mockParser.parse).toHaveBeenCalledWith(content);
    });
  });

  describe('onDocumentChange', () => {
    it('should debounce rapid changes', async () => {
      const uri = vscode.Uri.file('.github/workflows/ci.yml');
      const document = new MockTextDocument(uri);
      const event = { document } as unknown as vscode.TextDocumentChangeEvent;
      
      mockParser.parse.mockReturnValue({ success: true, data: {} });
      mockParser.extractActionReferences.mockReturnValue([]);
      
      // Trigger multiple changes rapidly
      await documentManager.onDocumentChange(event);
      await documentManager.onDocumentChange(event);
      await documentManager.onDocumentChange(event);
      
      // Parser should not be called immediately
      expect(mockParser.parse).not.toHaveBeenCalled();
      
      // Wait for debounce delay
      await new Promise(resolve => setTimeout(resolve, 350));
      
      // Parser should be called only once after debounce
      expect(mockParser.parse).toHaveBeenCalledTimes(1);
    });

    it('should not process non-workflow files', async () => {
      const uri = vscode.Uri.file('src/index.ts');
      const document = new MockTextDocument(uri);
      const event = { document } as unknown as vscode.TextDocumentChangeEvent;
      
      await documentManager.onDocumentChange(event);
      
      // Wait for debounce delay
      await new Promise(resolve => setTimeout(resolve, 350));
      
      expect(mockParser.parse).not.toHaveBeenCalled();
    });
  });

  describe('refreshDocument', () => {
    it('should parse document and extract action references', async () => {
      const uri = vscode.Uri.file('.github/workflows/ci.yml');
      const content = 'name: CI\njobs:\n  test:\n    steps:\n      - uses: actions/checkout@v3';
      const document = new MockTextDocument(uri, 'yaml', content);
      
      const mockActionRef = {
        owner: 'actions',
        repo: 'checkout',
        version: 'v3',
        versionType: 'tag' as const,
        line: 4,
        startColumn: 14,
        endColumn: 36,
        fullReference: 'actions/checkout@v3'
      };
      
      mockParser.parse.mockReturnValue({ success: true, data: {} });
      mockParser.extractActionReferences.mockReturnValue([mockActionRef]);
      mockVersionService.getLatestVersion.mockResolvedValue({
        latestVersion: 'v4',
        latestVersionType: 'tag',
        cached: false
      });
      
      await documentManager.refreshDocument(document);
      
      expect(mockParser.parse).toHaveBeenCalledWith(content);
      expect(mockParser.extractActionReferences).toHaveBeenCalled();
      expect(mockVersionService.getLatestVersion).toHaveBeenCalledWith('actions', 'checkout');
    });

    it('should filter excluded actions', async () => {
      const uri = vscode.Uri.file('.github/workflows/ci.yml');
      const document = new MockTextDocument(uri);
      
      const mockActionRef1 = {
        owner: 'actions',
        repo: 'checkout',
        version: 'v3',
        versionType: 'tag' as const,
        line: 4,
        startColumn: 14,
        endColumn: 36,
        fullReference: 'actions/checkout@v3'
      };
      
      const mockActionRef2 = {
        owner: 'actions',
        repo: 'setup-node',
        version: 'v3',
        versionType: 'tag' as const,
        line: 5,
        startColumn: 14,
        endColumn: 38,
        fullReference: 'actions/setup-node@v3'
      };
      
      mockParser.parse.mockReturnValue({ success: true, data: {} });
      mockParser.extractActionReferences.mockReturnValue([mockActionRef1, mockActionRef2]);
      mockConfigManager.getExcludedActions.mockReturnValue(['actions/checkout']);
      mockVersionService.getLatestVersion.mockResolvedValue({
        latestVersion: 'v4',
        latestVersionType: 'tag',
        cached: false
      });
      
      await documentManager.refreshDocument(document);
      
      // Should only query version for non-excluded action
      expect(mockVersionService.getLatestVersion).toHaveBeenCalledTimes(1);
      expect(mockVersionService.getLatestVersion).toHaveBeenCalledWith('actions', 'setup-node');
      expect(mockVersionService.getLatestVersion).not.toHaveBeenCalledWith('actions', 'checkout');
    });

    it('should handle parse errors gracefully', async () => {
      const uri = vscode.Uri.file('.github/workflows/ci.yml');
      const document = new MockTextDocument(uri);
      
      mockParser.parse.mockReturnValue({
        success: false,
        error: { message: 'Invalid YAML' }
      });
      
      // Should not throw
      await expect(documentManager.refreshDocument(document)).resolves.not.toThrow();
      
      expect(mockParser.extractActionReferences).not.toHaveBeenCalled();
      expect(mockVersionService.getLatestVersion).not.toHaveBeenCalled();
    });

    it('should continue processing other actions if one fails', async () => {
      const uri = vscode.Uri.file('.github/workflows/ci.yml');
      const document = new MockTextDocument(uri);
      
      const mockActionRef1 = {
        owner: 'actions',
        repo: 'checkout',
        version: 'v3',
        versionType: 'tag' as const,
        line: 4,
        startColumn: 14,
        endColumn: 36,
        fullReference: 'actions/checkout@v3'
      };
      
      const mockActionRef2 = {
        owner: 'actions',
        repo: 'setup-node',
        version: 'v3',
        versionType: 'tag' as const,
        line: 5,
        startColumn: 14,
        endColumn: 38,
        fullReference: 'actions/setup-node@v3'
      };
      
      mockParser.parse.mockReturnValue({ success: true, data: {} });
      mockParser.extractActionReferences.mockReturnValue([mockActionRef1, mockActionRef2]);
      
      // First action fails, second succeeds
      mockVersionService.getLatestVersion
        .mockRejectedValueOnce(new Error('Network error'))
        .mockResolvedValueOnce({
          latestVersion: 'v4',
          latestVersionType: 'tag',
          cached: false
        });
      
      await documentManager.refreshDocument(document);
      
      // Both actions should be queried
      expect(mockVersionService.getLatestVersion).toHaveBeenCalledTimes(2);
    });
  });

  describe('cancelPendingUpdates', () => {
    it('should cancel pending debounced updates', async () => {
      const uri = vscode.Uri.file('.github/workflows/ci.yml');
      const document = new MockTextDocument(uri);
      const event = { document } as unknown as vscode.TextDocumentChangeEvent;
      
      mockParser.parse.mockReturnValue({ success: true, data: {} });
      mockParser.extractActionReferences.mockReturnValue([]);
      
      // Trigger change
      await documentManager.onDocumentChange(event);
      
      // Cancel before debounce completes
      documentManager.cancelPendingUpdates(document);
      
      // Wait for debounce delay
      await new Promise(resolve => setTimeout(resolve, 350));
      
      // Parser should not be called
      expect(mockParser.parse).not.toHaveBeenCalled();
    });
  });

  describe('dispose', () => {
    it('should clear all pending timers', async () => {
      const uri1 = vscode.Uri.file('.github/workflows/ci.yml');
      const uri2 = vscode.Uri.file('.github/workflows/deploy.yml');
      const document1 = new MockTextDocument(uri1);
      const document2 = new MockTextDocument(uri2);
      const event1 = { document: document1 } as unknown as vscode.TextDocumentChangeEvent;
      const event2 = { document: document2 } as unknown as vscode.TextDocumentChangeEvent;
      
      mockParser.parse.mockReturnValue({ success: true, data: {} });
      mockParser.extractActionReferences.mockReturnValue([]);
      
      // Trigger changes for multiple documents
      await documentManager.onDocumentChange(event1);
      await documentManager.onDocumentChange(event2);
      
      // Dispose
      documentManager.dispose();
      
      // Wait for debounce delay
      await new Promise(resolve => setTimeout(resolve, 350));
      
      // Parser should not be called for any document
      expect(mockParser.parse).not.toHaveBeenCalled();
    });
  });
});
