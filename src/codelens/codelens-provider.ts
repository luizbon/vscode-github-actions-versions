/**
 * CodeLens Provider
 * Renders inline version information for GitHub Actions
 * 
 * Implementation: Task 11
 */

import * as vscode from 'vscode';
import { ActionReference, VersionInfo } from '../types';
import { YAMLParser } from '../parser/yaml-parser';
import { VersionQueryService } from '../version/version-query-service';
import { ConfigurationManager } from '../config/configuration-manager';

export class ActionVersionCodeLensProvider implements vscode.CodeLensProvider {
  private parser: YAMLParser;
  private versionQueryService: VersionQueryService;
  private configManager: ConfigurationManager;

  constructor(versionQueryService?: VersionQueryService, configManager?: ConfigurationManager) {
    this.parser = new YAMLParser();
    this.versionQueryService = versionQueryService || new VersionQueryService();
    this.configManager = configManager || new ConfigurationManager();
  }

  /**
   * Provide CodeLens for a document
   * @param document - Text document
   * @returns Array of CodeLens objects
   */
  async provideCodeLenses(document: vscode.TextDocument): Promise<vscode.CodeLens[]> {
    console.log('=== provideCodeLenses CALLED ===');
    console.log('Document URI:', document.uri.toString());
    console.log('Document language:', document.languageId);
    console.log('Document line count:', document.lineCount);
    
    const codeLenses: vscode.CodeLens[] = [];
    
    // Get document content
    const content = document.getText();
    console.log('Document content length:', content.length);
    console.log('First 200 chars:', content.substring(0, 200));
    
    // Parse the YAML content
    const parseResult = this.parser.parse(content);
    console.log('Parse result success:', parseResult.success);
    console.log('Parse result has data:', !!parseResult.data);
    
    // If parsing failed, return empty array
    if (!parseResult.success || !parseResult.data) {
      console.log('Parse failed or no data, returning empty array');
      if (!parseResult.success) {
        console.log('Parse error:', parseResult.error);
      }
      return codeLenses;
    }
    
    // Extract action references
    const actionReferences = this.parser.extractActionReferences(parseResult.data, content);
    console.log('Action references found:', actionReferences.length);
    console.log('Action references:', JSON.stringify(actionReferences, null, 2));
    
    // Get excluded actions from configuration
    const excludedActions = this.configManager.getExcludedActions();
    console.log('Excluded actions:', excludedActions);
    
    // Create a CodeLens for each action reference (excluding filtered ones)
    for (const actionRef of actionReferences) {
      // Check if this action is excluded
      const actionIdentifier = `${actionRef.owner}/${actionRef.repo}`;
      if (excludedActions.includes(actionIdentifier)) {
        // Skip excluded actions
        console.log('Skipping excluded action:', actionIdentifier);
        continue;
      }
      
      // Create a range at the line above the action reference
      // CodeLens should appear above the "uses:" line
      const range = new vscode.Range(
        new vscode.Position(actionRef.line, 0),
        new vscode.Position(actionRef.line, 0)
      );
      
      console.log(`Creating CodeLens for ${actionIdentifier} at line ${actionRef.line}`);
      
      // Create ActionCodeLens with action reference information
      const codeLens: ActionCodeLens = {
        range,
        actionReference: actionRef,
        isResolved: false
      };
      
      codeLenses.push(codeLens);
    }
    
    console.log('Total CodeLens objects created:', codeLenses.length);
    console.log('=== provideCodeLenses COMPLETE ===');
    
    return codeLenses;
  }

  /**
   * Resolve a CodeLens with version information
   * @param codeLens - CodeLens to resolve
   * @returns Resolved CodeLens with command
   */
  async resolveCodeLens(codeLens: vscode.CodeLens): Promise<vscode.CodeLens> {
    console.log('=== resolveCodeLens CALLED ===');
    const actionCodeLens = codeLens as ActionCodeLens;
    console.log('Action reference:', actionCodeLens.actionReference);
    
    // If already resolved, return as-is
    if (actionCodeLens.isResolved) {
      console.log('Already resolved, returning as-is');
      return codeLens;
    }
    
    try {
      // Query version service for latest version
      const versionInfo = await this.versionQueryService.getLatestVersion(
        actionCodeLens.actionReference.owner,
        actionCodeLens.actionReference.repo
      );
      
      // Store version info in the CodeLens
      actionCodeLens.versionInfo = versionInfo;
      
      // Compare current version with latest version
      const comparison = this.versionQueryService.compareVersions(
        actionCodeLens.actionReference.version,
        versionInfo.latestVersion
      );
      
      // Format the CodeLens text based on version status
      let title: string;
      if (comparison.isUpToDate) {
        // Show success indicator when versions match
        title = `✓ ${comparison.currentVersion} (latest)`;
      } else if (comparison.upgradeAvailable) {
        // Show upgrade indicator when newer version available
        title = `⬆ ${comparison.currentVersion} → ${comparison.latestVersion}`;
      } else {
        // Fallback for other cases (e.g., branch/sha references)
        title = `${comparison.currentVersion} (latest: ${comparison.latestVersion})`;
      }
      
      // Create command for the CodeLens
      actionCodeLens.command = {
        title,
        command: 'githubActionsVersionLens.upgradeAction',
        arguments: [actionCodeLens.actionReference, versionInfo]
      };
      
      // Mark as resolved
      actionCodeLens.isResolved = true;
      
      return actionCodeLens;
    } catch (error) {
      // On error, display a simple message without throwing
      actionCodeLens.command = {
        title: `${actionCodeLens.actionReference.version} (version check failed)`,
        command: ''
      };
      actionCodeLens.isResolved = true;
      return actionCodeLens;
    }
  }
}

/**
 * Extended CodeLens with action reference information
 */
export interface ActionCodeLens extends vscode.CodeLens {
  actionReference: ActionReference;
  versionInfo?: VersionInfo;
  isResolved: boolean;
}
