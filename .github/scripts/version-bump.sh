#!/bin/bash
set -e

PRE_RELEASE=${1:-false}
TARGET_BRANCH=${2:-main}

# Configure git
git config user.name "github-actions[bot]"
git config user.email "github-actions[bot]@users.noreply.github.com"

# Determine version bump type
BASE_VERSION=$(node -p "require('./package.json').version")
MINOR=$(echo $BASE_VERSION | cut -d. -f2)

if [ "$PRE_RELEASE" = "true" ]; then
  # Pre-release: bump minor if even, patch if odd
  if [ $((MINOR % 2)) -eq 0 ]; then
    BUMP="minor"
  else
    BUMP="patch"
  fi
else
  # Release: bump minor if odd, patch if even
  if [ $((MINOR % 2)) -ne 0 ]; then
    BUMP="minor"
  else
    BUMP="patch"
  fi
fi

echo "Current version: $BASE_VERSION"
echo "Bump type: $BUMP"
echo "Pre-release: $PRE_RELEASE"

# Publish to marketplace
if [ "$PRE_RELEASE" = "true" ]; then
  npx @vscode/vsce publish $BUMP --pre-release -p $VSCE_PAT
else
  npx @vscode/vsce publish $BUMP -p $VSCE_PAT
fi

# Push changes
git push origin HEAD:$TARGET_BRANCH --follow-tags
