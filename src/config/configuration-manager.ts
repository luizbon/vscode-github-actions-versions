import * as vscode from 'vscode';

/**
 * Configuration Manager
 * Manages user settings and preferences
 * 
 * Implementation: Task 10
 */
export class ConfigurationManager {
  private static readonly CONFIG_SECTION = 'githubActionsVersionLens';
  private static readonly DEFAULT_CACHE_DURATION = 3600; // 1 hour in seconds

  /**
   * Check if extension is enabled
   * @returns True if enabled
   */
  isEnabled(): boolean {
    const config = vscode.workspace.getConfiguration(ConfigurationManager.CONFIG_SECTION);
    return config.get<boolean>('enabled', true);
  }

  /**
   * Get cache duration in seconds
   * @returns Cache duration (default: 3600 seconds = 1 hour)
   */
  getCacheDuration(): number {
    const config = vscode.workspace.getConfiguration(ConfigurationManager.CONFIG_SECTION);
    return config.get<number>('cacheDuration', ConfigurationManager.DEFAULT_CACHE_DURATION);
  }

  /**
   * Get list of excluded actions
   * @returns Array of action identifiers (owner/repo)
   */
  getExcludedActions(): string[] {
    const config = vscode.workspace.getConfiguration(ConfigurationManager.CONFIG_SECTION);
    return config.get<string[]>('excludedActions', []);
  }

  /**
   * Check if CodeLens should be shown
   * @returns True if CodeLens should be displayed
   */
  shouldShowCodeLens(): boolean {
    const config = vscode.workspace.getConfiguration(ConfigurationManager.CONFIG_SECTION);
    return config.get<boolean>('showCodeLens', true);
  }

  /**
   * Check if debug mode is enabled
   * @returns True if debug mode is on
   */
  isDebugMode(): boolean {
    const config = vscode.workspace.getConfiguration(ConfigurationManager.CONFIG_SECTION);
    return config.get<boolean>('debugMode', false);
  }

  /**
   * Register callback for configuration changes
   * @param callback - Function to call when configuration changes
   * @returns Disposable to unregister the callback
   */
  onConfigurationChange(callback: () => void): vscode.Disposable {
    return vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration(ConfigurationManager.CONFIG_SECTION)) {
        callback();
      }
    });
  }
}
