import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import path from 'path'

export default defineConfig({
  plugins: [react()],
  test: {
    environment: 'jsdom',
    setupFiles: ['./__tests__/setup.tsx'],
    globals: true,
  },
  resolve: {
    alias: {
      '@': path.resolve(__dirname, './'),
    },
    dedupe: ['graphql'],
  },
  ssr: {
    noExternal: ['graphql', '@graphql-tools/schema', '@graphql-tools/utils', '@graphql-tools/merge'],
  },
})
