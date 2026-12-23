import vue from '@vitejs/plugin-vue';
import path from 'path';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [vue()],
  resolve: {
    alias: {
      '@': path.resolve(import.meta.dirname, './src'),
    },
  },
  test: {
    globals: true,
    // CI runners can be several times slower than a development machine.
    testTimeout: 20_000,
    exclude: [...configDefaults.exclude, '**/.claude/worktrees/**'],
    onConsoleLog(log, type, entity) {
      if (
        type === 'stderr' &&
        entity?.type === 'test' &&
        entity.module.relativeModuleId ===
          'src/services/LayoutService.collisionCache.test.ts' &&
        log
          .trimEnd()
          .split(/\r?\n/)
          .every((line) =>
            /^Missing anchor for base: \S+ mark: \S+$/.test(line),
          )
      ) {
        // The generated mark combinations exercise the missing-anchor fallback.
        return false;
      }
    },
    coverage: {
      provider: 'istanbul',
      reporter: ['text', 'lcov'],
      excludeAfterRemap: true,
    },
  },
});
