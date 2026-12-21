import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vitest/config'

const projectRoot = fileURLToPath(new URL('.', import.meta.url))
const pagePath = (relativePath: string) => fileURLToPath(new URL(relativePath, import.meta.url))

export default defineConfig({
  // Relative base so the build works under bforland.github.io/home/comedy/ and in local preview alike.
  base: './',
  root: projectRoot,
  plugins: [react()],
  build: {
    outDir: '../public/comedy',
    emptyOutDir: true,
    rolldownOptions: {
      input: {
        landing: pagePath('index.html'),
        app: pagePath('app/index.html'),
        privacy: pagePath('privacy.html'),
        terms: pagePath('terms.html'),
      },
    },
  },
  server: {
    port: 5173,
    strictPort: true,
  },
  test: {
    include: ['src/**/*.test.ts', '../supabase/functions/**/*.test.ts'],
    environment: 'node',
  },
})
