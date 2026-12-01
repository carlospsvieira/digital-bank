import { defineConfig } from 'tsup'

// Bundles the API, worker and ops scripts into dist/. Workspace packages
// (@bank/contracts ships TypeScript source) are inlined; npm deps stay external.
export default defineConfig({
  entry: [
    'src/server.ts',
    'src/worker.ts',
    'scripts/migrate.ts',
    'scripts/seed.ts',
    'scripts/reconcile.ts',
  ],
  format: 'esm',
  target: 'node22',
  platform: 'node',
  clean: true,
  sourcemap: true,
  noExternal: [/^@bank\//],
})
