import { defineConfig, bindings } from 'cf/config'

export default defineConfig({
  worker: {
    name: 'brechas-gt-local',
    entrypoint: './src/worker.ts',
    compatibilityDate: '2026-12-10',
    workersDev: false,
    previewUrls: false,
    observability: { enabled: false },
    env: { ASSETS: bindings.assets() },
  },
})
