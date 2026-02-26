/**
 * Document Manager
 * Monitors document changes and coordinates updates
 * 
 * Implementation: Task 12
 */

import * as vscode from 'vscode';
import { YAMLParser } from '../parser';
import { VersionQueryService } from '../version';
import { ConfigurationManager } from '../config';

export class DocumentManager {
  private debounceTimers: Map<string, NodeJS.Timeout> = new Map();
  private readonly debounceDelay = 300; // 300ms debounce
  private parser: YAMLParser;
  private versionService: VersionQueryService;
  private configManager: ConfigurationManager;
  private codeLensProvider?: vscode.CodeLensProvider;

  constructor(
    parser: YAMLParser,
    versionService: VersionQueryService,
    configManager: ConfigurationManager
  ) {
    this.parser = parser;
    this.versionService = versionService;
    this.configManager = configManager;
  }

  /**
   * Set the CodeLens provider for triggering updates
   * @param provider - CodeLens provider
   */
  setCodeLensProvider(provider: vscode.CodeLensProvider): void {
    this.codeLensProvider = provider;
  }

  /**
   * Handle document open event
   * @param document - Opened document
   */
  async onDocumentOpen(document: vscode.TextDocument): Promise<void> {
    console.log('=== DocumentManager.onDocumentOpen CALLED ===');
    console.log('Document URI:', document.uri.toString());
    console.log('Document path:', document.uri.fsPath);
    
    const isWorkflow = this.isWorkflowFile(document);
    console.log('Is workflow file:', isWorkflow);
    
    if (!isWorkflow) {
      console.log('Not a workflow file, skipping');
      return;
    }

    const enabled = this.configManager.isEnabled();
    console.log('Extension enabled:', enabled);
    
    if (!enabled) {
      console.log('Extension disabled, skipping');
      return;
    }

    console.log('Calling refreshDocument...');
    await this.refreshDocument(document);
    console.log('=== DocumentManager.onDocumentOpen COMPLETE ===');
  }

  /**
   * Handle document change event
   * @param event - Document change event
   */
  async onDocumentChange(event: vscode.TextDocumentChangeEvent): Promise<void> {
    const document = event.document;
    
    if (!this.isWorkflowFile(document)) {
      return;
    }

    if (!this.configManager.isEnabled()) {
      return;
    }

    // Debounce document changes
    const uri = document.uri.toString();
    
    // Clear existing timer
    const existingTimer = this.debounceTimers.get(uri);
    if (existingTimer) {
      clearTimeout(existingTimer);
    }

    // Set new timer
    const timer = setTimeout(async () => {
      this.debounceTimers.delete(uri);
      await this.refreshDocument(document);
    }, this.debounceDelay);

    this.debounceTimers.set(uri, timer);
  }

  /**
   * Check if a document is a workflow file
   * @param document - Document to check
   * @returns True if document is a workflow file
   */
  isWorkflowFile(document: vscode.TextDocument): boolean {
    const path = document.uri.fsPath;
    
    // Check if path matches .github/workflows/*.yml or .github/workflows/*.yaml
    // Also handle edge cases like .yml.git or .yaml.git
    const workflowPattern = /\.github[\/\\]workflows[\/\\].*\.(yml|yaml)(\.|$)/i;
    const isMatch = workflowPattern.test(path);
    
    // Also check if the document language is yaml and path contains .github/workflows
    const isYamlInWorkflows = document.languageId === 'yaml' && 
                              path.includes('.github') && 
                              path.includes('workflows');
    
    return isMatch || isYamlInWorkflows;
  }

  /**
   * Refresh version information for a document
   * @param document - Document to refresh
   */
  async refreshDocument(document: vscode.TextDocument): Promise<void> {
    console.log('=== DocumentManager.refreshDocument CALLED ===');
    console.log('Document URI:', document.uri.toString());
    
    const startTime = Date.now();
    
    try {
      // Parse the document
      const content = document.getText();
      console.log('Document content length:', content.length);
      
      const parseResult = this.parser.parse(content);
      console.log('Parse result success:', parseResult.success);

      if (!parseResult.success) {
        // Log parse error but don't throw
        console.error('Failed to parse workflow file:', parseResult.error);
        return;
      }

      // Extract action references
      const actionReferences = this.parser.extractActionReferences(parseResult.data || {});
      console.log('Action references found:', actionReferences.length);

      // Filter excluded actions
      const excludedActions = this.configManager.getExcludedActions();
      const filteredReferences = actionReferences.filter(ref => {
        const fullName = `${ref.owner}/${ref.repo}`;
        return !excludedActions.includes(fullName);
      });
      console.log('Filtered references:', filteredReferences.length);

      // Query version information for each action (in parallel)
      const versionPromises = filteredReferences.map(async (ref) => {
        try {
          console.log(`Querying version for ${ref.owner}/${ref.repo}...`);
          await this.versionService.getLatestVersion(ref.owner, ref.repo);
        } catch (error) {
          // Log error but continue with other actions
          console.error(`Failed to get version for ${ref.owner}/${ref.repo}:`, error);
        }
      });

      await Promise.all(versionPromises);
      console.log('All version queries complete');

      // Trigger CodeLens refresh
      if (this.codeLensProvider) {
        console.log('Triggering CodeLens refresh...');
        // VS Code will automatically call provideCodeLenses when we fire the change event
        vscode.commands.executeCommand('vscode.executeCodeLensProvider', document.uri);
      } else {
        console.log('No CodeLens provider set!');
      }

      // Performance check: should complete within 100ms for files under 1000 lines
      const elapsed = Date.now() - startTime;
      const lineCount = document.lineCount;
      console.log(`Document refresh took ${elapsed}ms for ${lineCount} lines`);
      
      if (lineCount < 1000 && elapsed > 100) {
        console.warn(`Document refresh took ${elapsed}ms for ${lineCount} lines (expected <100ms)`);
      }
      
      console.log('=== DocumentManager.refreshDocument COMPLETE ===');
    } catch (error) {
      console.error('Error refreshing document:', error);
    }
  }

  /**
   * Cancel pending updates for a document
   * @param document - Document to cancel updates for
   */
  cancelPendingUpdates(document: vscode.TextDocument): void {
    const uri = document.uri.toString();
    const timer = this.debounceTimers.get(uri);
    if (timer) {
      clearTimeout(timer);
      this.debounceTimers.delete(uri);
    }
  }

  /**
   * Dispose of resources
   */
  dispose(): void {
    // Clear all pending timers
    for (const timer of this.debounceTimers.values()) {
      clearTimeout(timer);
    }
    this.debounceTimers.clear();
  }
}
