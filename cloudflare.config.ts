import { defineConfig, bindings, exports } from 'cf/config'
import { publicacionCloudflare } from './gt/cloudflare.ts'

const publicacion = publicacionCloudflare()

export default defineConfig({
  ...(publicacion ? { accountId: publicacion.cuenta } : {}),
  worker: {
    name: publicacion ? 'brechas-gt' : 'brechas-gt-local',
    entrypoint: './src/worker.ts',
    compatibilityDate: '2026-12-10',
    workersDev: publicacion?.workersDev ?? false,
    ...(publicacion && !publicacion.workersDev ? { domains: [publicacion.origen.hostname] } : {}),
    previewUrls: false,
    observability: { enabled: false },
    ...(publicacion ? { assets: { runWorkerFirst: ['/conectar', '/conectar/', '/desarrolladores', '/desarrolladores/', '/api/*', '/mcp', '/mcp/'] } } : {}),
    env: {
      ASSETS: bindings.assets(),
      ...(publicacion ? { DB: bindings.d1({ id: publicacion.d1 }) } : {}),
      ...(publicacion?.kv ? { AVISOS: bindings.kv({ id: publicacion.kv }) } :
        !publicacion && process.env.GT_AVISOS_DEMO === '1' ? {
        AVISOS: bindings.kv({ id: '006e0000000000000000000000000001' }),
      } : {}),
    },
    exports: { Limite: exports.durableObject({ storage: 'sqlite' }) },
  },
})
