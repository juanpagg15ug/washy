import { defineConfig } from '@playwright/test';

const origin = 'http://127.0.0.1:18745';
const viewports = [
  { width: 390, height: 844 },
  { width: 768, height: 1024 },
  { width: 1440, height: 900 },
];

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  outputDir: '.expo/qa-results',
  workers: 2,
  use: {
    baseURL: origin,
    channel: process.env.WASHY_QA_BROWSER || undefined,
    trace: 'retain-on-failure',
  },
  projects: viewports.flatMap((viewport) =>
    (['light', 'dark'] as const).map((colorScheme) => ({
      name: `${viewport.width}x${viewport.height}-${colorScheme}`,
      use: { viewport, colorScheme, reducedMotion: colorScheme === 'dark' ? 'reduce' as const : 'no-preference' as const },
    })),
  ),
  webServer: {
    command: 'node e2e/serve.mjs',
    url: origin,
    timeout: 180_000,
  },
});
