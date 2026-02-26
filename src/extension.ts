/**
 * GitHub Actions Version Lens Extension
 * Entry point for VS Code extension
 */

import * as vscode from 'vscode';
import { YAMLParser } from './parser';
import { CacheManager } from './cache';
import { RateLimiter } from './rate-limiter';
import { GitHubMarketplaceClient } from './github';
import { VersionQueryService } from './version';
import { ConfigurationManager } from './config';
import { ActionVersionCodeLensProvider } from './codelens';
import { DocumentManager } from './document';
import { UpgradeCommands } from './commands';
import { Logger } from './logging';

// Global services
let documentManager: DocumentManager;
let versionService: VersionQueryService;
let configManager: ConfigurationManager;
let upgradeCommands: UpgradeCommands;
let codeLensProvider: ActionVersionCodeLensProvider;
let logger: Logger;

/**
 * Called when the extension is activated
 */
export function activate(context: vscode.ExtensionContext): void {
  try {
    console.log('GitHub Actions Version Lens: Starting activation...');
    
    // Initialize configuration and logger
    configManager = new ConfigurationManager();
    logger = new Logger(configManager);
    
    logger.info('Activating GitHub Actions Version Lens extension');
    console.log('GitHub Actions Version Lens: Logger initialized');

    // Initialize services
    const parser = new YAMLParser();
    const cacheManager = new CacheManager();
    const rateLimiter = new RateLimiter();
    const marketplaceClient = new GitHubMarketplaceClient();
    
    console.log('GitHub Actions Version Lens: Core services initialized');
    
    versionService = new VersionQueryService(cacheManager, rateLimiter, marketplaceClient);
    upgradeCommands = new UpgradeCommands(parser);
    
    console.log('GitHub Actions Version Lens: Version service and commands initialized');
    
    // Initialize CodeLens provider
    codeLensProvider = new ActionVersionCodeLensProvider(
      versionService,
      configManager
    );

    console.log('GitHub Actions Version Lens: CodeLens provider initialized');

    // Initialize document manager
    documentManager = new DocumentManager(parser, versionService, configManager);
    documentManager.setCodeLensProvider(codeLensProvider);

    console.log('GitHub Actions Version Lens: Document manager initialized');

  // Register CodeLens provider for YAML files in .github/workflows/
  // Register for both 'file' and 'git' schemes separately
  // Support both 'yaml' and 'github-actions-workflow' language IDs
  const codeLensDisposableFile = vscode.languages.registerCodeLensProvider(
    { 
      language: 'yaml', 
      scheme: 'file',
      pattern: '**/.github/workflows/*.{yml,yaml}' 
    },
    codeLensProvider
  );
  context.subscriptions.push(codeLensDisposableFile);

  const codeLensDisposableGit = vscode.languages.registerCodeLensProvider(
    { 
      language: 'yaml', 
      scheme: 'git',
      pattern: '**/.github/workflows/*.{yml,yaml}' 
    },
    codeLensProvider
  );
  context.subscriptions.push(codeLensDisposableGit);

  // Also register for 'github-actions-workflow' language ID (used by GitHub Actions extension)
  const codeLensDisposableGHAFile = vscode.languages.registerCodeLensProvider(
    { 
      language: 'github-actions-workflow', 
      scheme: 'file',
      pattern: '**/.github/workflows/*.{yml,yaml}' 
    },
    codeLensProvider
  );
  context.subscriptions.push(codeLensDisposableGHAFile);

  const codeLensDisposableGHAGit = vscode.languages.registerCodeLensProvider(
    { 
      language: 'github-actions-workflow', 
      scheme: 'git',
      pattern: '**/.github/workflows/*.{yml,yaml}' 
    },
    codeLensProvider
  );
  context.subscriptions.push(codeLensDisposableGHAGit);

  console.log('GitHub Actions Version Lens: CodeLens provider registered for yaml and github-actions-workflow languages');

  // Register document event listeners
  const openDisposable = vscode.workspace.onDidOpenTextDocument((document) => {
    documentManager.onDocumentOpen(document);
  });
  context.subscriptions.push(openDisposable);

  const changeDisposable = vscode.workspace.onDidChangeTextDocument((event) => {
    documentManager.onDocumentChange(event);
  });
  context.subscriptions.push(changeDisposable);

  const closeDisposable = vscode.workspace.onDidCloseTextDocument((document) => {
    documentManager.cancelPendingUpdates(document);
  });
  context.subscriptions.push(closeDisposable);

  // Register commands
  const upgradeActionCommand = vscode.commands.registerCommand(
    'githubActionsVersionLens.upgradeAction',
    async (actionRef, newVersion) => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showErrorMessage('No active editor');
        return;
      }

      // Check if format change confirmation is needed
      const confirmed = await upgradeCommands.confirmVersionFormatChange(actionRef, newVersion);
      if (!confirmed) {
        return;
      }

      await upgradeCommands.upgradeAction(editor.document, actionRef, newVersion);
    }
  );
  context.subscriptions.push(upgradeActionCommand);

  const upgradeAllActionsCommand = vscode.commands.registerCommand(
    'githubActionsVersionLens.upgradeAllActions',
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showErrorMessage('No active editor');
        return;
      }

      if (!documentManager.isWorkflowFile(editor.document)) {
        vscode.window.showErrorMessage('Current file is not a GitHub workflow file');
        return;
      }

      // Parse document and find all upgradeable actions
      const content = editor.document.getText();
      const parseResult = parser.parse(content);

      if (!parseResult.success) {
        vscode.window.showErrorMessage('Failed to parse workflow file');
        return;
      }

      const actionReferences = parser.extractActionReferences(parseResult.data || {});
      const upgrades = new Map();

      // Check each action for available upgrades
      for (const actionRef of actionReferences) {
        try {
          const versionInfo = await versionService.getLatestVersion(actionRef.owner, actionRef.repo);
          const comparison = versionService.compareVersions(actionRef.version, versionInfo.latestVersion);

          if (comparison.upgradeAvailable) {
            upgrades.set(actionRef, versionInfo.latestVersion);
          }
        } catch (error) {
          console.error(`Failed to check version for ${actionRef.owner}/${actionRef.repo}:`, error);
        }
      }

      if (upgrades.size === 0) {
        vscode.window.showInformationMessage('All actions are up to date');
        return;
      }

      await upgradeCommands.upgradeAllActions(editor.document, upgrades);
    }
  );
  context.subscriptions.push(upgradeAllActionsCommand);

  const refreshVersionsCommand = vscode.commands.registerCommand(
    'githubActionsVersionLens.refreshVersions',
    async () => {
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showErrorMessage('No active editor');
        return;
      }

      if (!documentManager.isWorkflowFile(editor.document)) {
        vscode.window.showErrorMessage('Current file is not a GitHub workflow file');
        return;
      }

      await documentManager.refreshDocument(editor.document);
      vscode.window.showInformationMessage('Version information refreshed');
    }
  );
  context.subscriptions.push(refreshVersionsCommand);

  const clearCacheCommand = vscode.commands.registerCommand(
    'githubActionsVersionLens.clearCache',
    () => {
      cacheManager.clear();
      vscode.window.showInformationMessage('Version cache cleared');
    }
  );
  context.subscriptions.push(clearCacheCommand);

  const testCodeLensCommand = vscode.commands.registerCommand(
    'githubActionsVersionLens.testCodeLens',
    async () => {
      console.log('=== TEST CODELENS COMMAND TRIGGERED ===');
      const editor = vscode.window.activeTextEditor;
      if (!editor) {
        vscode.window.showErrorMessage('No active editor');
        return;
      }

      console.log('Active editor document:', editor.document.uri.toString());
      console.log('Document language:', editor.document.languageId);
      console.log('Is workflow file:', documentManager.isWorkflowFile(editor.document));

      // Manually call provideCodeLenses
      console.log('Manually calling provideCodeLenses...');
      const codeLenses = await codeLensProvider.provideCodeLenses(editor.document);
      console.log('CodeLenses returned:', codeLenses.length);
      
      vscode.window.showInformationMessage(`Found ${codeLenses.length} CodeLens items`);
    }
  );
  context.subscriptions.push(testCodeLensCommand);

  // Process already open documents
  console.log('GitHub Actions Version Lens: Processing already open documents...');
  console.log('GitHub Actions Version Lens: Total open documents:', vscode.workspace.textDocuments.length);
  vscode.workspace.textDocuments.forEach((document) => {
    console.log('GitHub Actions Version Lens: Processing document:', document.uri.toString());
    console.log('GitHub Actions Version Lens: Document language:', document.languageId);
    console.log('GitHub Actions Version Lens: Document path:', document.uri.fsPath);
    documentManager.onDocumentOpen(document);
  });

  logger.info('GitHub Actions Version Lens extension activated successfully');
  console.log('GitHub Actions Version Lens: Extension fully activated!');
  } catch (error) {
    console.error('GitHub Actions Version Lens: Activation failed!', error);
    throw error;
  }
}

/**
 * Called when the extension is deactivated
 */
export function deactivate(): void {
  console.log('GitHub Actions Version Lens extension is now deactivated');
  
  if (logger) {
    logger.info('Deactivating GitHub Actions Version Lens extension');
  }
  
  // Clean up resources
  if (documentManager) {
    documentManager.dispose();
  }
  
  if (logger) {
    logger.dispose();
  }
}
