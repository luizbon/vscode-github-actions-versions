/**
 * Upgrade Commands
 * Handles action upgrade functionality
 * 
 * Implementation: Task 13
 */

import * as vscode from 'vscode';
import { ActionReference } from '../types';
import { YAMLParser } from '../parser';

export class UpgradeCommands {
  constructor(_parser: YAMLParser) {
    // Parser may be used in future enhancements
  }

  /**
   * Upgrade a single action to a new version
   * @param document - Document containing the action
   * @param actionRef - Action reference to upgrade
   * @param newVersion - New version to upgrade to
   */
  async upgradeAction(
    document: vscode.TextDocument,
    actionRef: ActionReference,
    newVersion: string
  ): Promise<boolean> {
    try {
      // Get the line containing the action reference
      const line = document.lineAt(actionRef.line);
      const lineText = line.text;

      // Find the version part in the line
      const versionPattern = /@([^\s]+)/;
      const match = lineText.match(versionPattern);

      if (!match) {
        vscode.window.showErrorMessage(`Could not find version in action reference: ${actionRef.fullReference}`);
        return false;
      }

      // Create the new reference
      const newReference = `${actionRef.owner}/${actionRef.repo}@${newVersion}`;

      // Create text edit
      const startPos = new vscode.Position(actionRef.line, actionRef.startColumn);
      const endPos = new vscode.Position(actionRef.line, actionRef.endColumn);
      const range = new vscode.Range(startPos, endPos);

      const edit = new vscode.WorkspaceEdit();
      edit.replace(document.uri, range, newReference);

      // Apply the edit
      const success = await vscode.workspace.applyEdit(edit);

      if (success) {
        vscode.window.showInformationMessage(`Upgraded ${actionRef.owner}/${actionRef.repo} from ${actionRef.version} to ${newVersion}`);
      } else {
        vscode.window.showErrorMessage(`Failed to upgrade ${actionRef.owner}/${actionRef.repo}`);
      }

      return success;
    } catch (error) {
      vscode.window.showErrorMessage(`Error upgrading action: ${error}`);
      return false;
    }
  }

  /**
   * Upgrade all actions in a document that have newer versions available
   * @param document - Document to upgrade actions in
   * @param upgrades - Map of action references to new versions
   */
  async upgradeAllActions(
    document: vscode.TextDocument,
    upgrades: Map<ActionReference, string>
  ): Promise<number> {
    if (upgrades.size === 0) {
      vscode.window.showInformationMessage('No actions to upgrade');
      return 0;
    }

    try {
      const edit = new vscode.WorkspaceEdit();
      let upgradeCount = 0;

      // Create all edits
      for (const [actionRef, newVersion] of upgrades.entries()) {
        const newReference = `${actionRef.owner}/${actionRef.repo}@${newVersion}`;
        const startPos = new vscode.Position(actionRef.line, actionRef.startColumn);
        const endPos = new vscode.Position(actionRef.line, actionRef.endColumn);
        const range = new vscode.Range(startPos, endPos);

        edit.replace(document.uri, range, newReference);
        upgradeCount++;
      }

      // Apply all edits at once
      const success = await vscode.workspace.applyEdit(edit);

      if (success) {
        vscode.window.showInformationMessage(`Successfully upgraded ${upgradeCount} action(s)`);
      } else {
        vscode.window.showErrorMessage('Failed to upgrade actions');
        return 0;
      }

      return upgradeCount;
    } catch (error) {
      vscode.window.showErrorMessage(`Error upgrading actions: ${error}`);
      return 0;
    }
  }

  /**
   * Prompt user for confirmation when upgrading from branch/SHA to tag
   * @param actionRef - Action reference being upgraded
   * @param newVersion - New version to upgrade to
   * @returns True if user confirms, false otherwise
   */
  async confirmVersionFormatChange(
    actionRef: ActionReference,
    newVersion: string
  ): Promise<boolean> {
    if (actionRef.versionType === 'tag') {
      // No confirmation needed for tag-to-tag upgrades
      return true;
    }

    const message = `Action ${actionRef.owner}/${actionRef.repo} is currently using a ${actionRef.versionType} (${actionRef.version}). ` +
      `Do you want to upgrade to tag ${newVersion}?`;

    const result = await vscode.window.showWarningMessage(
      message,
      { modal: true },
      'Yes',
      'No'
    );

    return result === 'Yes';
  }
}
