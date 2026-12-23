import { defineConfig } from 'vitest/config';
// Transactions wait on locks when requests race, so emulator tests get a generous limit.
export default defineConfig({ test: { setupFiles: ['test/setup.ts'], testTimeout: 40_000, hookTimeout: 40_000 } });
