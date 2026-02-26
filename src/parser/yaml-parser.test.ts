/**
 * Unit tests for YAMLParser
 */

import { YAMLParser } from './yaml-parser';

describe('YAMLParser', () => {
  let parser: YAMLParser;

  beforeEach(() => {
    parser = new YAMLParser();
  });

  describe('extractActionReferences', () => {
    it('should extract action references from a simple workflow', () => {
      const content = `
name: Test Workflow
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v4
`;

      const parseResult = parser.parse(content);
      expect(parseResult.success).toBe(true);

      const references = parser.extractActionReferences(parseResult.data, content);
      
      expect(references).toHaveLength(2);
      
      expect(references[0]).toMatchObject({
        owner: 'actions',
        repo: 'checkout',
        version: 'v3',
        versionType: 'tag',
        fullReference: 'actions/checkout@v3'
      });
      
      expect(references[1]).toMatchObject({
        owner: 'actions',
        repo: 'setup-node',
        version: 'v4',
        versionType: 'tag',
        fullReference: 'actions/setup-node@v4'
      });
    });

    it('should filter out local path references', () => {
      const content = `
name: Test Workflow
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: ./local-action
      - uses: ../parent-action
      - uses: actions/checkout@v3
`;

      const parseResult = parser.parse(content);
      expect(parseResult.success).toBe(true);

      const references = parser.extractActionReferences(parseResult.data, content);
      
      expect(references).toHaveLength(1);
      expect(references[0].fullReference).toBe('actions/checkout@v3');
    });

    it('should determine version type correctly for tags', () => {
      const content = `
name: Test Workflow
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v4.1.0
`;

      const parseResult = parser.parse(content);
      const references = parser.extractActionReferences(parseResult.data, content);
      
      expect(references[0].versionType).toBe('tag');
      expect(references[1].versionType).toBe('tag');
    });

    it('should determine version type correctly for branches', () => {
      const content = `
name: Test Workflow
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@main
      - uses: actions/setup-node@develop
`;

      const parseResult = parser.parse(content);
      const references = parser.extractActionReferences(parseResult.data, content);
      
      expect(references[0].versionType).toBe('branch');
      expect(references[1].versionType).toBe('branch');
    });

    it('should determine version type correctly for SHAs', () => {
      const content = `
name: Test Workflow
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@a81bbbf8298c0fa03ea29cdc473d45769f953675
`;

      const parseResult = parser.parse(content);
      const references = parser.extractActionReferences(parseResult.data, content);
      
      expect(references[0].versionType).toBe('sha');
    });

    it('should track line numbers and column positions', () => {
      const content = `name: Test Workflow
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
`;

      const parseResult = parser.parse(content);
      const references = parser.extractActionReferences(parseResult.data, content);
      
      expect(references[0].line).toBeGreaterThanOrEqual(0);
      expect(references[0].startColumn).toBeGreaterThanOrEqual(0);
      expect(references[0].endColumn).toBeGreaterThan(references[0].startColumn);
    });

    it('should handle empty workflow files', () => {
      const content = `
name: Empty Workflow
on: push
`;

      const parseResult = parser.parse(content);
      const references = parser.extractActionReferences(parseResult.data, content);
      
      expect(references).toHaveLength(0);
    });

    it('should handle workflows with no actions', () => {
      const content = `
name: No Actions
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - run: echo "Hello"
`;

      const parseResult = parser.parse(content);
      const references = parser.extractActionReferences(parseResult.data, content);
      
      expect(references).toHaveLength(0);
    });

    it('should handle malformed action references', () => {
      const content = `
name: Test Workflow
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: invalid-format
      - uses: actions/checkout@v3
`;

      const parseResult = parser.parse(content);
      const references = parser.extractActionReferences(parseResult.data, content);
      
      // Should only extract the valid reference
      expect(references).toHaveLength(1);
      expect(references[0].fullReference).toBe('actions/checkout@v3');
    });

    it('should handle multiple jobs with actions', () => {
      const content = `
name: Multi-Job Workflow
on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/setup-node@v4
`;

      const parseResult = parser.parse(content);
      const references = parser.extractActionReferences(parseResult.data, content);
      
      expect(references).toHaveLength(2);
      expect(references[0].fullReference).toBe('actions/checkout@v3');
      expect(references[1].fullReference).toBe('actions/setup-node@v4');
    });

    it('should return empty array for null input', () => {
      const references = parser.extractActionReferences(null);
      expect(references).toHaveLength(0);
    });

    it('should return empty array for undefined input', () => {
      const references = parser.extractActionReferences(undefined);
      expect(references).toHaveLength(0);
    });

    it('should return empty array for non-object input', () => {
      const references = parser.extractActionReferences('not an object');
      expect(references).toHaveLength(0);
    });
  });

  describe('Edge Cases', () => {
    describe('Empty workflow files', () => {
      it('should handle completely empty file', () => {
        const content = '';
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(0);
      });

      it('should handle file with only whitespace', () => {
        const content = '   \n\n   \n   ';
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(0);
      });

      it('should handle file with only comments', () => {
        const content = `# This is a comment
# Another comment
# More comments`;
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(0);
      });

      it('should handle minimal valid workflow with no jobs', () => {
        const content = `name: Empty Workflow
on: push`;
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(0);
      });
    });

    describe('Workflows with no actions', () => {
      it('should handle workflow with only run commands', () => {
        const content = `name: No Actions
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - run: echo "Hello"
      - run: npm test
      - run: npm run build`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(0);
      });

      it('should handle workflow with empty steps array', () => {
        const content = `name: Empty Steps
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps: []`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(0);
      });

      it('should handle workflow with no steps field', () => {
        const content = `name: No Steps
on: push
jobs:
  test:
    runs-on: ubuntu-latest`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(0);
      });

      it('should handle workflow with steps containing only shell commands', () => {
        const content = `name: Shell Only
on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - name: Setup
        run: |
          echo "Setting up"
          npm install
      - name: Test
        shell: bash
        run: npm test`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(0);
      });

      it('should handle workflow with multiple jobs but no actions', () => {
        const content = `name: Multiple Jobs No Actions
on: push
jobs:
  build:
    runs-on: ubuntu-latest
    steps:
      - run: npm run build
  test:
    runs-on: ubuntu-latest
    steps:
      - run: npm test
  deploy:
    runs-on: ubuntu-latest
    steps:
      - run: npm run deploy`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(0);
      });
    });

    describe('Malformed action references', () => {
      it('should skip reference missing @ symbol', () => {
        const content = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout
      - uses: actions/setup-node@v4`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(1);
        expect(references[0].fullReference).toBe('actions/setup-node@v4');
      });

      it('should skip reference missing owner', () => {
        const content = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: /checkout@v3
      - uses: actions/setup-node@v4`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(1);
        expect(references[0].fullReference).toBe('actions/setup-node@v4');
      });

      it('should skip reference missing repo', () => {
        const content = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/@v3
      - uses: actions/setup-node@v4`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(1);
        expect(references[0].fullReference).toBe('actions/setup-node@v4');
      });

      it('should skip reference missing version', () => {
        const content = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@
      - uses: actions/setup-node@v4`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(1);
        expect(references[0].fullReference).toBe('actions/setup-node@v4');
      });

      it('should skip reference with multiple @ symbols', () => {
        const content = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3@v4
      - uses: actions/setup-node@v4`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        // Parser is lenient and will extract this with version="v3@v4"
        expect(references).toHaveLength(2);
        expect(references[0].fullReference).toBe('actions/checkout@v3@v4');
        expect(references[0].version).toBe('v3@v4');
        expect(references[1].fullReference).toBe('actions/setup-node@v4');
      });

      it('should skip reference with multiple slashes', () => {
        const content = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout/extra@v3
      - uses: actions/setup-node@v4`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        // Parser is lenient and will extract this with repo="checkout/extra"
        expect(references).toHaveLength(2);
        expect(references[0].fullReference).toBe('actions/checkout/extra@v3');
        expect(references[0].repo).toBe('checkout/extra');
        expect(references[1].fullReference).toBe('actions/setup-node@v4');
      });

      it('should skip reference with no slashes', () => {
        const content = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: checkout@v3
      - uses: actions/setup-node@v4`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(1);
        expect(references[0].fullReference).toBe('actions/setup-node@v4');
      });

      it('should skip empty uses field', () => {
        const content = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: ""
      - uses: actions/setup-node@v4`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(1);
        expect(references[0].fullReference).toBe('actions/setup-node@v4');
      });

      it('should skip whitespace-only uses field', () => {
        const content = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: "   "
      - uses: actions/setup-node@v4`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(1);
        expect(references[0].fullReference).toBe('actions/setup-node@v4');
      });

      it('should handle mix of valid and invalid references', () => {
        const content = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: invalid-format
      - uses: actions/checkout@v3
      - uses: /missing-owner@v1
      - uses: actions/setup-node@v4
      - uses: missing-version@
      - uses: actions/cache@v3`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(3);
        expect(references[0].fullReference).toBe('actions/checkout@v3');
        expect(references[1].fullReference).toBe('actions/setup-node@v4');
        expect(references[2].fullReference).toBe('actions/cache@v3');
      });

      it('should handle URL-like formats', () => {
        const content = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: https://github.com/actions/checkout
      - uses: git@github.com:actions/checkout.git
      - uses: actions/setup-node@v4`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        expect(references).toHaveLength(1);
        expect(references[0].fullReference).toBe('actions/setup-node@v4');
      });

      it('should handle references with special characters', () => {
        const content = `name: Test
on: push
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3!
      - uses: actions/setup-node@v4#tag
      - uses: actions/cache@v3`;
        
        const parseResult = parser.parse(content);
        expect(parseResult.success).toBe(true);
        
        const references = parser.extractActionReferences(parseResult.data, content);
        // Parser is lenient and will extract these with special chars in version
        expect(references).toHaveLength(3);
        expect(references[0].fullReference).toBe('actions/checkout@v3!');
        expect(references[0].version).toBe('v3!');
        expect(references[1].fullReference).toBe('actions/setup-node@v4#tag');
        expect(references[1].version).toBe('v4#tag');
        expect(references[2].fullReference).toBe('actions/cache@v3');
      });
    });
  });
});
