/**
 * YAML Parser for GitHub workflow files
 * Extracts action references from workflow YAML
 * 
 * Implementation: Task 3
 */

import * as yaml from 'js-yaml';
import { ParseResult, ActionReference } from '../types';

export class YAMLParser {
  /**
   * Parse YAML content and return structured result
   * @param content - YAML content to parse
   * @returns ParseResult with success/error information
   */
  parse(content: string): ParseResult {
    try {
      const data = yaml.load(content);
      return {
        success: true,
        data
      };
    } catch (error) {
      // Handle YAML parsing errors
      if (error instanceof yaml.YAMLException) {
        return {
          success: false,
          error: {
            message: error.message,
            line: error.mark?.line,
            column: error.mark?.column
          }
        };
      }
      
      // Handle other unexpected errors
      return {
        success: false,
        error: {
          message: error instanceof Error ? error.message : 'Unknown parsing error'
        }
      };
    }
  }

  /**
   * Extract action references from parsed YAML
   * @param parsed - Parsed YAML data
   * @param content - Original YAML content (optional, for position tracking)
   * @returns Array of ActionReference objects
   */
  extractActionReferences(parsed: any, content?: string): ActionReference[] {
    console.log('=== extractActionReferences CALLED ===');
    console.log('Parsed data type:', typeof parsed);
    console.log('Parsed data:', JSON.stringify(parsed, null, 2));
    
    const references: ActionReference[] = [];
    
    // Validate input
    if (!parsed || typeof parsed !== 'object') {
      console.log('Invalid parsed data, returning empty array');
      return references;
    }
    
    // GitHub workflow structure: jobs -> job_id -> steps -> uses
    const jobs = parsed.jobs;
    console.log('Jobs found:', !!jobs);
    console.log('Jobs type:', typeof jobs);
    
    if (!jobs || typeof jobs !== 'object') {
      console.log('No jobs or invalid jobs object, returning empty array');
      return references;
    }
    
    console.log('Job IDs:', Object.keys(jobs));
    
    // Iterate through each job
    for (const jobId in jobs) {
      console.log(`Processing job: ${jobId}`);
      const job = jobs[jobId];
      if (!job || typeof job !== 'object') {
        console.log(`Job ${jobId} is invalid, skipping`);
        continue;
      }
      
      const steps = job.steps;
      console.log(`Job ${jobId} has steps:`, !!steps, 'Is array:', Array.isArray(steps));
      
      if (!Array.isArray(steps)) {
        console.log(`Job ${jobId} has no steps array, skipping`);
        continue;
      }
      
      console.log(`Job ${jobId} has ${steps.length} steps`);
      
      // Iterate through each step
      for (let i = 0; i < steps.length; i++) {
        const step = steps[i];
        console.log(`Processing step ${i} in job ${jobId}:`, step);
        
        if (!step || typeof step !== 'object') {
          console.log(`Step ${i} is invalid, skipping`);
          continue;
        }
        
        const uses = step.uses;
        console.log(`Step ${i} uses:`, uses);
        
        if (typeof uses !== 'string') {
          console.log(`Step ${i} has no uses string, skipping`);
          continue;
        }
        
        // Filter out local path references
        if (uses.startsWith('./') || uses.startsWith('../')) {
          console.log(`Step ${i} uses local path, skipping`);
          continue;
        }
        
        // Parse the action reference
        const actionRef = this.parseActionReference(uses, content);
        console.log(`Parsed action reference for step ${i}:`, actionRef);
        
        if (actionRef) {
          references.push(actionRef);
        }
      }
    }
    
    console.log('Total action references extracted:', references.length);
    console.log('=== extractActionReferences COMPLETE ===');
    
    return references;
  }
  
  /**
   * Parse an action reference string into its components
   * @param uses - The uses string (e.g., "actions/checkout@v3")
   * @param content - Original YAML content (optional, for position tracking)
   * @returns ActionReference object or null if invalid
   */
  private parseActionReference(uses: string, content?: string): ActionReference | null {
    // Expected format: owner/repo@version
    const match = uses.match(/^([^/]+)\/([^@]+)@(.+)$/);
    if (!match) {
      return null;
    }
    
    const [, owner, repo, version] = match;
    
    // Determine version type
    const versionType = this.determineVersionType(version);
    
    // Find position in content if provided
    let line = 0;
    let startColumn = 0;
    let endColumn = 0;
    
    if (content) {
      const position = this.findPositionInContent(uses, content);
      line = position.line;
      startColumn = position.startColumn;
      endColumn = position.endColumn;
    }
    
    return {
      owner,
      repo,
      version,
      versionType,
      line,
      startColumn,
      endColumn,
      fullReference: uses
    };
  }
  
  /**
   * Find the position of a uses string in the content
   * @param uses - The uses string to find
   * @param content - The YAML content
   * @returns Position information
   */
  private findPositionInContent(uses: string, content: string): { line: number; startColumn: number; endColumn: number } {
    const lines = content.split('\n');
    
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      // Look for "uses: owner/repo@version" pattern
      const usesMatch = line.match(/uses:\s*(.+)/);
      if (usesMatch) {
        const usesValue = usesMatch[1].trim();
        // Remove quotes if present
        const cleanValue = usesValue.replace(/^['"]|['"]$/g, '');
        
        if (cleanValue === uses) {
          const startColumn = line.indexOf(uses);
          return {
            line: i,
            startColumn: startColumn >= 0 ? startColumn : 0,
            endColumn: startColumn >= 0 ? startColumn + uses.length : uses.length
          };
        }
      }
    }
    
    // If not found, return default values
    return { line: 0, startColumn: 0, endColumn: 0 };
  }
  
  /**
   * Determine the type of version reference
   * @param version - The version string
   * @returns Version type: 'tag', 'branch', or 'sha'
   */
  private determineVersionType(version: string): 'tag' | 'branch' | 'sha' {
    // SHA: 40 character hexadecimal string
    if (/^[0-9a-f]{40}$/i.test(version)) {
      return 'sha';
    }
    
    // Tag: starts with 'v' or matches semver pattern
    if (version.startsWith('v') || /^\d+\.\d+(\.\d+)?/.test(version)) {
      return 'tag';
    }
    
    // Default to branch for everything else
    return 'branch';
  }
}
