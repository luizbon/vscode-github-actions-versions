/**
 * Logger
 * Provides logging functionality for the extension
 * 
 * Implementation: Task 16
 */

import * as vscode from 'vscode';
import { ConfigurationManager } from '../config';

export class Logger {
  private outputChannel: vscode.OutputChannel;
  private configManager: ConfigurationManager;

  constructor(configManager: ConfigurationManager) {
    this.outputChannel = vscode.window.createOutputChannel('GitHub Actions Version Lens');
    this.configManager = configManager;
  }

  /**
   * Log an info message
   * @param message - Message to log
   * @param data - Optional data to log
   */
  info(message: string, data?: any): void {
    const timestamp = new Date().toISOString();
    const logMessage = data 
      ? `[${timestamp}] INFO: ${message} ${JSON.stringify(data)}`
      : `[${timestamp}] INFO: ${message}`;
    
    this.outputChannel.appendLine(logMessage);
  }

  /**
   * Log a warning message
   * @param message - Message to log
   * @param data - Optional data to log
   */
  warning(message: string, data?: any): void {
    const timestamp = new Date().toISOString();
    const logMessage = data 
      ? `[${timestamp}] WARNING: ${message} ${JSON.stringify(data)}`
      : `[${timestamp}] WARNING: ${message}`;
    
    this.outputChannel.appendLine(logMessage);
  }

  /**
   * Log an error message
   * @param message - Message to log
   * @param error - Optional error object
   */
  error(message: string, error?: any): void {
    const timestamp = new Date().toISOString();
    const errorMessage = error instanceof Error ? error.message : String(error);
    const logMessage = error 
      ? `[${timestamp}] ERROR: ${message} - ${errorMessage}`
      : `[${timestamp}] ERROR: ${message}`;
    
    this.outputChannel.appendLine(logMessage);
    
    if (error instanceof Error && error.stack) {
      this.outputChannel.appendLine(error.stack);
    }
  }

  /**
   * Log a debug message (only if debug mode is enabled)
   * @param message - Message to log
   * @param data - Optional data to log
   */
  debug(message: string, data?: any): void {
    if (!this.configManager.isDebugMode()) {
      return;
    }

    const timestamp = new Date().toISOString();
    const logMessage = data 
      ? `[${timestamp}] DEBUG: ${message} ${JSON.stringify(data)}`
      : `[${timestamp}] DEBUG: ${message}`;
    
    this.outputChannel.appendLine(logMessage);
  }

  /**
   * Show the output channel
   */
  show(): void {
    this.outputChannel.show();
  }

  /**
   * Dispose of the output channel
   */
  dispose(): void {
    this.outputChannel.dispose();
  }
}
