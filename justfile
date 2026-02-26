# Justfile for GitHub Actions Version Lens Extension
# Provides preflight checks and common development tasks

# Default recipe - show available commands
default:
    @just --list

# Run all preflight checks (use this before committing)
preflight: clean install build lint test

# Clean build artifacts and dependencies
clean:
    @echo "🧹 Cleaning build artifacts..."
    rm -rf dist/
    rm -rf out/
    rm -rf node_modules/
    @echo "✅ Clean complete"

# Install dependencies
install:
    @echo "📦 Installing dependencies..."
    npm install
    @echo "✅ Dependencies installed"

# Build the extension
build:
    @echo "🔨 Building extension..."
    npm run compile
    @echo "✅ Build complete"

# Run linter
lint:
    @echo "🔍 Running linter..."
    npm run lint
    @echo "✅ Lint complete"

# Run all tests
test:
    @echo "🧪 Running tests..."
    npm test
    @echo "✅ Tests complete"

# Run tests in watch mode
test-watch:
    @echo "🧪 Running tests in watch mode..."
    npm run test:watch

# Run only unit tests
test-unit:
    @echo "🧪 Running unit tests..."
    npm test -- --testPathIgnorePatterns=property.test.ts
    @echo "✅ Unit tests complete"

# Run only property-based tests
test-property:
    @echo "🧪 Running property-based tests..."
    npm test -- --testPathPattern=property.test.ts
    @echo "✅ Property tests complete"

# Run tests with coverage
test-coverage:
    @echo "🧪 Running tests with coverage..."
    npm test -- --coverage
    @echo "✅ Coverage report generated"

# Check TypeScript types
typecheck:
    @echo "🔍 Checking TypeScript types..."
    npx tsc --noEmit
    @echo "✅ Type check complete"

# Run diagnostics on all source files
diagnostics:
    @echo "🔍 Running diagnostics..."
    npx tsc --noEmit --pretty
    @echo "✅ Diagnostics complete"

# Format code with prettier (if configured)
format:
    @echo "✨ Formatting code..."
    @echo "⚠️  Prettier not configured yet"

# Quick check (fast preflight without full test suite)
quick-check: compile lint typecheck
    @echo "✅ Quick check complete"

# Task-specific preflight check (run before marking task complete)
task-preflight:
    @echo "🚀 Running task preflight checks..."
    @echo ""
    @echo "1️⃣  Building..."
    @npm run compile
    @echo ""
    @echo "2️⃣  Type checking..."
    @npx tsc --noEmit
    @echo ""
    @echo "3️⃣  Running tests..."
    @npm test -- --silent
    @echo ""
    @echo "✅ All preflight checks passed!"

# Watch mode for development
watch:
    @echo "👀 Starting watch mode..."
    npm run watch

# Package extension for distribution
package:
    @echo "📦 Packaging extension..."
    npm run vscode:prepublish
    @echo "✅ Package complete"

# Show project status
status:
    @echo "📊 Project Status"
    @echo "================="
    @echo ""
    @echo "Node version:"
    @node --version
    @echo ""
    @echo "NPM version:"
    @npm --version
    @echo ""
    @echo "Dependencies installed:"
    @if [ -d "node_modules" ]; then echo "✅ Yes"; else echo "❌ No (run 'just install')"; fi
    @echo ""
    @echo "Build artifacts:"
    @if [ -d "dist" ]; then echo "✅ Present"; else echo "❌ Missing (run 'just build')"; fi
    @echo ""
    @echo "Test status:"
    @npm test -- --silent > /dev/null 2>&1 && echo "✅ Passing" || echo "❌ Failing"

# Help command with detailed descriptions
help:
    @echo "GitHub Actions Version Lens - Development Commands"
    @echo "=================================================="
    @echo ""
    @echo "Preflight Checks:"
    @echo "  just preflight       - Run all checks (clean, install, build, lint, test)"
    @echo "  just task-preflight  - Quick check before completing a task"
    @echo "  just quick-check     - Fast check (build, lint, typecheck)"
    @echo ""
    @echo "Development:"
    @echo "  just install         - Install dependencies"
    @echo "  just build           - Build the extension"
    @echo "  just watch           - Build in watch mode"
    @echo "  just clean           - Remove build artifacts"
    @echo ""
    @echo "Testing:"
    @echo "  just test            - Run all tests"
    @echo "  just test-watch      - Run tests in watch mode"
    @echo "  just test-unit       - Run only unit tests"
    @echo "  just test-property   - Run only property-based tests"
    @echo "  just test-coverage   - Run tests with coverage report"
    @echo ""
    @echo "Quality:"
    @echo "  just lint            - Run ESLint"
    @echo "  just typecheck       - Check TypeScript types"
    @echo "  just diagnostics     - Run full TypeScript diagnostics"
    @echo ""
    @echo "Utilities:"
    @echo "  just status          - Show project status"
    @echo "  just package         - Package extension for distribution"
    @echo "  just help            - Show this help message"
