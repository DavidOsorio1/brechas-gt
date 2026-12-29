import { createHash } from 'node:crypto'
import { existsSync, readdirSync } from 'node:fs'
import { integracionEditorial } from './gt/editorial-ausencias.mjs'
import { cargarRegistroLocal, cargarRevisionIntegrada } from './gt/entorno.mjs'
import { registroPresentacion } from './gt/presentacion.mjs'
import { publicacionCloudflare } from './gt/cloudflare.ts'

const publicacion = publicacionCloudflare()
const origenLocal = new URL(process.env.GT_ORIGEN_LOCAL ?? 'http://127.0.0.1:4324')
const origen = publicacion?.origen ?? origenLocal
const integrada = process.env.REGISTRO === 'gt-revision'
if (integrada && (!process.argv.includes('dev') || origen.protocol !== 'http:' ||
    origen.hostname !== '127.0.0.1' || process.env.GT_LOTE || process.env.GT_ESCENARIO || process.env.GT_VISTA_EDITORIAL)) {
  throw new Error('La revisión integrada requiere desarrollo en loopback sin lote, muestra ni panel.')
}
const registro = integrada ? cargarRevisionIntegrada() : await cargarRegistroLocal()
const serviciosLocales = registro.lote.prueba || integrada
// Vite sirve estas imágenes en desarrollo. Una compilación pública no las importa.
const carpetaLogosRevision = new URL('./src/logos-revision/', import.meta.url)
const logosRevision = integrada && existsSync(carpetaLogosRevision)
  ? readdirSync(carpetaLogosRevision)
      .filter(archivo => /^[a-z0-9-]+[.]png$/.test(archivo))
      .map(archivo => archivo.slice(0, -4))
  : []
if (origenLocal.protocol !== 'http:' || origenLocal.hostname !== '127.0.0.1' || origenLocal.href !== origenLocal.origin + '/') {
  throw new Error('GT requiere una URL HTTP de loopback')
}
const editorial = process.env.GT_VISTA_EDITORIAL === '1' ? integracionEditorial(origen) : undefined
const avisosDemo = serviciosLocales && process.env.GT_AVISOS_DEMO === '1' &&
  process.argv.includes('dev') && Boolean(process.env.GT_AVISOS_PUBLICA && process.env.GT_AVISOS_OPERADOR)
const leerRegistro = () => registroPresentacion(registro)
const registroGtPlugin = {
  name: 'registro-gt',
  resolveId(id) { if (id === 'virtual:registro-gt') return '\0' + id },
  load(id) { if (id === '\0virtual:registro-gt') return 'export default ' + JSON.stringify(registro) },
}
import { defineConfig, passthroughImageService } from 'astro/config'
import cloudflare from '@astrojs/cloudflare'
import { direcciones } from './src/data/territorio.ts'
import { codigoTema } from './src/data/tema.ts'
import { codigoTransiciones } from './src/data/transiciones.ts'
import { normalizar } from './src/data/busqueda.ts'
import { detallar } from './src/data/detalle.ts'
import { leerDatos } from './src/data/guias.ts'
import { riesgos } from './src/data/registro.ts'

const hash = (codigo) => 'sha256-' + createHash('sha256').update(codigo).digest('base64')

// Expone el registro en compilación solo para páginas prerenderizadas (fichas, empresas, sitemap, RSS y
// el índice estático del buscador): 0 bytes añadidos al Worker en runtime.
function registroEstaticoPlugin() {
  const id = 'virtual:registro-estatico'
  const resuelto = '\0' + id
  let cache
  return {
    name: 'registro-estatico',
    resolveId(origen) {
      if (origen === id) return resuelto
    },
    load(origen) {
      if (origen !== resuelto) return
      if (!cache) {
        const {
          brechas: brechasRaw,
          empresas: empresasRaw,
          fuentes: fuentesRaw,
          origenes,
          sanciones,
        } = leerRegistro()
        const sancionPorSlug = new Map(sanciones.map((s) => [s.id, s]))
        const entidades = new Map(empresasRaw.map((e) => [e.id, e]))
        const fuentesPorSlug = new Map()
        for (const f of fuentesRaw) {
          const k = f.id
          let lista = fuentesPorSlug.get(k)
          if (!lista) fuentesPorSlug.set(k, (lista = []))
          lista.push([f.titulo, f.url])
        }
        const brechas = brechasRaw.map((b) => {
          const e = entidades.get(b.empresa)
          const s = b.id
          return {
            empresa: b.empresa,
            categorias: b.categorias,
            confirmacion: b.confirmacion,
            nombre: e.nombre,
            sector: e.sector,
            ibex35: e.ibex35,
            gran_empresa: e.gran_empresa,
            publica: e.publica,
            participacion_publica: e.participacion_publica,
            fecha: b.fecha,
            fechaMs: Date.parse(b.fecha),
            riesgo: b.riesgo,
            resumen: b.resumen,
            titulo: b.titulo,
            hechos: b.hechos,
            datos: b.datos,
            respuesta: b.respuesta,
            consejo: b.consejo,
            revision: b.revision,
            revisar: b.revisar,
            expuestos: leerDatos(b.expuestos),
            incidente: b.incidente,
            deteccion: b.deteccion,
            aviso: b.aviso ?? b.fecha,
            origen: b.origen,
            proveedor_anonimo: b.proveedor_anonimo,
            privacidad: e.privacidad,
            sancion: sancionPorSlug.get(s) ?? null,
            slug: s,
            fuentes: fuentesPorSlug.get(s) ?? [],
          }
        })
        const indiceEmpresa = new Map(empresasRaw.map((e, i) => [e.id, i]))
        const registroCliente = {
          e: empresasRaw.map((e) => [
            e.id,
            e.nombre,
            e.ibex35,
            e.gran_empresa,
            e.publica,
            e.participacion_publica,
            e.sector,
          ]),
          b: brechas.map((b) => [
            indiceEmpresa.get(b.empresa),
            b.fecha,
            riesgos.indexOf(b.riesgo),
            b.resumen,
            normalizar(b.datos + ' ' + b.titulo),
            b.revisar ? 1 : 0,
            detallar(b.datos, b.expuestos),
            b.slug,
            b.categorias,
            b.confirmacion,
          ]),
        }
        cache = `export const brechas = ${JSON.stringify(brechas)};\nexport const empresas = ${JSON.stringify(empresasRaw)};\nexport const origenes = ${JSON.stringify(origenes)};\nexport const registroCliente = ${JSON.stringify(registroCliente)};`
      }
      return cache
    },
  }
}

