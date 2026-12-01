import { defineConfig } from 'tsup'

// Bundles the API, worker and ops scripts into dist/. Workspace packages
// (@bank/contracts ships TypeScript source) are inlined; npm deps stay external.
export default defineConfig({
  // Named entries → flat output: dist/server.js, dist/migrate.js, …
  entry: {
    server: 'src/server.ts',
    worker: 'src/worker.ts',
    migrate: 'scripts/migrate.ts',
    seed: 'scripts/seed.ts',
    reconcile: 'scripts/reconcile.ts',
  },
  format: 'esm',
  target: 'node22',
  platform: 'node',
  clean: true,
  sourcemap: true,
  noExternal: [/^@bank\//],
})
