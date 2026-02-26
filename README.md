# GitHub Actions Version Lens

A VS Code extension that provides inline version information and upgrade suggestions for GitHub Actions in workflow files.

## Features

- **Automatic Version Detection**: Automatically detects GitHub Actions in your workflow files and displays version information inline
- **Upgrade Suggestions**: Shows when newer versions of actions are available with one-click upgrade
- **Smart Caching**: Caches version information to minimize API requests
- **Rate Limiting**: Respects GitHub API rate limits with intelligent request throttling
- **Configurable**: Customize behavior through VS Code settings

## Usage

1. Open any GitHub workflow file (`.github/workflows/*.yml` or `.github/workflows/*.yaml`)
2. The extension will automatically display CodeLens above each action with version information
3. Click on the upgrade suggestion to update an action to the latest version
4. Use the command palette to:
   - **Upgrade All GitHub Actions**: Upgrade all actions in the current file
   - **Refresh Action Versions**: Manually refresh version information
   - **Clear Version Cache**: Clear the cached version data

## Configuration

Configure the extension through VS Code settings:

### `githubActionsVersionLens.enabled`
- **Type**: `boolean`
- **Default**: `true`
- **Description**: Enable or disable automatic version checking

### `githubActionsVersionLens.cacheDuration`
- **Type**: `number`
- **Default**: `3600` (1 hour)
- **Description**: Cache duration in seconds for version information

### `githubActionsVersionLens.excludedActions`
- **Type**: `array`
- **Default**: `[]`
- **Description**: List of actions to exclude from version checking (format: `owner/repo`)
- **Example**: `["actions/checkout", "actions/setup-node"]`

### `githubActionsVersionLens.showCodeLens`
- **Type**: `boolean`
- **Default**: `true`
- **Description**: Show or hide CodeLens displays

### `githubActionsVersionLens.debugMode`
- **Type**: `boolean`
- **Default**: `false`
- **Description**: Enable debug logging in the output channel

## Example

Given a workflow file:

```yaml
name: CI
on: [push]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      - uses: actions/checkout@v3
      - uses: actions/setup-node@v3
```

The extension will display:

```yaml
name: CI
on: [push]
jobs:
  test:
    runs-on: ubuntu-latest
    steps:
      ⬆ v3 → v4 (click to upgrade)
      - uses: actions/checkout@v3
      ✓ v3 (latest)
      - uses: actions/setup-node@v3
```

## Commands

- **GitHub Actions Version Lens: Upgrade Action** - Upgrade a single action to a newer version
- **GitHub Actions Version Lens: Upgrade All Actions** - Upgrade all actions in the current file
- **GitHub Actions Version Lens: Refresh Action Versions** - Manually refresh version information
- **GitHub Actions Version Lens: Clear Version Cache** - Clear the cached version data

## Requirements

- VS Code 1.85.0 or higher
- Internet connection to query GitHub Marketplace for version information

## Known Limitations

- Only supports public GitHub Actions
- Requires internet connection for version checking
- Rate limited to 10 requests per minute to avoid overwhelming GitHub

## Release Notes

### 0.1.0

Initial release with core functionality:
- Automatic version detection for GitHub Actions
- Inline upgrade suggestions via CodeLens
- Smart caching and rate limiting
- Configurable behavior

## Contributing

This extension was built following property-based testing principles to ensure correctness across all edge cases.

## License

MIT
