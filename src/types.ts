/**
 * Core data models for GitHub Actions Version Lens extension
 */

/**
 * Represents a parsed action reference from a workflow file
 */
export interface ActionReference {
  /** GitHub owner/organization */
  owner: string;
  /** Repository name */
  repo: string;
  /** Version, branch, or SHA */
  version: string;
  /** Type of version reference */
  versionType: 'tag' | 'branch' | 'sha';
  /** 0-indexed line number in the document */
  line: number;
  /** Start position in line */
  startColumn: number;
  /** End position in line */
  endColumn: number;
  /** Complete reference string (e.g., "actions/checkout@v3") */
  fullReference: string;
}

/**
 * Represents version information for an action
 */
export interface VersionInfo {
  /** Latest available version */
  latestVersion: string;
  /** Type of latest version */
  latestVersionType: 'tag' | 'branch';
  /** When latest version was released */
  releaseDate?: Date;
  /** Whether data came from cache */
  cached: boolean;
  /** When cache entry expires */
  cacheExpiry?: Date;
}

/**
 * Represents the result of comparing two versions
 */
export interface VersionComparison {
  /** Current version matches latest */
  isUpToDate: boolean;
  /** Version currently in use */
  currentVersion: string;
  /** Latest available version */
  latestVersion: string;
  /** Newer version exists */
  upgradeAvailable: boolean;
}

/**
 * Represents a parsed semantic version
 */
export interface SemanticVersion {
  /** Major version number */
  major: number;
  /** Minor version number */
  minor: number;
  /** Patch version number */
  patch: number;
  /** Pre-release identifier (e.g., 'beta.1') */
  prerelease?: string;
  /** Build metadata (e.g., '20230101') */
  buildMetadata?: string;
}

/**
 * Represents the result of parsing a YAML file
 */
export interface ParseResult {
  /** Whether parsing succeeded */
  success: boolean;
  /** Parsed data if successful */
  data?: any;
  /** Error information if failed */
  error?: ParseError;
}

/**
 * Represents an error during YAML parsing
 */
export interface ParseError {
  /** Error description */
  message: string;
  /** Line where error occurred */
  line?: number;
  /** Column where error occurred */
  column?: number;
}

/**
 * Represents a cached version information entry
 */
export interface CacheEntry {
  /** Cache key (owner/repo) */
  key: string;
  /** Cached version info */
  value: VersionInfo;
  /** Expiration timestamp */
  expiry: Date;
}

/**
 * Represents the current rate limiting state
 */
export interface RateLimitState {
  /** Requests in current window */
  requestCount: number;
  /** Start of current time window */
  windowStart: Date;
  /** Requests waiting in queue */
  queuedRequests: number;
}

/**
 * Represents release information from GitHub
 */
export interface ReleaseInfo {
  /** Tag name (e.g., "v1.0.0") */
  tagName: string;
  /** When the release was published */
  publishedAt: Date;
  /** Whether this is a pre-release */
  isPrerelease: boolean;
}