// Evita el helper __vitePreload (~1,8 KB) en import() dinámicos del cliente (solo cargan JS puro).
function sinModulePreloadPlugin() {
  return {
    name: 'sin-module-preload',
    configEnvironment(name) {
      if (name === 'client') return { build: { modulePreload: false } }
    },
  }
}

export default defineConfig({
  site: origen.origin,
  server: { host: '127.0.0.1', port: Number(origenLocal.port) },
  publicDir: './publico-gt',
  outDir: './.gt-local/salida/' + registro.lote.version,
  // No usamos astro:assets en runtime: evita empaquetar el endpoint /_image y ~43 KB muertos en el Worker.
  adapter: cloudflare({ imageService: 'custom' }),
  image: {
    service: passthroughImageService(),
    endpoint: { entrypoint: './src/data/sin-imagen.ts' },
  },
  session: false,
  devToolbar: { enabled: false },
  integrations: [
    ...(editorial ? [editorial.integracion] : []),
    ...(integrada ? [{
      name: 'seleccion-editorial-local',
      hooks: {
        'astro:config:setup': ({ addWatchFile }) =>
          addWatchFile(new URL('../CONTROL/P04-datos/revision-casos.json', import.meta.url)),
      },
    }] : []),
    ...(avisosDemo ? [{
      name: 'avisos-locales',
      hooks: {
        'astro:config:setup': ({ injectRoute }) => {
          injectRoute({ pattern:'/avisar', entrypoint:'./src/avisos-local/avisar.astro', prerender:false })
          injectRoute({ pattern:'/avisar/ejemplos', entrypoint:'./src/avisos-local/avisar/ejemplos.astro', prerender:false })
          injectRoute({ pattern:'/api/aviso', entrypoint:'./src/avisos-local/api/aviso.ts', prerender:false })
          injectRoute({ pattern:'/api/casos-aviso', entrypoint:'./src/avisos-local/api/casos-aviso.ts', prerender:false })
        },
      },
    }] : []),
  ],
  build: { inlineStylesheets: 'never' },
  vite: {
    plugins: [registroGtPlugin, registroEstaticoPlugin(), sinModulePreloadPlugin(), ...(editorial ? [editorial.plugin] : [])],
    server: { strictPort: true, watch: { ignored: ['**/.gt-local/**'] } },
    build: { assetsInlineLimit: 0, modulePreload: false },
    define: {
      'import.meta.env.GT_REVISION_INTEGRADA': JSON.stringify(integrada),
      'import.meta.env.GT_CLOUDFLARE': JSON.stringify(Boolean(publicacion)),
      'import.meta.env.GT_WORKERS_DEV': JSON.stringify(publicacion?.workersDev ?? false),
      'import.meta.env.GT_LOGOS_REVISION': JSON.stringify(logosRevision),
      'import.meta.env.BRECHAS_REVISION_LOCAL': JSON.stringify(Boolean(editorial)),
      'import.meta.env.GT_AVISOS_DEMO': JSON.stringify(avisosDemo),
      'import.meta.env.GT_AVISOS_PUBLICA': JSON.stringify(avisosDemo ? JSON.parse(process.env.GT_AVISOS_PUBLICA) : null),
      'import.meta.env.GT_AVISOS_OPERADOR': JSON.stringify(avisosDemo ? process.env.GT_AVISOS_OPERADOR : ''),
      // Reservado para la revisión de publicación. La compuerta de acceso sigue siendo local.
      'import.meta.env.GT_MCP_PUBLICO': JSON.stringify({ direccion: direcciones.mcpProduccion, validado: false }),
      'import.meta.env.GT_API_LIMITE': JSON.stringify(Number(process.env.GT_API_LIMITE ?? 120)),
      'import.meta.env.GT_MCP_LIMITE': JSON.stringify(Number(process.env.GT_MCP_LIMITE ?? 90)),
      'import.meta.env.GT_API_LOCAL': JSON.stringify(serviciosLocales && process.env.GT_API_LOCAL === '1'),
      'import.meta.env.GT_MCP_LOCAL': JSON.stringify(serviciosLocales && process.env.GT_MCP_LOCAL === '1'),
      'import.meta.env.BRECHAS_BUILD': JSON.stringify(Date.now().toString(36)),
      'import.meta.env.BRECHAS_TRANSICIONES_HASH': JSON.stringify(hash(codigoTransiciones)),
      'import.meta.env.BRECHAS_TEMA_HASH': JSON.stringify(hash(codigoTema)),
    },
  },
})
