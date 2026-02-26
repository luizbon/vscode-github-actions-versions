/**
 * Property-based tests for UpgradeCommands
 * 
 * **Validates: Requirements 5.2, 5.3, 5.5**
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
    constructor(public fsPath: string, public path: string = fsPath) {}
    static file(path: string): MockUri {
      return new MockUri(path);
    }
  }

  class MockWorkspaceEdit {
    private edits: Array<{ uri: MockUri; range: MockRange; newText: string }> = [];

    replace(uri: MockUri, range: MockRange, newText: string): void {
      this.edits.push({ uri, range, newText });
    }

    getEdits(): Array<{ uri: MockUri; range: MockRange; newText: string }> {
      return this.edits;
    }
  }

  return {
    Position: MockPosition,
    Range: MockRange,
    Uri: MockUri,
    WorkspaceEdit: MockWorkspaceEdit,
    EndOfLine: {
      LF: 1,
      CRLF: 2
    },
    workspace: {
      applyEdit: jest.fn().mockResolvedValue(true)
    },
    window: {
      showInformationMessage: jest.fn(),
      showErrorMessage: jest.fn(),
      showWarningMessage: jest.fn()
    }
  };
}, { virtual: true });

import { UpgradeCommands } from './upgrade-commands';
import { YAMLParser } from '../parser';
import { ActionReference } from '../types';
import * as vscode from 'vscode';

// Mock TextDocument
class MockTextDocument implements vscode.TextDocument {
  constructor(
    public uri: vscode.Uri,
    private lines: string[],
    public languageId: string = 'yaml'
  ) {}

  fileName = '';
  isUntitled = false;
  isDirty = false;
  isClosed = false;
  version = 1;
  eol = vscode.EndOfLine.LF;
  lineCount = this.lines.length;
  encoding = 'utf-8';

  save(): Thenable<boolean> {
    return Promise.resolve(true);
  }

  getText(): string {
    return this.lines.join('\n');
  }

  getWordRangeAtPosition(): vscode.Range | undefined {
    return undefined;
  }

  lineAt(line: number | vscode.Position): vscode.TextLine {
    const lineNum = typeof line === 'number' ? line : line.line;
    const text = this.lines[lineNum] || '';
    return {
      lineNumber: lineNum,
      text,
      range: new vscode.Range(new vscode.Position(lineNum, 0), new vscode.Position(lineNum, text.length)),
      rangeIncludingLineBreak: new vscode.Range(new vscode.Position(lineNum, 0), new vscode.Position(lineNum, text.length)),
      firstNonWhitespaceCharacterIndex: 0,
      isEmptyOrWhitespace: text.trim().length === 0
    };
  }

  offsetAt(): number {
    return 0;
  }

  positionAt(): vscode.Position {
    return new vscode.Position(0, 0);
  }

  validateRange(range: vscode.Range): vscode.Range {
    return range;
  }

  validatePosition(position: vscode.Position): vscode.Position {
    return position;
  }
}

describe('UpgradeCommands Property Tests', () => {
  let upgradeCommands: UpgradeCommands;
  let mockParser: YAMLParser;

  beforeEach(() => {
    mockParser = {} as YAMLParser;
    upgradeCommands = new UpgradeCommands(mockParser);
    
    // Clear all mocks including the workspace.applyEdit mock
    jest.clearAllMocks();
    
    // Reset the applyEdit mock to return true
    (vscode.workspace.applyEdit as jest.Mock).mockResolvedValue(true);
  });

  /**
   * Property 10: Version Replacement Preserves Document Structure
   * For any action reference upgrade, replacing the old version with the new version
   * should only modify the version portion of the reference, leaving the owner, repo,
   * and surrounding content unchanged.
   * 
   * **Validates: Requirements 5.2**
   */
  describe('Property 10: Version Replacement Preserves Document Structure', () => {
    it('should only modify the version portion of the reference', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            owner: fc.stringOf(fc.constantFrom('a', 'b', 'c', '-'), { minLength: 1, maxLength: 10 }),
            repo: fc.stringOf(fc.constantFrom('a', 'b', 'c', '-'), { minLength: 1, maxLength: 10 }),
            oldVersion: fc.oneof(
              fc.constant('v1'),
              fc.constant('v2.0.0'),
              fc.constant('main'),
              fc.constant('abc123')
            ),
            newVersion: fc.oneof(
              fc.constant('v2'),
              fc.constant('v3.0.0'),
              fc.constant('v2.1.0')
            ),
            lineNumber: fc.integer({ min: 0, max: 100 }),
            prefix: fc.constant('      - uses: '),
            suffix: fc.constant('')
          }),
          async ({ owner, repo, oldVersion, newVersion, lineNumber, prefix, suffix }) => {
            // Clear mocks for this iteration
            jest.clearAllMocks();
            (vscode.workspace.applyEdit as jest.Mock).mockResolvedValue(true);
            
            const oldReference = `${owner}/${repo}@${oldVersion}`;
            const newReference = `${owner}/${repo}@${newVersion}`;
            const lineText = `${prefix}${oldReference}${suffix}`;

            const actionRef: ActionReference = {
              owner,
              repo,
              version: oldVersion,
              versionType: 'tag',
              line: lineNumber,
              startColumn: prefix.length,
              endColumn: prefix.length + oldReference.length,
              fullReference: oldReference
            };

            const lines = Array(lineNumber + 1).fill('');
            lines[lineNumber] = lineText;

            const uri = vscode.Uri.file('.github/workflows/test.yml');
            const document = new MockTextDocument(uri, lines);

            await upgradeCommands.upgradeAction(document, actionRef, newVersion);

            // Verify workspace.applyEdit was called
            expect(vscode.workspace.applyEdit).toHaveBeenCalled();

            // Get the most recent edit that was created
            const calls = (vscode.workspace.applyEdit as jest.Mock).mock.calls;
            const editCall = calls[calls.length - 1][0];
            const edits = editCall.getEdits();

            expect(edits.length).toBe(1);
            expect(edits[0].newText).toBe(newReference);

            // Verify only the reference was replaced, not the prefix or suffix
            expect(edits[0].range.start.line).toBe(lineNumber);
            expect(edits[0].range.start.character).toBe(prefix.length);
            expect(edits[0].range.end.character).toBe(prefix.length + oldReference.length);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should preserve surrounding whitespace and indentation', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            owner: fc.constant('actions'),
            repo: fc.constant('checkout'),
            oldVersion: fc.constant('v3'),
            newVersion: fc.constant('v4'),
            indentation: fc.stringOf(fc.constant(' '), { minLength: 0, maxLength: 10 })
          }),
          async ({ owner, repo, oldVersion, newVersion, indentation }) => {
            // Clear mocks for this iteration
            jest.clearAllMocks();
            (vscode.workspace.applyEdit as jest.Mock).mockResolvedValue(true);
            
            const oldReference = `${owner}/${repo}@${oldVersion}`;
            const newReference = `${owner}/${repo}@${newVersion}`;
            const prefix = `${indentation}- uses: `;
            const lineText = `${prefix}${oldReference}`;

            const actionRef: ActionReference = {
              owner,
              repo,
              version: oldVersion,
              versionType: 'tag',
              line: 5,
              startColumn: prefix.length,
              endColumn: prefix.length + oldReference.length,
              fullReference: oldReference
            };

            const lines = Array(6).fill('');
            lines[5] = lineText;

            const uri = vscode.Uri.file('.github/workflows/test.yml');
            const document = new MockTextDocument(uri, lines);

            await upgradeCommands.upgradeAction(document, actionRef, newVersion);

            const editCall = (vscode.workspace.applyEdit as jest.Mock).mock.calls[0][0];
            const edits = editCall.getEdits();

            // Verify the edit starts after the indentation and prefix
            expect(edits[0].range.start.character).toBe(prefix.length);
            expect(edits[0].newText).toBe(newReference);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should handle actions at different line positions', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 0, max: 1000 }),
          async (lineNumber) => {
            // Clear mocks for this iteration
            jest.clearAllMocks();
            (vscode.workspace.applyEdit as jest.Mock).mockResolvedValue(true);
            
            const owner = 'actions';
            const repo = 'checkout';
            const oldVersion = 'v3';
            const newVersion = 'v4';
            const oldReference = `${owner}/${repo}@${oldVersion}`;
            const prefix = '      - uses: ';
            const lineText = `${prefix}${oldReference}`;

            const actionRef: ActionReference = {
              owner,
              repo,
              version: oldVersion,
              versionType: 'tag',
              line: lineNumber,
              startColumn: prefix.length,
              endColumn: prefix.length + oldReference.length,
              fullReference: oldReference
            };

            const lines = Array(lineNumber + 1).fill('');
            lines[lineNumber] = lineText;

            const uri = vscode.Uri.file('.github/workflows/test.yml');
            const document = new MockTextDocument(uri, lines);

            await upgradeCommands.upgradeAction(document, actionRef, newVersion);

            const editCall = (vscode.workspace.applyEdit as jest.Mock).mock.calls[0][0];
            const edits = editCall.getEdits();

            // Verify the edit is at the correct line
            expect(edits[0].range.start.line).toBe(lineNumber);
            expect(edits[0].range.end.line).toBe(lineNumber);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  /**
   * Property 11: Version Format Preservation
   * For any action reference upgrade, the version reference format (tag, branch, or SHA)
   * should be preserved unless explicitly changed by the user.
   * 
   * **Validates: Requirements 5.3**
   */
  describe('Property 11: Version Format Preservation', () => {
    it('should preserve tag format when upgrading tags', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            owner: fc.constant('actions'),
            repo: fc.constant('checkout'),
            oldVersion: fc.oneof(fc.constant('v1'), fc.constant('v2'), fc.constant('v3')),
            newVersion: fc.oneof(fc.constant('v4'), fc.constant('v5'))
          }),
          async ({ owner, repo, oldVersion, newVersion }) => {
            // Clear mocks for this iteration
            jest.clearAllMocks();
            (vscode.workspace.applyEdit as jest.Mock).mockResolvedValue(true);
            
            const oldReference = `${owner}/${repo}@${oldVersion}`;
            const newReference = `${owner}/${repo}@${newVersion}`;
            const lineText = `      - uses: ${oldReference}`;

            const actionRef: ActionReference = {
              owner,
              repo,
              version: oldVersion,
              versionType: 'tag',
              line: 5,
              startColumn: 14,
              endColumn: 14 + oldReference.length,
              fullReference: oldReference
            };

            const lines = Array(6).fill('');
            lines[5] = lineText;

            const uri = vscode.Uri.file('.github/workflows/test.yml');
            const document = new MockTextDocument(uri, lines);

            await upgradeCommands.upgradeAction(document, actionRef, newVersion);

            const editCall = (vscode.workspace.applyEdit as jest.Mock).mock.calls[0][0];
            const edits = editCall.getEdits();

            // Verify the new version is a tag (starts with 'v')
            expect(edits[0].newText).toBe(newReference);
            expect(newVersion.startsWith('v')).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should prompt for confirmation when changing from branch to tag', async () => {
      const owner = 'actions';
      const repo = 'checkout';
      const oldVersion = 'main';
      const newVersion = 'v4';
      const oldReference = `${owner}/${repo}@${oldVersion}`;

      const actionRef: ActionReference = {
        owner,
        repo,
        version: oldVersion,
        versionType: 'branch',
        line: 5,
        startColumn: 14,
        endColumn: 14 + oldReference.length,
        fullReference: oldReference
      };

      (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Yes');

      const result = await upgradeCommands.confirmVersionFormatChange(actionRef, newVersion);

      expect(result).toBe(true);
      expect(vscode.window.showWarningMessage).toHaveBeenCalled();
    });

    it('should prompt for confirmation when changing from SHA to tag', async () => {
      const owner = 'actions';
      const repo = 'checkout';
      const oldVersion = 'abc123def456';
      const newVersion = 'v4';
      const oldReference = `${owner}/${repo}@${oldVersion}`;

      const actionRef: ActionReference = {
        owner,
        repo,
        version: oldVersion,
        versionType: 'sha',
        line: 5,
        startColumn: 14,
        endColumn: 14 + oldReference.length,
        fullReference: oldReference
      };

      (vscode.window.showWarningMessage as jest.Mock).mockResolvedValue('Yes');

      const result = await upgradeCommands.confirmVersionFormatChange(actionRef, newVersion);

      expect(result).toBe(true);
      expect(vscode.window.showWarningMessage).toHaveBeenCalled();
    });

    it('should not prompt for confirmation when upgrading tag to tag', async () => {
      const owner = 'actions';
      const repo = 'checkout';
      const oldVersion = 'v3';
      const newVersion = 'v4';
      const oldReference = `${owner}/${repo}@${oldVersion}`;

      const actionRef: ActionReference = {
        owner,
        repo,
        version: oldVersion,
        versionType: 'tag',
        line: 5,
        startColumn: 14,
        endColumn: 14 + oldReference.length,
        fullReference: oldReference
      };

      const result = await upgradeCommands.confirmVersionFormatChange(actionRef, newVersion);

      expect(result).toBe(true);
      expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
    });
  });

  /**
   * Property 12: Batch Upgrade Consistency
   * For any set of action references with available upgrades, performing a batch upgrade
   * should successfully upgrade all references that would succeed individually.
   * 
   * **Validates: Requirements 5.5**
   */
  describe('Property 12: Batch Upgrade Consistency', () => {
    it('should upgrade all actions in the batch', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.record({
              owner: fc.stringOf(fc.constantFrom('a', 'b', 'c'), { minLength: 1, maxLength: 5 }),
              repo: fc.stringOf(fc.constantFrom('x', 'y', 'z'), { minLength: 1, maxLength: 5 }),
              oldVersion: fc.constant('v1'),
              newVersion: fc.constant('v2'),
              line: fc.integer({ min: 0, max: 100 })
            }),
            { minLength: 1, maxLength: 10 }
          ),
          async (actions) => {
            // Clear mocks for this iteration
            jest.clearAllMocks();
            (vscode.workspace.applyEdit as jest.Mock).mockResolvedValue(true);
            
            const upgrades = new Map<ActionReference, string>();
            const lines: string[] = [];

            // Create action references and document lines
            for (const action of actions) {
              const oldReference = `${action.owner}/${action.repo}@${action.oldVersion}`;
              const lineText = `      - uses: ${oldReference}`;

              const actionRef: ActionReference = {
                owner: action.owner,
                repo: action.repo,
                version: action.oldVersion,
                versionType: 'tag',
                line: action.line,
                startColumn: 14,
                endColumn: 14 + oldReference.length,
                fullReference: oldReference
              };

              upgrades.set(actionRef, action.newVersion);

              // Ensure lines array is large enough
              while (lines.length <= action.line) {
                lines.push('');
              }
              lines[action.line] = lineText;
            }

            const uri = vscode.Uri.file('.github/workflows/test.yml');
            const document = new MockTextDocument(uri, lines);

            const count = await upgradeCommands.upgradeAllActions(document, upgrades);

            expect(count).toBe(actions.length);
            expect(vscode.workspace.applyEdit).toHaveBeenCalled();

            const editCall = (vscode.workspace.applyEdit as jest.Mock).mock.calls[0][0];
            const edits = editCall.getEdits();

            // Verify all actions were included in the edit
            expect(edits.length).toBe(actions.length);
          }
        ),
        { numRuns: 50 }
      );
    });

    it('should handle empty upgrade list', async () => {
      const upgrades = new Map<ActionReference, string>();
      const uri = vscode.Uri.file('.github/workflows/test.yml');
      const document = new MockTextDocument(uri, []);

      const count = await upgradeCommands.upgradeAllActions(document, upgrades);

      expect(count).toBe(0);
      expect(vscode.window.showInformationMessage).toHaveBeenCalledWith('No actions to upgrade');
    });

    it('should create a single edit operation for all upgrades', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.integer({ min: 2, max: 5 }),
          async (numActions) => {
            // Clear mocks for this iteration
            jest.clearAllMocks();
            (vscode.workspace.applyEdit as jest.Mock).mockResolvedValue(true);
            
            const upgrades = new Map<ActionReference, string>();
            const lines: string[] = [];

            for (let i = 0; i < numActions; i++) {
              const owner = 'actions';
              const repo = `action${i}`;
              const oldVersion = 'v1';
              const newVersion = 'v2';
              const oldReference = `${owner}/${repo}@${oldVersion}`;
              const lineText = `      - uses: ${oldReference}`;

              const actionRef: ActionReference = {
                owner,
                repo,
                version: oldVersion,
                versionType: 'tag',
                line: i * 2,
                startColumn: 14,
                endColumn: 14 + oldReference.length,
                fullReference: oldReference
              };

              upgrades.set(actionRef, newVersion);
              lines[i * 2] = lineText;
            }

            const uri = vscode.Uri.file('.github/workflows/test.yml');
            const document = new MockTextDocument(uri, lines);

            await upgradeCommands.upgradeAllActions(document, upgrades);

            // Verify applyEdit was called exactly once
            expect(vscode.workspace.applyEdit).toHaveBeenCalledTimes(1);
          }
        ),
        { numRuns: 50 }
      );
    });
  });
});
