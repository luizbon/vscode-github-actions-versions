/**
 * Property-based tests for ActionVersionCodeLensProvider
 * 
 * **Validates: Requirements 4.1**
 * 
 * Feature: github-actions-version-lens, Property 7: For any action reference with version info, a CodeLens should be created at correct line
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
        // Called with Position objects: new Range(Position, Position)
        this.start = startLine;
        this.end = startChar as unknown as MockPosition;
      } else {
        // Called with numbers: new Range(line, char, line, char)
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

import * as fc from 'fast-check';
import * as vscode from 'vscode';
import { ActionVersionCodeLensProvider, ActionCodeLens } from './codelens-provider';

describe('ActionVersionCodeLensProvider - Property Tests', () => {
  let provider: ActionVersionCodeLensProvider;
  let mockConfigManager: any;

  beforeEach(() => {
    // Create mock configuration manager
    mockConfigManager = {
      getExcludedActions: jest.fn().mockReturnValue([]),
      isEnabled: jest.fn().mockReturnValue(true),
      shouldShowCodeLens: jest.fn().mockReturnValue(true),
      getCacheDuration: jest.fn().mockReturnValue(3600),
      isDebugMode: jest.fn().mockReturnValue(false),
      onConfigurationChange: jest.fn()
    };
    
    provider = new ActionVersionCodeLensProvider(undefined, mockConfigManager);
  });

  describe('Property 7: CodeLens Creation for Action References', () => {
    /**
     * Arbitrary generator for valid action references
     * Format: owner/repo@version
     */
    const actionReferenceArbitrary = fc.record({
      owner: fc.stringMatching(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/), // GitHub username pattern
      repo: fc.stringMatching(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/), // GitHub repo name pattern
      version: fc.oneof(
        // Semantic version tags
        fc.tuple(fc.nat(10), fc.nat(20), fc.nat(50)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
        // Branch names
        fc.stringMatching(/^[a-zA-Z0-9_.-]{1,50}$/),
        // SHA (40 character hex)
        fc.hexaString({ minLength: 40, maxLength: 40 })
      )
    }).map(({ owner, repo, version }) => `${owner}/${repo}@${version}`);

    /**
     * Arbitrary generator for workflow YAML with action references
     * Returns both the YAML content and expected action references
     */
    const workflowWithActionsArbitrary = fc.array(actionReferenceArbitrary, { minLength: 1, maxLength: 10 }).map(actions => {
      // Build workflow with actions
      const steps = actions.map((action, index) => 
        `      - name: Step ${index + 1}
        uses: ${action}`
      ).join('\n');

      const yaml = `name: Test Workflow
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
${steps}`;

      return { yaml, actions };
    });

    /**
     * Mock TextDocument for testing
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

    it('should create a CodeLens for any action reference with version info', async () => {
      await fc.assert(
        fc.asyncProperty(workflowWithActionsArbitrary, async ({ yaml, actions }) => {
          // Create mock document
          const document = createMockDocument(yaml);

          // Provide CodeLenses
          const codeLenses = await provider.provideCodeLenses(document);

          // Should create a CodeLens for each action
          expect(codeLenses).toBeDefined();
          expect(Array.isArray(codeLenses)).toBe(true);
          expect(codeLenses.length).toBe(actions.length);

          // Each CodeLens should have required properties
          codeLenses.forEach((codeLens) => {
            // Should be an ActionCodeLens
            expect(codeLens).toHaveProperty('range');
            expect(codeLens).toHaveProperty('actionReference');

            // Range should be valid
            expect(codeLens.range).toBeDefined();
            expect(codeLens.range.start).toBeDefined();
            expect(codeLens.range.end).toBeDefined();
            expect(codeLens.range.start.line).toBeGreaterThanOrEqual(0);
            expect(codeLens.range.end.line).toBeGreaterThanOrEqual(0);

            // ActionReference should be valid
            const actionCodeLens = codeLens as ActionCodeLens;
            expect(actionCodeLens.actionReference).toBeDefined();
            expect(actionCodeLens.actionReference.owner).toBeTruthy();
            expect(actionCodeLens.actionReference.repo).toBeTruthy();
            expect(actionCodeLens.actionReference.version).toBeTruthy();
            expect(actionCodeLens.actionReference.fullReference).toMatch(/^[^/]+\/[^@]+@.+$/);
          });
        }),
        { numRuns: 100 }
      );
    });

    it('should create CodeLens at the correct line for each action reference', async () => {
      await fc.assert(
        fc.asyncProperty(workflowWithActionsArbitrary, async ({ yaml }) => {
          // Create mock document
          const document = createMockDocument(yaml);

          // Provide CodeLenses
          const codeLenses = await provider.provideCodeLenses(document);

          // Each CodeLens should be at the line of the action reference
          codeLenses.forEach((codeLens) => {
            const actionCodeLens = codeLens as ActionCodeLens;
            const actionRef = actionCodeLens.actionReference;

            // CodeLens range should be at the action reference line
            expect(codeLens.range.start.line).toBe(actionRef.line);
            expect(codeLens.range.end.line).toBe(actionRef.line);

            // Line number should be valid (non-negative)
            expect(actionRef.line).toBeGreaterThanOrEqual(0);

            // The line should contain the action reference
            const lineText = document.lineAt(actionRef.line).text;
            expect(lineText).toContain('uses:');
          });
        }),
        { numRuns: 100 }
      );
    });

    it('should create exactly one CodeLens per action reference', async () => {
      await fc.assert(
        fc.asyncProperty(workflowWithActionsArbitrary, async ({ yaml, actions }) => {
          // Create mock document
          const document = createMockDocument(yaml);

          // Provide CodeLenses
          const codeLenses = await provider.provideCodeLenses(document);

          // Should have exactly one CodeLens per action
          expect(codeLenses.length).toBe(actions.length);

          // Extract all action references from CodeLenses
          const codeLensRefs = codeLenses.map(cl => (cl as ActionCodeLens).actionReference.fullReference);

          // Each action should have a corresponding CodeLens
          actions.forEach(action => {
            expect(codeLensRefs).toContain(action);
          });
        }),
        { numRuns: 100 }
      );
    });

    it('should handle workflows with no actions by returning empty array', async () => {
      /**
       * Generator for workflows without any action references
       */
      const noActionWorkflowArbitrary = fc.oneof(
        fc.constant(`name: No Actions
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - name: Run script
        run: echo "Hello"`),
        
        fc.constant(`name: Empty Jobs
on: push
jobs:
  test:
    runs-on: ubuntu-latest`),
        
        fc.constant(`name: Multiple Steps No Actions
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - name: Step 1
        run: echo "Step 1"
      - name: Step 2
        run: echo "Step 2"`)
      );

      await fc.assert(
        fc.asyncProperty(noActionWorkflowArbitrary, async (yaml) => {
          // Create mock document
          const document = createMockDocument(yaml);

          // Provide CodeLenses
          const codeLenses = await provider.provideCodeLenses(document);

          // Should return empty array
          expect(codeLenses).toBeDefined();
          expect(Array.isArray(codeLenses)).toBe(true);
          expect(codeLenses.length).toBe(0);
        }),
        { numRuns: 100 }
      );
    });

    it('should handle workflows with multiple jobs and multiple actions', async () => {
      /**
       * Generator for complex workflows with multiple jobs
       */
      const complexWorkflowArbitrary = fc.array(
        fc.record({
          jobId: fc.stringMatching(/^[a-z][a-z0-9_-]{0,20}$/),
          actions: fc.array(actionReferenceArbitrary, { minLength: 1, maxLength: 5 })
        }),
        { minLength: 1, maxLength: 3 }
      ).map(jobs => {
        // Ensure unique job IDs by appending index
        const uniqueJobs = jobs.map((job, index) => ({
          ...job,
          jobId: `${job.jobId}-${index}`
        }));
        
        const jobsYaml = uniqueJobs.map(job => {
          const steps = job.actions.map((action, index) =>
            `      - name: Step ${index + 1}
        uses: ${action}`
          ).join('\n');

          return `  ${job.jobId}:
    runs-on: ubuntu-latest
    steps:
${steps}`;
        }).join('\n');

        const yaml = `name: Complex Workflow
on: push
jobs:
${jobsYaml}`;

        // Count total actions across all jobs
        const totalActions = uniqueJobs.reduce((sum, job) => sum + job.actions.length, 0);

        return { yaml, totalActions };
      });

      await fc.assert(
        fc.asyncProperty(complexWorkflowArbitrary, async ({ yaml, totalActions }) => {
          // Create mock document
          const document = createMockDocument(yaml);

          // Provide CodeLenses
          const codeLenses = await provider.provideCodeLenses(document);

          // Should create CodeLens for all actions across all jobs
          expect(codeLenses.length).toBe(totalActions);

          // All CodeLenses should be valid
          codeLenses.forEach(codeLens => {
            const actionCodeLens = codeLens as ActionCodeLens;
            expect(actionCodeLens.actionReference).toBeDefined();
            expect(actionCodeLens.actionReference.fullReference).toMatch(/^[^/]+\/[^@]+@.+$/);
          });
        }),
        { numRuns: 100 }
      );
    });

    it('should exclude local path references from CodeLens creation', async () => {
      /**
       * Generator for workflows with local path references
       */
      const localPathWorkflowArbitrary = fc.array(
        fc.oneof(
          fc.constant('./local-action'),
          fc.constant('../parent-action'),
          fc.constant('./path/to/action'),
          fc.constant('../path/to/action')
        ),
        { minLength: 1, maxLength: 5 }
      ).map(localPaths => {
        const steps = localPaths.map((path, index) =>
          `      - name: Local Step ${index + 1}
        uses: ${path}`
        ).join('\n');

        return `name: Local Actions
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
${steps}`;
      });

      await fc.assert(
        fc.asyncProperty(localPathWorkflowArbitrary, async (yaml) => {
          // Create mock document
          const document = createMockDocument(yaml);

          // Provide CodeLenses
          const codeLenses = await provider.provideCodeLenses(document);

          // Should not create CodeLens for local path references
          expect(codeLenses.length).toBe(0);
        }),
        { numRuns: 100 }
      );
    });

    it('should create CodeLens only for remote actions when mixed with local paths', async () => {
      /**
       * Generator for workflows with both local and remote actions
       */
      const mixedActionsArbitrary = fc.tuple(
        fc.array(actionReferenceArbitrary, { minLength: 1, maxLength: 3 }),
        fc.array(
          fc.oneof(fc.constant('./local-action'), fc.constant('../parent-action')),
          { minLength: 1, maxLength: 3 }
        )
      ).map(([remoteActions, localActions]) => {
        // Interleave remote and local actions
        const allActions = [...remoteActions, ...localActions].sort(() => Math.random() - 0.5);
        
        const steps = allActions.map((action, index) =>
          `      - name: Step ${index + 1}
        uses: ${action}`
        ).join('\n');

        const yaml = `name: Mixed Actions
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
${steps}`;

        return { yaml, expectedRemoteCount: remoteActions.length, remoteActions };
      });

      await fc.assert(
        fc.asyncProperty(mixedActionsArbitrary, async ({ yaml, expectedRemoteCount, remoteActions }) => {
          // Create mock document
          const document = createMockDocument(yaml);

          // Provide CodeLenses
          const codeLenses = await provider.provideCodeLenses(document);

          // Should create CodeLens only for remote actions
          expect(codeLenses.length).toBe(expectedRemoteCount);

          // Verify no local paths in CodeLens results
          codeLenses.forEach(codeLens => {
            const actionCodeLens = codeLens as ActionCodeLens;
            expect(actionCodeLens.actionReference.fullReference).not.toMatch(/^\.\.?\//);
            expect(actionCodeLens.actionReference.fullReference).toMatch(/^[^/]+\/[^@]+@.+$/);
          });

          // Verify all remote actions have CodeLens
          const codeLensRefs = codeLenses.map(cl => (cl as ActionCodeLens).actionReference.fullReference);
          remoteActions.forEach(remoteAction => {
            expect(codeLensRefs).toContain(remoteAction);
          });
        }),
        { numRuns: 100 }
      );
    });

    it('should handle invalid YAML by returning empty array', async () => {
      /**
       * Generator for invalid YAML strings
       */
      const invalidYamlArbitrary = fc.oneof(
        fc.stringMatching(/^[a-z]+$/).map(key => `${key}: "unclosed string`),
        fc.stringMatching(/^[a-z]+$/).map(key => `${key}: [item1, item2`),
        fc.stringMatching(/^[a-z]+$/).map(key => `${key}:\n\tvalue`)
      );

      await fc.assert(
        fc.asyncProperty(invalidYamlArbitrary, async (invalidYaml) => {
          // Create mock document
          const document = createMockDocument(invalidYaml);

          // Provide CodeLenses - should not throw
          const codeLenses = await provider.provideCodeLenses(document);

          // Should return empty array for invalid YAML
          expect(codeLenses).toBeDefined();
          expect(Array.isArray(codeLenses)).toBe(true);
          expect(codeLenses.length).toBe(0);
        }),
        { numRuns: 100 }
      );
    });

    it('should maintain CodeLens position consistency across multiple calls', async () => {
      await fc.assert(
        fc.asyncProperty(workflowWithActionsArbitrary, async ({ yaml }) => {
          // Create mock document
          const document = createMockDocument(yaml);

          // Call provideCodeLenses multiple times
          const codeLenses1 = await provider.provideCodeLenses(document);
          const codeLenses2 = await provider.provideCodeLenses(document);

          // Should return same number of CodeLenses
          expect(codeLenses1.length).toBe(codeLenses2.length);

          // CodeLenses should be at same positions
          codeLenses1.forEach((cl1, index) => {
            const cl2 = codeLenses2[index];
            const acl1 = cl1 as ActionCodeLens;
            const acl2 = cl2 as ActionCodeLens;

            // Same line
            expect(acl1.actionReference.line).toBe(acl2.actionReference.line);
            
            // Same action reference
            expect(acl1.actionReference.fullReference).toBe(acl2.actionReference.fullReference);
          });
        }),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 8: CodeLens Version Display', () => {
    /**
     * **Validates: Requirements 4.2, 4.3**
     * 
     * For any CodeLens created for an action reference, the display text should include 
     * both the current version being used and the latest available version.
     */

    /**
     * Helper to create mock config manager
     */
    function createMockConfigManager() {
      return {
        getExcludedActions: jest.fn().mockReturnValue([]),
        isEnabled: jest.fn().mockReturnValue(true),
        shouldShowCodeLens: jest.fn().mockReturnValue(true),
        getCacheDuration: jest.fn().mockReturnValue(3600),
        isDebugMode: jest.fn().mockReturnValue(false),
        onConfigurationChange: jest.fn()
      };
    }

    /**
     * Mock VersionQueryService for testing
     */
    class MockVersionQueryService {
      private mockVersions: Map<string, { latestVersion: string; isUpToDate: boolean }> = new Map();

      setMockVersion(owner: string, repo: string, latestVersion: string, isUpToDate: boolean) {
        this.mockVersions.set(`${owner}/${repo}`, { latestVersion, isUpToDate });
      }

      async getLatestVersion(owner: string, repo: string) {
        const key = `${owner}/${repo}`;
        const mock = this.mockVersions.get(key) || { latestVersion: 'v1.0.0', isUpToDate: false };
        return {
          latestVersion: mock.latestVersion,
          latestVersionType: 'tag' as const,
          cached: false
        };
      }

      compareVersions(current: string, latest: string) {
        const key = Object.keys(Object.fromEntries(this.mockVersions)).find(k => 
          this.mockVersions.get(k)?.latestVersion === latest
        );
        const mock = key ? this.mockVersions.get(key) : { isUpToDate: false };
        
        return {
          isUpToDate: mock?.isUpToDate || current === latest,
          currentVersion: current,
          latestVersion: latest,
          upgradeAvailable: !mock?.isUpToDate && current !== latest
        };
      }
    }

    /**
     * Arbitrary generator for version pairs (current, latest)
     */
    const versionPairArbitrary = fc.record({
      current: fc.tuple(fc.nat(10), fc.nat(20), fc.nat(50)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
      latest: fc.tuple(fc.nat(10), fc.nat(20), fc.nat(50)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`)
    });

    /**
     * Mock TextDocument for testing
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

    it('should display both current and latest version in CodeLens text', async () => {
      await fc.assert(
        fc.asyncProperty(versionPairArbitrary, async ({ current, latest }) => {
          // Create a simple workflow with one action
          const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@${current}`;

          const document = createMockDocument(yaml);
          
          // Create provider with mock version service
          const mockService = new MockVersionQueryService();
          mockService.setMockVersion('actions', 'checkout', latest, current === latest);
          const provider = new ActionVersionCodeLensProvider(mockService as any, createMockConfigManager() as any);

          // Provide and resolve CodeLenses
          const codeLenses = await provider.provideCodeLenses(document);
          expect(codeLenses.length).toBe(1);

          const resolved = await provider.resolveCodeLens(codeLenses[0]);

          // CodeLens should have a command with title
          expect(resolved.command).toBeDefined();
          expect(resolved.command?.title).toBeDefined();

          const title = resolved.command!.title;

          // Title should contain the current version
          expect(title).toContain(current);

          // Title should contain the latest version (either as "latest" or explicit version)
          if (current === latest) {
            // When up-to-date, should show "latest"
            expect(title).toContain('latest');
          } else {
            // When upgrade available, should show both versions
            expect(title).toContain(latest);
          }
        }),
        { numRuns: 100 }
      );
    });

    it('should display current version in all CodeLens displays', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.tuple(fc.nat(10), fc.nat(20), fc.nat(50)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
          async (version) => {
            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@${version}`;

            const document = createMockDocument(yaml);
            
            const mockService = new MockVersionQueryService();
            mockService.setMockVersion('actions', 'checkout', 'v99.99.99', false);
            const provider = new ActionVersionCodeLensProvider(mockService as any, createMockConfigManager() as any);

            const codeLenses = await provider.provideCodeLenses(document);
            const resolved = await provider.resolveCodeLens(codeLenses[0]);

            // Current version must be in the title
            expect(resolved.command?.title).toContain(version);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should display latest version information in CodeLens', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.tuple(
            fc.tuple(fc.nat(10), fc.nat(20), fc.nat(50)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
            fc.tuple(fc.nat(10), fc.nat(20), fc.nat(50)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`)
          ),
          async ([current, latest]) => {
            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@${current}`;

            const document = createMockDocument(yaml);
            
            const mockService = new MockVersionQueryService();
            mockService.setMockVersion('actions', 'checkout', latest, current === latest);
            const provider = new ActionVersionCodeLensProvider(mockService as any, createMockConfigManager() as any);

            const codeLenses = await provider.provideCodeLenses(document);
            const resolved = await provider.resolveCodeLens(codeLenses[0]);

            const title = resolved.command?.title || '';

            // Should contain information about latest version
            // Either explicit version or "latest" indicator
            const containsLatestInfo = title.includes(latest) || title.includes('latest');
            expect(containsLatestInfo).toBe(true);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should format version display consistently across multiple actions', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.record({
              owner: fc.constantFrom('actions', 'github', 'docker'),
              repo: fc.constantFrom('checkout', 'setup-node', 'build-push-action'),
              current: fc.tuple(fc.nat(5), fc.nat(10), fc.nat(20)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
              latest: fc.tuple(fc.nat(5), fc.nat(10), fc.nat(20)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`)
            }),
            { minLength: 2, maxLength: 5 }
          ).map(actions => {
            // Ensure unique owner/repo combinations by adding index to repo name
            return actions.map((action, index) => ({
              ...action,
              repo: `${action.repo}-${index}`
            }));
          }),
          async (actions) => {
            // Build workflow with multiple actions
            const steps = actions.map((action, index) => 
              `      - name: Step ${index + 1}
        uses: ${action.owner}/${action.repo}@${action.current}`
            ).join('\n');

            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
${steps}`;

            const document = createMockDocument(yaml);
            
            const mockService = new MockVersionQueryService();
            actions.forEach(action => {
              mockService.setMockVersion(action.owner, action.repo, action.latest, action.current === action.latest);
            });
            const provider = new ActionVersionCodeLensProvider(mockService as any, createMockConfigManager() as any);

            const codeLenses = await provider.provideCodeLenses(document);
            expect(codeLenses.length).toBe(actions.length);

            // Resolve all CodeLenses
            const resolved = await Promise.all(codeLenses.map(cl => provider.resolveCodeLens(cl)));

            // All should have consistent format
            resolved.forEach((cl, index) => {
              const title = cl.command?.title || '';
              const action = actions[index];

              // Should contain current version
              expect(title).toContain(action.current);

              // Should contain latest version info
              const containsLatestInfo = title.includes(action.latest) || title.includes('latest');
              expect(containsLatestInfo).toBe(true);

              // Should have a recognizable format (contains version numbers)
              expect(title).toMatch(/v?\d+\.\d+\.\d+/);
            });
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should handle version display when query fails gracefully', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.tuple(fc.nat(10), fc.nat(20), fc.nat(50)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
          async (version) => {
            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@${version}`;

            const document = createMockDocument(yaml);
            
            // Create provider with failing version service
            const failingService = {
              async getLatestVersion() {
                throw new Error('Network error');
              },
              compareVersions() {
                throw new Error('Network error');
              }
            };
            const provider = new ActionVersionCodeLensProvider(failingService as any, createMockConfigManager() as any);

            const codeLenses = await provider.provideCodeLenses(document);
            const resolved = await provider.resolveCodeLens(codeLenses[0]);

            // Should still have a command with title (error handling)
            expect(resolved.command).toBeDefined();
            expect(resolved.command?.title).toBeDefined();

            // Should still show the current version
            expect(resolved.command?.title).toContain(version);
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 9: CodeLens Indicator Based on Version Status', () => {
    /**
     * **Validates: Requirements 4.4, 4.5, 5.1**
     * 
     * For any action reference, the CodeLens should display a success indicator when 
     * current version equals latest version, and an upgrade indicator when a newer 
     * version is available.
     */

    /**
     * Helper to create mock config manager
     */
    function createMockConfigManager() {
      return {
        getExcludedActions: jest.fn().mockReturnValue([]),
        isEnabled: jest.fn().mockReturnValue(true),
        shouldShowCodeLens: jest.fn().mockReturnValue(true),
        getCacheDuration: jest.fn().mockReturnValue(3600),
        isDebugMode: jest.fn().mockReturnValue(false),
        onConfigurationChange: jest.fn()
      };
    }

    /**
     * Mock VersionQueryService for testing
     */
    class MockVersionQueryService {
      private mockVersions: Map<string, { latestVersion: string; isUpToDate: boolean }> = new Map();

      setMockVersion(owner: string, repo: string, latestVersion: string, isUpToDate: boolean) {
        this.mockVersions.set(`${owner}/${repo}`, { latestVersion, isUpToDate });
      }

      async getLatestVersion(owner: string, repo: string) {
        const key = `${owner}/${repo}`;
        const mock = this.mockVersions.get(key) || { latestVersion: 'v1.0.0', isUpToDate: false };
        return {
          latestVersion: mock.latestVersion,
          latestVersionType: 'tag' as const,
          cached: false
        };
      }

      compareVersions(current: string, latest: string) {
        const key = Object.keys(Object.fromEntries(this.mockVersions)).find(k => 
          this.mockVersions.get(k)?.latestVersion === latest
        );
        const mock = key ? this.mockVersions.get(key) : { isUpToDate: false };
        
        return {
          isUpToDate: mock?.isUpToDate || current === latest,
          currentVersion: current,
          latestVersion: latest,
          upgradeAvailable: !mock?.isUpToDate && current !== latest
        };
      }
    }

    /**
     * Mock TextDocument for testing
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

    it('should display success indicator when current version matches latest', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.tuple(fc.nat(10), fc.nat(20), fc.nat(50)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
          async (version) => {
            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@${version}`;

            const document = createMockDocument(yaml);
            
            const mockService = new MockVersionQueryService();
            // Set current version as latest (up-to-date)
            mockService.setMockVersion('actions', 'checkout', version, true);
            const provider = new ActionVersionCodeLensProvider(mockService as any, createMockConfigManager() as any);

            const codeLenses = await provider.provideCodeLenses(document);
            const resolved = await provider.resolveCodeLens(codeLenses[0]);

            const title = resolved.command?.title || '';

            // Should contain success indicator (✓)
            expect(title).toContain('✓');
            
            // Should indicate it's the latest version
            expect(title).toContain('latest');
            
            // Should NOT contain upgrade indicator (⬆)
            expect(title).not.toContain('⬆');
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should display upgrade indicator when newer version is available', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            current: fc.tuple(fc.nat(5), fc.nat(10), fc.nat(20)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
            latest: fc.tuple(fc.nat(10), fc.nat(10), fc.nat(20)).map(([major, minor, patch]) => `v${major + 1}.${minor}.${patch}`)
          }).filter(({ current, latest }) => current !== latest),
          async ({ current, latest }) => {
            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@${current}`;

            const document = createMockDocument(yaml);
            
            const mockService = new MockVersionQueryService();
            // Set different latest version (upgrade available)
            mockService.setMockVersion('actions', 'checkout', latest, false);
            const provider = new ActionVersionCodeLensProvider(mockService as any, createMockConfigManager() as any);

            const codeLenses = await provider.provideCodeLenses(document);
            const resolved = await provider.resolveCodeLens(codeLenses[0]);

            const title = resolved.command?.title || '';

            // Should contain upgrade indicator (⬆)
            expect(title).toContain('⬆');
            
            // Should show both current and latest versions
            expect(title).toContain(current);
            expect(title).toContain(latest);
            
            // Should NOT contain success indicator when upgrade is available
            expect(title).not.toContain('✓');
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should use different indicators for up-to-date vs upgrade-available states', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            upToDateVersion: fc.tuple(fc.nat(10), fc.nat(20), fc.nat(50)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
            outdatedVersion: fc.tuple(fc.nat(5), fc.nat(10), fc.nat(20)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
            latestVersion: fc.tuple(fc.nat(10), fc.nat(10), fc.nat(20)).map(([major, minor, patch]) => `v${major + 1}.${minor}.${patch}`)
          }).filter(({ outdatedVersion, latestVersion }) => outdatedVersion !== latestVersion),
          async ({ upToDateVersion, outdatedVersion, latestVersion }) => {
            // Create workflow with two actions: one up-to-date, one outdated
            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@${upToDateVersion}
      - uses: actions/setup-node@${outdatedVersion}`;

            const document = createMockDocument(yaml);
            
            const mockService = new MockVersionQueryService();
            mockService.setMockVersion('actions', 'checkout', upToDateVersion, true);
            mockService.setMockVersion('actions', 'setup-node', latestVersion, false);
            const provider = new ActionVersionCodeLensProvider(mockService as any, createMockConfigManager() as any);

            const codeLenses = await provider.provideCodeLenses(document);
            expect(codeLenses.length).toBe(2);

            const resolved = await Promise.all(codeLenses.map(cl => provider.resolveCodeLens(cl)));

            const upToDateTitle = resolved[0].command?.title || '';
            const outdatedTitle = resolved[1].command?.title || '';

            // Up-to-date should have success indicator
            expect(upToDateTitle).toContain('✓');
            expect(upToDateTitle).not.toContain('⬆');

            // Outdated should have upgrade indicator
            expect(outdatedTitle).toContain('⬆');
            expect(outdatedTitle).not.toContain('✓');
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should consistently show success indicator for all up-to-date actions', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.tuple(fc.nat(10), fc.nat(20), fc.nat(50)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
            { minLength: 2, maxLength: 5 }
          ),
          async (versions) => {
            // Create workflow with multiple up-to-date actions
            const steps = versions.map((version, index) => 
              `      - name: Step ${index + 1}
        uses: actions/action-${index}@${version}`
            ).join('\n');

            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
${steps}`;

            const document = createMockDocument(yaml);
            
            const mockService = new MockVersionQueryService();
            versions.forEach((version, index) => {
              mockService.setMockVersion('actions', `action-${index}`, version, true);
            });
            const provider = new ActionVersionCodeLensProvider(mockService as any, createMockConfigManager() as any);

            const codeLenses = await provider.provideCodeLenses(document);
            const resolved = await Promise.all(codeLenses.map(cl => provider.resolveCodeLens(cl)));

            // All should have success indicator
            resolved.forEach(cl => {
              const title = cl.command?.title || '';
              expect(title).toContain('✓');
              expect(title).not.toContain('⬆');
            });
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should consistently show upgrade indicator for all outdated actions', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(
            fc.record({
              current: fc.tuple(fc.nat(5), fc.nat(10), fc.nat(20)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
              latest: fc.tuple(fc.nat(10), fc.nat(10), fc.nat(20)).map(([major, minor, patch]) => `v${major + 1}.${minor}.${patch}`)
            }).filter(({ current, latest }) => current !== latest),
            { minLength: 2, maxLength: 5 }
          ),
          async (actions) => {
            // Create workflow with multiple outdated actions
            const steps = actions.map((action, index) => 
              `      - name: Step ${index + 1}
        uses: actions/action-${index}@${action.current}`
            ).join('\n');

            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
${steps}`;

            const document = createMockDocument(yaml);
            
            const mockService = new MockVersionQueryService();
            actions.forEach((action, index) => {
              mockService.setMockVersion('actions', `action-${index}`, action.latest, false);
            });
            const provider = new ActionVersionCodeLensProvider(mockService as any, createMockConfigManager() as any);

            const codeLenses = await provider.provideCodeLenses(document);
            const resolved = await Promise.all(codeLenses.map(cl => provider.resolveCodeLens(cl)));

            // All should have upgrade indicator
            resolved.forEach(cl => {
              const title = cl.command?.title || '';
              expect(title).toContain('⬆');
              expect(title).not.toContain('✓');
            });
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should make CodeLens clickable when upgrade is available', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.record({
            current: fc.tuple(fc.nat(5), fc.nat(10), fc.nat(20)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
            latest: fc.tuple(fc.nat(10), fc.nat(10), fc.nat(20)).map(([major, minor, patch]) => `v${major + 1}.${minor}.${patch}`)
          }).filter(({ current, latest }) => current !== latest),
          async ({ current, latest }) => {
            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@${current}`;

            const document = createMockDocument(yaml);
            
            const mockService = new MockVersionQueryService();
            mockService.setMockVersion('actions', 'checkout', latest, false);
            const provider = new ActionVersionCodeLensProvider(mockService as any, createMockConfigManager() as any);

            const codeLenses = await provider.provideCodeLenses(document);
            const resolved = await provider.resolveCodeLens(codeLenses[0]);

            // Should have a command (clickable)
            expect(resolved.command).toBeDefined();
            expect(resolved.command?.command).toBeDefined();
            expect(resolved.command?.command).toBe('githubActionsVersionLens.upgradeAction');
            
            // Command should have arguments (action reference and version info)
            expect(resolved.command?.arguments).toBeDefined();
            expect(resolved.command?.arguments?.length).toBeGreaterThan(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should provide command for up-to-date actions as well', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.tuple(fc.nat(10), fc.nat(20), fc.nat(50)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
          async (version) => {
            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@${version}`;

            const document = createMockDocument(yaml);
            
            const mockService = new MockVersionQueryService();
            mockService.setMockVersion('actions', 'checkout', version, true);
            const provider = new ActionVersionCodeLensProvider(mockService as any, createMockConfigManager() as any);

            const codeLenses = await provider.provideCodeLenses(document);
            const resolved = await provider.resolveCodeLens(codeLenses[0]);

            // Should still have a command even when up-to-date
            expect(resolved.command).toBeDefined();
            expect(resolved.command?.command).toBeDefined();
          }
        ),
        { numRuns: 100 }
      );
    });
  });

  describe('Property 15: Excluded Actions Filtering', () => {
    /**
     * **Validates: Requirements 7.3**
     * 
     * For any action reference that matches an entry in the exclusion configuration list,
     * version checking should be skipped for that action.
     */

    /**
     * Arbitrary generator for valid action references
     */
    const actionReferenceArbitrary = fc.record({
      owner: fc.stringMatching(/^[a-zA-Z0-9][a-zA-Z0-9-]{0,38}$/),
      repo: fc.stringMatching(/^[a-zA-Z0-9][a-zA-Z0-9_.-]{0,99}$/),
      version: fc.oneof(
        fc.tuple(fc.nat(10), fc.nat(20), fc.nat(50)).map(([major, minor, patch]) => `v${major}.${minor}.${patch}`),
        fc.stringMatching(/^[a-zA-Z0-9_.-]{1,50}$/),
        fc.hexaString({ minLength: 40, maxLength: 40 })
      )
    }).map(({ owner, repo, version }) => ({ owner, repo, version, fullRef: `${owner}/${repo}@${version}` }));

    /**
     * Mock TextDocument for testing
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

    it('should skip CodeLens creation for any action in the exclusion list', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(actionReferenceArbitrary, { minLength: 2, maxLength: 5 }),
          async (actions) => {
            // Pick some actions to exclude (at least one, but not all)
            const numToExclude = Math.max(1, Math.floor(actions.length / 2));
            const excludedActions = actions.slice(0, numToExclude).map(a => `${a.owner}/${a.repo}`);
            const expectedCount = actions.length - numToExclude;

            // Build workflow with all actions
            const steps = actions.map((action, index) =>
              `      - name: Step ${index + 1}
        uses: ${action.fullRef}`
            ).join('\n');

            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
${steps}`;

            const document = createMockDocument(yaml);

            // Create mock config manager with exclusion list
            const mockConfigManager = {
              getExcludedActions: jest.fn().mockReturnValue(excludedActions),
              isEnabled: jest.fn().mockReturnValue(true),
              shouldShowCodeLens: jest.fn().mockReturnValue(true),
              getCacheDuration: jest.fn().mockReturnValue(3600),
              isDebugMode: jest.fn().mockReturnValue(false),
              onConfigurationChange: jest.fn()
            };

            const provider = new ActionVersionCodeLensProvider(undefined, mockConfigManager as any);

            // Provide CodeLenses
            const codeLenses = await provider.provideCodeLenses(document);

            // Should only create CodeLens for non-excluded actions
            expect(codeLenses.length).toBe(expectedCount);

            // Verify excluded actions are not in the results
            const codeLensRefs = codeLenses.map(cl => {
              const acl = cl as ActionCodeLens;
              return `${acl.actionReference.owner}/${acl.actionReference.repo}`;
            });

            excludedActions.forEach(excluded => {
              expect(codeLensRefs).not.toContain(excluded);
            });
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should create CodeLens for all actions when exclusion list is empty', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(actionReferenceArbitrary, { minLength: 1, maxLength: 5 }),
          async (actions) => {
            const steps = actions.map((action, index) =>
              `      - name: Step ${index + 1}
        uses: ${action.fullRef}`
            ).join('\n');

            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
${steps}`;

            const document = createMockDocument(yaml);

            // Create mock config manager with empty exclusion list
            const mockConfigManager = {
              getExcludedActions: jest.fn().mockReturnValue([]),
              isEnabled: jest.fn().mockReturnValue(true),
              shouldShowCodeLens: jest.fn().mockReturnValue(true),
              getCacheDuration: jest.fn().mockReturnValue(3600),
              isDebugMode: jest.fn().mockReturnValue(false),
              onConfigurationChange: jest.fn()
            };

            const provider = new ActionVersionCodeLensProvider(undefined, mockConfigManager as any);

            const codeLenses = await provider.provideCodeLenses(document);

            // Should create CodeLens for all actions
            expect(codeLenses.length).toBe(actions.length);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should create no CodeLens when all actions are excluded', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(actionReferenceArbitrary, { minLength: 1, maxLength: 5 }),
          async (actions) => {
            // Exclude all actions
            const excludedActions = actions.map(a => `${a.owner}/${a.repo}`);

            const steps = actions.map((action, index) =>
              `      - name: Step ${index + 1}
        uses: ${action.fullRef}`
            ).join('\n');

            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
${steps}`;

            const document = createMockDocument(yaml);

            const mockConfigManager = {
              getExcludedActions: jest.fn().mockReturnValue(excludedActions),
              isEnabled: jest.fn().mockReturnValue(true),
              shouldShowCodeLens: jest.fn().mockReturnValue(true),
              getCacheDuration: jest.fn().mockReturnValue(3600),
              isDebugMode: jest.fn().mockReturnValue(false),
              onConfigurationChange: jest.fn()
            };

            const provider = new ActionVersionCodeLensProvider(undefined, mockConfigManager as any);

            const codeLenses = await provider.provideCodeLenses(document);

            // Should create no CodeLens
            expect(codeLenses.length).toBe(0);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should match exclusions by owner/repo format exactly', async () => {
      await fc.assert(
        fc.asyncProperty(
          actionReferenceArbitrary,
          async (action) => {
            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: ${action.fullRef}`;

            const document = createMockDocument(yaml);

            // Test with exact match
            const exactMatch = `${action.owner}/${action.repo}`;
            const mockConfigManager1 = {
              getExcludedActions: jest.fn().mockReturnValue([exactMatch]),
              isEnabled: jest.fn().mockReturnValue(true),
              shouldShowCodeLens: jest.fn().mockReturnValue(true),
              getCacheDuration: jest.fn().mockReturnValue(3600),
              isDebugMode: jest.fn().mockReturnValue(false),
              onConfigurationChange: jest.fn()
            };

            const provider1 = new ActionVersionCodeLensProvider(undefined, mockConfigManager1 as any);
            const codeLenses1 = await provider1.provideCodeLenses(document);

            // Should be excluded
            expect(codeLenses1.length).toBe(0);

            // Test with non-matching exclusion
            const nonMatch = `different-owner/different-repo`;
            const mockConfigManager2 = {
              getExcludedActions: jest.fn().mockReturnValue([nonMatch]),
              isEnabled: jest.fn().mockReturnValue(true),
              shouldShowCodeLens: jest.fn().mockReturnValue(true),
              getCacheDuration: jest.fn().mockReturnValue(3600),
              isDebugMode: jest.fn().mockReturnValue(false),
              onConfigurationChange: jest.fn()
            };

            const provider2 = new ActionVersionCodeLensProvider(undefined, mockConfigManager2 as any);
            const codeLenses2 = await provider2.provideCodeLenses(document);

            // Should not be excluded
            expect(codeLenses2.length).toBe(1);
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should handle exclusion list with multiple entries correctly', async () => {
      await fc.assert(
        fc.asyncProperty(
          fc.array(actionReferenceArbitrary, { minLength: 3, maxLength: 10 }).map(actions => {
            // Ensure unique owner/repo combinations
            const uniqueActions = actions.map((action, index) => ({
              ...action,
              repo: `${action.repo}-${index}`,
              fullRef: `${action.owner}/${action.repo}-${index}@${action.version}`
            }));
            return uniqueActions;
          }),
          async (actions) => {
            // Exclude every other action
            const excludedActions = actions.filter((_, index) => index % 2 === 0).map(a => `${a.owner}/${a.repo}`);
            const expectedCount = actions.length - excludedActions.length;

            const steps = actions.map((action, index) =>
              `      - name: Step ${index + 1}
        uses: ${action.fullRef}`
            ).join('\n');

            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
${steps}`;

            const document = createMockDocument(yaml);

            const mockConfigManager = {
              getExcludedActions: jest.fn().mockReturnValue(excludedActions),
              isEnabled: jest.fn().mockReturnValue(true),
              shouldShowCodeLens: jest.fn().mockReturnValue(true),
              getCacheDuration: jest.fn().mockReturnValue(3600),
              isDebugMode: jest.fn().mockReturnValue(false),
              onConfigurationChange: jest.fn()
            };

            const provider = new ActionVersionCodeLensProvider(undefined, mockConfigManager as any);

            const codeLenses = await provider.provideCodeLenses(document);

            // Should create CodeLens only for non-excluded actions
            expect(codeLenses.length).toBe(expectedCount);

            // Verify the correct actions are included
            const codeLensRefs = codeLenses.map(cl => {
              const acl = cl as ActionCodeLens;
              return `${acl.actionReference.owner}/${acl.actionReference.repo}`;
            });

            // Non-excluded actions should be present
            actions.filter((_, index) => index % 2 !== 0).forEach(action => {
              expect(codeLensRefs).toContain(`${action.owner}/${action.repo}`);
            });

            // Excluded actions should not be present
            excludedActions.forEach(excluded => {
              expect(codeLensRefs).not.toContain(excluded);
            });
          }
        ),
        { numRuns: 100 }
      );
    });

    it('should call getExcludedActions from config manager', async () => {
      await fc.assert(
        fc.asyncProperty(
          actionReferenceArbitrary,
          async (action) => {
            const yaml = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: ${action.fullRef}`;

            const document = createMockDocument(yaml);

            const mockConfigManager = {
              getExcludedActions: jest.fn().mockReturnValue([]),
              isEnabled: jest.fn().mockReturnValue(true),
              shouldShowCodeLens: jest.fn().mockReturnValue(true),
              getCacheDuration: jest.fn().mockReturnValue(3600),
              isDebugMode: jest.fn().mockReturnValue(false),
              onConfigurationChange: jest.fn()
            };

            const provider = new ActionVersionCodeLensProvider(undefined, mockConfigManager as any);

            await provider.provideCodeLenses(document);

            // Should have called getExcludedActions
            expect(mockConfigManager.getExcludedActions).toHaveBeenCalled();
          }
        ),
        { numRuns: 100 }
      );
    });
  });
});
