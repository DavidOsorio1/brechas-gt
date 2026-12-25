import { defineConfig } from 'astro/config'
import { cargarRegistroLocal } from './entorno.mjs'

const registro = await cargarRegistroLocal()
const id = 'virtual:registro-gt'
const modulo = '\0' + id
const origen = process.env.GT_ORIGEN_LOCAL ?? 'http://127.0.0.1:4324'
const url = new URL(origen)
if (url.protocol !== 'http:' || url.hostname !== '127.0.0.1' || url.href !== url.origin + '/') {
  throw new Error('P04 requiere una URL HTTP de loopback para revisión')
}

export default defineConfig({
  site: url.origin,
  srcDir: './web',
  publicDir: './publico-vacio',
  outDir: '../.gt-local/salida/' + registro.lote.version,
  cacheDir: '../.gt-local/cache-astro/',
  server: { host: '127.0.0.1', port: Number(url.port || '80') },
  vite: {
    cacheDir: '../.gt-local/cache-vite/',
    plugins: [{
      name: 'registro-gt',
      resolveId: (entrada) => entrada === id ? modulo : undefined,
      load: (entrada) => entrada === modulo ? 'export default ' + JSON.stringify(registro) + ';' : undefined,
    }],
  },
})
