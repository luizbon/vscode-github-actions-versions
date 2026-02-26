/**
 * Property-based tests for GitHubMarketplaceClient
 * 
 * **Validates: Requirements 3.1, 3.2**
 */

import * as fc from 'fast-check';
import * as https from 'https';
import { GitHubMarketplaceClient } from './marketplace-client';

// Mock the https module
jest.mock('https');

describe('GitHubMarketplaceClient - Property Tests', () => {
  let client: GitHubMarketplaceClient;

  beforeEach(() => {
    client = new GitHubMarketplaceClient();
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  /**
   * Property: For any valid owner/repo combination, fetchLatestRelease should
   * construct the correct API endpoint path
   */
  it('should construct correct API endpoint for any owner/repo', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 39 }).filter(s => /^[a-zA-Z0-9-]+$/.test(s)),
        fc.string({ minLength: 1, maxLength: 100 }).filter(s => /^[a-zA-Z0-9-_.]+$/.test(s)),
        async (owner, repo) => {
          const mockResponse = {
            tag_name: 'v1.0.0',
            published_at: '2023-12-01T10:00:00Z',
            prerelease: false
          };

          const mockRequest = jest.fn((_options, callback) => {
            // Verify the path is correctly constructed
            expect(_options.path).toBe(`/repos/${owner}/${repo}/releases/latest`);
            expect(_options.hostname).toBe('api.github.com');

            const res = {
              statusCode: 200,
              on: jest.fn((event, handler) => {
                if (event === 'data') {
                  handler(JSON.stringify(mockResponse));
                } else if (event === 'end') {
                  handler();
                }
              })
            };
            callback(res);
            return {
              on: jest.fn(),
              end: jest.fn()
            };
          });

          (https.request as jest.Mock).mockImplementation(mockRequest);

          await client.fetchLatestRelease(owner, repo);
        }
      ),
      { numRuns: 50 }
    );
  });

  /**
   * Property: For any valid release response, the parsed ReleaseInfo should
   * preserve the tag name exactly as returned by the API
   */
  it('should preserve tag name from API response', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1, maxLength: 50 }),
        fc.date(),
        fc.boolean(),
        async (tagName, publishedAt, isPrerelease) => {
          const mockResponse = {
            tag_name: tagName,
            published_at: publishedAt.toISOString(),
            prerelease: isPrerelease
          };

          const mockRequest = jest.fn((_options, callback) => {
            const res = {
              statusCode: 200,
              on: jest.fn((event, handler) => {
                if (event === 'data') {
                  handler(JSON.stringify(mockResponse));
                } else if (event === 'end') {
                  handler();
                }
              })
            };
            callback(res);
            return {
              on: jest.fn(),
              end: jest.fn()
            };
          });

          (https.request as jest.Mock).mockImplementation(mockRequest);

          const result = await client.fetchLatestRelease('owner', 'repo');
          expect(result.tagName).toBe(tagName);
          expect(result.isPrerelease).toBe(isPrerelease);
          expect(result.publishedAt.toISOString()).toBe(publishedAt.toISOString());
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: For any HTTP error status code (4xx, 5xx), fetchLatestRelease
   * should reject with an error
   */
  it('should reject with error for any HTTP error status', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.integer({ min: 400, max: 599 }),
        async (statusCode) => {
          const mockRequest = jest.fn((_options, callback) => {
            const res = {
              statusCode: statusCode,
              on: jest.fn((event, handler) => {
                if (event === 'end') {
                  handler();
                }
              })
            };
            callback(res);
            return {
              on: jest.fn(),
              end: jest.fn()
            };
          });

          (https.request as jest.Mock).mockImplementation(mockRequest);

          await expect(client.fetchLatestRelease('owner', 'repo')).rejects.toThrow();
        }
      ),
      { numRuns: 50 }
    );
  }, 30000); // 30 second timeout for property test

  /**
   * Property: For any valid date string in ISO format, the parsed publishedAt
   * should be a valid Date object
   */
  it('should parse publishedAt as valid Date for any ISO date string', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.date(),
        async (date) => {
          const mockResponse = {
            tag_name: 'v1.0.0',
            published_at: date.toISOString(),
            prerelease: false
          };

          const mockRequest = jest.fn((_options, callback) => {
            const res = {
              statusCode: 200,
              on: jest.fn((event, handler) => {
                if (event === 'data') {
                  handler(JSON.stringify(mockResponse));
                } else if (event === 'end') {
                  handler();
                }
              })
            };
            callback(res);
            return {
              on: jest.fn(),
              end: jest.fn()
            };
          });

          (https.request as jest.Mock).mockImplementation(mockRequest);

          const result = await client.fetchLatestRelease('owner', 'repo');
          expect(result.publishedAt).toBeInstanceOf(Date);
          expect(result.publishedAt.getTime()).toBe(date.getTime());
        }
      ),
      { numRuns: 100 }
    );
  });

  /**
   * Property: For any response with missing prerelease field, it should
   * default to false
   */
  it('should default prerelease to false when field is missing', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.string({ minLength: 1 }),
        fc.date(),
        async (tagName, publishedAt) => {
          const mockResponse = {
            tag_name: tagName,
            published_at: publishedAt.toISOString()
            // prerelease field intentionally omitted
          };

          const mockRequest = jest.fn((_options, callback) => {
            const res = {
              statusCode: 200,
              on: jest.fn((event, handler) => {
                if (event === 'data') {
                  handler(JSON.stringify(mockResponse));
                } else if (event === 'end') {
                  handler();
                }
              })
            };
            callback(res);
            return {
              on: jest.fn(),
              end: jest.fn()
            };
          });

          (https.request as jest.Mock).mockImplementation(mockRequest);

          const result = await client.fetchLatestRelease('owner', 'repo');
          expect(result.isPrerelease).toBe(false);
        }
      ),
      { numRuns: 50 }
    );
  });
});
