/**
 * Property-based tests for DocumentManager
 * 
 * **Validates: Requirements 1.1, 1.2, 1.3**
 */

import * as fc from 'fast-check';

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

// Mock VS Code TextDocument
class MockTextDocument implements vscode.TextDocument {
  constructor(public uri: vscode.Uri, public languageId: string = 'yaml') {}
  
  fileName = '';
  isUntitled = false;
  isDirty = false;
  isClosed = false;
  version = 1;
  eol = vscode.EndOfLine.LF;
  lineCount = 1;
  encoding = 'utf-8';
  
  save(): Thenable<boolean> { return Promise.resolve(true); }
  getText(): string { return ''; }
  getWordRangeAtPosition(): vscode.Range | undefined { return undefined; }
  lineAt(_line: number | vscode.Position): vscode.TextLine {
    return {
      lineNumber: 0,
      text: '',
      range: new vscode.Range(0, 0, 0, 0),
      rangeIncludingLineBreak: new vscode.Range(0, 0, 0, 0),
      firstNonWhitespaceCharacterIndex: 0,
      isEmptyOrWhitespace: true
    };
  }
  offsetAt(): number { return 0; }
  positionAt(): vscode.Position { return new vscode.Position(0, 0); }
  validateRange(range: vscode.Range): vscode.Range { return range; }
  validatePosition(position: vscode.Position): vscode.Position { return position; }
}

describe('DocumentManager Property Tests', () => {
  let documentManager: DocumentManager;
  let mockParser: YAMLParser;
  let mockVersionService: VersionQueryService;
  let mockConfigManager: ConfigurationManager;

  beforeEach(() => {
    mockParser = {} as YAMLParser;
    mockVersionService = {} as VersionQueryService;
    mockConfigManager = {
      isEnabled: () => true,
      getExcludedActions: () => [],
      getCacheDuration: () => 3600,
      shouldShowCodeLens: () => true,
      isDebugMode: () => false,
      onConfigurationChange: () => ({ dispose: () => {} })
    } as unknown as ConfigurationManager;
    
    documentManager = new DocumentManager(mockParser, mockVersionService, mockConfigManager);
  });

  /**
   * Property 1: Workflow File Pattern Matching
   * For any file path, the extension should activate if and only if the path matches
   * .github/workflows/*.yml or .github/workflows/*.yaml
   * 
   * **Validates: Requirements 1.1, 1.2, 1.3**
   */
  describe('Property 1: Workflow File Pattern Matching', () => {
    it('should activate for .github/workflows/*.yml files', () => {
      fc.assert(
        fc.property(
          fc.stringOf(fc.constantFrom('a', 'b', 'c', '-', '_'), { minLength: 1, maxLength: 20 }),
          (filename) => {
            const path = `.github/workflows/${filename}.yml`;
            const uri = vscode.Uri.file(path);
            const document = new MockTextDocument(uri);
            
            const result = documentManager.isWorkflowFile(document);
            
            expect(result).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should activate for .github/workflows/*.yaml files', () => {
      fc.assert(
        fc.property(
          fc.stringOf(fc.constantFrom('a', 'b', 'c', '-', '_'), { minLength: 1, maxLength: 20 }),
          (filename) => {
            const path = `.github/workflows/${filename}.yaml`;
            const uri = vscode.Uri.file(path);
            const document = new MockTextDocument(uri);
            
            const result = documentManager.isWorkflowFile(document);
            
            expect(result).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should not activate for non-workflow files', () => {
      fc.assert(
        fc.property(
          fc.oneof(
            // Files in wrong directory
            fc.constant('src/test.yml'),
            fc.constant('test.yaml'),
            fc.constant('.github/test.yml'),
            // Files with wrong extension
            fc.constant('.github/workflows/test.txt'),
            fc.constant('.github/workflows/test.json'),
            fc.constant('.github/workflows/test.md'),
            // Empty or invalid paths
            fc.constant(''),
            fc.constant('/'),
            fc.constant('.yml'),
            fc.constant('.yaml')
          ),
          (path) => {
            const uri = vscode.Uri.file(path);
            const document = new MockTextDocument(uri);
            
            const result = documentManager.isWorkflowFile(document);
            
            expect(result).toBe(false);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should handle both forward and backward slashes', () => {
      fc.assert(
        fc.property(
          fc.constantFrom('/', '\\'),
          fc.stringOf(fc.constantFrom('a', 'b', 'c', '-', '_'), { minLength: 1, maxLength: 20 }),
          fc.constantFrom('yml', 'yaml'),
          (separator, filename, extension) => {
            const path = `.github${separator}workflows${separator}${filename}.${extension}`;
            const uri = vscode.Uri.file(path);
            const document = new MockTextDocument(uri);
            
            const result = documentManager.isWorkflowFile(document);
            
            expect(result).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should be case-insensitive for file extensions', () => {
      fc.assert(
        fc.property(
          fc.stringOf(fc.constantFrom('a', 'b', 'c'), { minLength: 1, maxLength: 10 }),
          fc.constantFrom('yml', 'YML', 'Yml', 'yaml', 'YAML', 'Yaml'),
          (filename, extension) => {
            const path = `.github/workflows/${filename}.${extension}`;
            const uri = vscode.Uri.file(path);
            const document = new MockTextDocument(uri);
            
            const result = documentManager.isWorkflowFile(document);
            
            expect(result).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
