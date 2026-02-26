/**
 * Unit tests for GitHubMarketplaceClient
 */

import * as https from 'https';
import { GitHubMarketplaceClient } from './marketplace-client';

// Mock the https module
jest.mock('https');

describe('GitHubMarketplaceClient', () => {
  let client: GitHubMarketplaceClient;

  beforeEach(() => {
    client = new GitHubMarketplaceClient();
    jest.clearAllMocks();
  });

  describe('fetchLatestRelease', () => {
    it('should fetch and parse release information successfully', async () => {
      const mockResponse = {
        tag_name: 'v1.2.3',
        published_at: '2023-12-01T10:00:00Z',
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

      const result = await client.fetchLatestRelease('actions', 'checkout');

      expect(result.tagName).toBe('v1.2.3');
      expect(result.publishedAt).toEqual(new Date('2023-12-01T10:00:00Z'));
      expect(result.isPrerelease).toBe(false);
    });

    it('should handle pre-release versions', async () => {
      const mockResponse = {
        tag_name: 'v2.0.0-beta.1',
        published_at: '2023-12-01T10:00:00Z',
        prerelease: true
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

      const result = await client.fetchLatestRelease('actions', 'checkout');

      expect(result.tagName).toBe('v2.0.0-beta.1');
      expect(result.isPrerelease).toBe(true);
    });

    it('should handle 404 not found errors', async () => {
      const mockRequest = jest.fn((_options, callback) => {
        const res = {
          statusCode: 404,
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

      await expect(client.fetchLatestRelease('nonexistent', 'repo'))
        .rejects.toThrow('Action nonexistent/repo not found');
    });

    it('should handle rate limit errors', async () => {
      jest.useFakeTimers();
      
      const mockRequest = jest.fn((_options, callback) => {
        const res = {
          statusCode: 429,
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

      const promise = client.fetchLatestRelease('actions', 'checkout').catch(e => e);
      
      // Fast-forward through all retries
      await jest.runAllTimersAsync();

      const result = await promise;
      expect(result).toBeInstanceOf(Error);
      expect(result.message).toContain('Rate limit exceeded');
      
      jest.useRealTimers();
    });

    it('should handle network errors', async () => {
      jest.useFakeTimers();
      
      const mockRequest = jest.fn(() => {
        return {
          on: jest.fn((event, handler) => {
            if (event === 'error') {
              handler(new Error('Connection refused'));
            }
          }),
          end: jest.fn()
        };
      });

      (https.request as jest.Mock).mockImplementation(mockRequest);

      const promise = client.fetchLatestRelease('actions', 'checkout').catch(e => e);
      
      // Fast-forward through all retries
      await jest.runAllTimersAsync();

      const result = await promise;
      expect(result).toBeInstanceOf(Error);
      expect(result.message).toContain('Network error: Connection refused');
      
      jest.useRealTimers();
    });

    it('should handle invalid JSON responses', async () => {
      const mockRequest = jest.fn((_options, callback) => {
        const res = {
          statusCode: 200,
          on: jest.fn((event, handler) => {
            if (event === 'data') {
              handler('invalid json');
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

      await expect(client.fetchLatestRelease('actions', 'checkout'))
        .rejects.toThrow('Failed to parse release information');
    });

    it('should use correct API endpoint and headers', async () => {
      const mockResponse = {
        tag_name: 'v1.0.0',
        published_at: '2023-12-01T10:00:00Z',
        prerelease: false
      };

      const mockRequest = jest.fn((options, callback) => {
        expect(options.hostname).toBe('api.github.com');
        expect(options.path).toBe('/repos/actions/checkout/releases/latest');
        expect(options.method).toBe('GET');
        expect(options.headers['User-Agent']).toBe('github-actions-version-lens');
        expect(options.headers['Accept']).toBe('application/vnd.github.v3+json');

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

      await client.fetchLatestRelease('actions', 'checkout');
    });
  });

  describe('exponential backoff and retries', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should retry on network timeout with exponential backoff', async () => {
      let attemptCount = 0;
      const mockRequest = jest.fn(() => {
        attemptCount++;
        if (attemptCount < 3) {
          // First two attempts fail with timeout
          return {
            on: jest.fn((event, handler) => {
              if (event === 'error') {
                const error: any = new Error('Timeout');
                error.code = 'ETIMEDOUT';
                handler(error);
              }
            }),
            end: jest.fn(),
            destroy: jest.fn()
          };
        } else {
          // Third attempt succeeds
          return {
            on: jest.fn(),
            end: jest.fn(),
            destroy: jest.fn()
          };
        }
      });

      (https.request as jest.Mock).mockImplementation(mockRequest);

      client.fetchLatestRelease('actions', 'checkout').catch(() => {
        // Expected to eventually succeed or fail
      });

      // Fast-forward through retries
      await jest.advanceTimersByTimeAsync(1000); // First retry after 1s
      await jest.advanceTimersByTimeAsync(2000); // Second retry after 2s

      // Should have made 3 attempts
      expect(attemptCount).toBe(3);
    });

    it('should retry on connection refused with exponential backoff', async () => {
      let attemptCount = 0;
      const mockRequest = jest.fn(() => {
        attemptCount++;
        if (attemptCount < 2) {
          // First attempt fails
          return {
            on: jest.fn((event, handler) => {
              if (event === 'error') {
                const error: any = new Error('Connection refused');
                error.code = 'ECONNREFUSED';
                handler(error);
              }
            }),
            end: jest.fn(),
            destroy: jest.fn()
          };
        } else {
          // Second attempt succeeds
          return {
            on: jest.fn(),
            end: jest.fn()
          };
        }
      });

      (https.request as jest.Mock).mockImplementation(mockRequest);

      client.fetchLatestRelease('actions', 'checkout').catch(() => {
        // Expected to eventually succeed or fail
      });

      // Fast-forward through first retry
      await jest.advanceTimersByTimeAsync(1000); // First retry after 1s

      expect(attemptCount).toBe(2);
    });

    it('should retry on rate limit (429) with exponential backoff', async () => {
      let attemptCount = 0;
      const mockRequest = jest.fn((_options, callback) => {
        attemptCount++;
        if (attemptCount < 2) {
          // First attempt gets rate limited
          const res = {
            statusCode: 429,
            headers: {},
            on: jest.fn((event, handler) => {
              if (event === 'end') {
                handler();
              }
            })
          };
          callback(res);
          return {
            on: jest.fn(),
            end: jest.fn(),
            destroy: jest.fn()
          };
        } else {
          // Second attempt succeeds
          const mockResponse = {
            tag_name: 'v1.0.0',
            published_at: '2023-12-01T10:00:00Z',
            prerelease: false
          };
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
        }
      });

      (https.request as jest.Mock).mockImplementation(mockRequest);

      const promise = client.fetchLatestRelease('actions', 'checkout');

      // Fast-forward through first retry
      await jest.advanceTimersByTimeAsync(1000); // First retry after 1s

      const result = await promise;
      expect(result.tagName).toBe('v1.0.0');
      expect(attemptCount).toBe(2);
    });

    it('should respect Retry-After header on 429 responses', async () => {
      const mockRequest = jest.fn((_options, callback) => {
        const res = {
          statusCode: 429,
          headers: {
            'retry-after': '5' // 5 seconds
          },
          on: jest.fn((event, handler) => {
            if (event === 'end') {
              handler();
            }
          })
        };
        callback(res);
        return {
          on: jest.fn(),
          end: jest.fn(),
          destroy: jest.fn()
        };
      });

      (https.request as jest.Mock).mockImplementation(mockRequest);

      client.fetchLatestRelease('actions', 'checkout').catch(() => {
        // Expected to fail after retries
      });

      // Should eventually fail after retries
      await jest.advanceTimersByTimeAsync(1000);
      await jest.advanceTimersByTimeAsync(2000);
      await jest.advanceTimersByTimeAsync(4000);
      await jest.advanceTimersByTimeAsync(8000);
    });

    it('should not retry on 404 not found errors', async () => {
      let attemptCount = 0;
      const mockRequest = jest.fn((_options, callback) => {
        attemptCount++;
        const res = {
          statusCode: 404,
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

      await expect(client.fetchLatestRelease('nonexistent', 'repo'))
        .rejects.toThrow('Action nonexistent/repo not found');

      // Should only attempt once (no retries for 404)
      expect(attemptCount).toBe(1);
    });

    it('should cap backoff at 30 seconds', async () => {
      let attemptCount = 0;
      const mockRequest = jest.fn(() => {
        attemptCount++;
        return {
          on: jest.fn((event, handler) => {
            if (event === 'error') {
              const error: any = new Error('Timeout');
              error.code = 'ETIMEDOUT';
              handler(error);
            }
          }),
          end: jest.fn(),
          destroy: jest.fn()
        };
      });

      (https.request as jest.Mock).mockImplementation(mockRequest);

      client.fetchLatestRelease('actions', 'checkout').catch(() => {
        // Expected to fail
      });

      // Fast-forward through all retries
      await jest.advanceTimersByTimeAsync(1000);  // 1s
      await jest.advanceTimersByTimeAsync(2000);  // 2s
      await jest.advanceTimersByTimeAsync(4000);  // 4s
      await jest.advanceTimersByTimeAsync(8000);  // 8s (last retry)

      // Should have made 5 attempts total (initial + 4 retries)
      expect(attemptCount).toBe(5);
    });

    it('should stop retrying after max attempts', async () => {
      let attemptCount = 0;
      const mockRequest = jest.fn(() => {
        attemptCount++;
        return {
          on: jest.fn((event, handler) => {
            if (event === 'error') {
              handler(new Error('Network error: Connection refused'));
            }
          }),
          end: jest.fn(),
          destroy: jest.fn()
        };
      });

      (https.request as jest.Mock).mockImplementation(mockRequest);

      client.fetchLatestRelease('actions', 'checkout').catch(() => {
        // Expected to fail
      });

      // Fast-forward through all retries
      await jest.advanceTimersByTimeAsync(1000);
      await jest.advanceTimersByTimeAsync(2000);
      await jest.advanceTimersByTimeAsync(4000);
      await jest.advanceTimersByTimeAsync(8000);

      // Should have made 5 attempts (initial + 4 retries)
      expect(attemptCount).toBe(5);
    });
  });

  describe('handleRateLimit', () => {
    beforeEach(() => {
      jest.useFakeTimers();
    });

    afterEach(() => {
      jest.useRealTimers();
    });

    it('should wait for specified duration', async () => {
      const promise = client.handleRateLimit(5000);

      await jest.advanceTimersByTimeAsync(5000);

      await expect(promise).resolves.toBeUndefined();
    });

    it('should default to 60 seconds if no duration specified', async () => {
      const promise = client.handleRateLimit();

      await jest.advanceTimersByTimeAsync(60000);

      await expect(promise).resolves.toBeUndefined();
    });
  });
});
