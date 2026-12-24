import { fileURLToPath } from 'node:url'
import { defineConfig } from 'vitest/config'

const alias = { '@': fileURLToPath(new URL('./src', import.meta.url)) }

export default defineConfig({
  resolve: { alias },
  test: {
    projects: [
      { resolve: { alias }, test: { name: 'unit', globals: true, include: ['tests/unit/**/*.test.{ts,tsx}'] } },
      {
        resolve: { alias },
        test: { name: 'db', globals: true, include: ['tests/db/**/*.test.ts'], globalSetup: 'tests/db/warmup.ts', testTimeout: 20_000 },
      },
    ],
  },
})
