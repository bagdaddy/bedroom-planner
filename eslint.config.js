// Lint config for the whole repo. The import rules below enforce the folder
// boundaries from CLAUDE.md, so a wrong import fails `pnpm lint`.
import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'

const backendImports = {
  group: ['@designi/backend', '@designi/backend/*', '**/backend/**'],
  message: 'web/ and app/ never import backend/. They meet only at the API contract in shared/.',
}

export default tseslint.config(
  {
    ignores: ['**/dist/**', '**/node_modules/**', '**/coverage/**', '**/test-results/**', '**/playwright-report/**', 'app/ios/**', 'app/android/**'],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': ['error', { argsIgnorePattern: '^_', varsIgnorePattern: '^_' }],
    },
  },
  {
    files: ['shared/src/**/*.ts'],
    ignores: ['shared/src/**/*.test.ts'],
    rules: {
      'no-restricted-imports': ['error', {
        patterns: [
          {
            group: ['@designi/*', '**/web/**', '**/backend/**', '**/app/**'],
            message: 'shared/ imports nothing else in the repo.',
          },
          {
            group: ['react', 'react-dom', 'react/*', 'three', 'node:*', 'fs', 'path', 'os', 'child_process'],
            message: 'shared/ has no React, browser-only or Node-only dependencies.',
          },
        ],
      }],
    },
  },
  {
    files: ['web/**/*.{ts,tsx}', 'app/**/*.ts'],
    languageOptions: { globals: globals.browser },
    rules: {
      'no-restricted-imports': ['error', { patterns: [backendImports] }],
    },
  },
  {
    files: ['web/**/*.tsx', 'web/**/*.ts'],
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: ['backend/**/*.ts', '**/*.config.{ts,js}', 'web/e2e/**/*.ts'],
    languageOptions: { globals: globals.node },
  },
)
