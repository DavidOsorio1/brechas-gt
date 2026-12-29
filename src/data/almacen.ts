import { brechas as casos, empresas } from 'virtual:registro-estatico'
import registro from 'virtual:registro-gt'
import { env } from 'cloudflare:workers'
import { proyectarRevision } from '../../gt/proyeccion.mjs'
import { registroPresentacion } from '../../gt/presentacion.mjs'
import { contar, type Recuento } from './filtros'
import { type Brecha, type Distintivos, type Empresa, type Resumen, type Riesgo } from './registro'

// Cada compilación contiene una proyección pública de un lote. Se construyen
// en memoria el índice para listas y los detalles con sus fuentes.
export interface Entidad extends Distintivos {
  id: string
  nombre: string
  sector: string
}

export interface Entrada extends Resumen {
  revision: string
  categorias: string[]
  confirmacion: string
  slug: string
  fechaMs: number
}

export interface Detalle {
  hechos: string
  respuesta: string
  consejo: string
  fuentes: [string, string][]
}

export interface Indice {
  version: string
  /** De la más reciente a la más antigua (mismo día: primero la última añadida). */
  brechas: Entrada[]
  entidades: Map<string, Entidad>
  porSlug: Map<string, Entrada>
  porEmpresa: Map<string, Entrada[]>
  totales: Recuento & { revision: string }
  // Vistas derivadas perezosas: solo se construyen si el isolate sirve una ruta que las necesita.
  porSector: () => Map<string, Entrada[]>
  porAnio: () => Map<string, Entrada[]>
  reiteradas: () => Set<string>
  empresasOrdenadas: () => Empresa[]
  anios: () => string[]
  sectores: () => string[]
  porRevision: () => Entrada[]
}

export interface Detalles {
  version: string
  porSlug: Map<string, Detalle>
}

type FilaEntidad = [
  id: string,
  nombre: string,
  sector: string,
  ibex35: string | null,
  gran_empresa: number,
  publica: 'empresa' | 'organismo' | null,
  participacion_publica: string | null,
]
type FilaIndice = [
  empresa: string,
  fecha: string,
  riesgo: Riesgo,
  resumen: string,
  titulo: string,
  datos: string,
  revision: string,
  revisar: string | null,
  id: string,
  categorias: string[],
  confirmacion: string,
]
type FilaDetalle = [id: string, hechos: string, respuesta: string, consejo: string]
type FilaFuente = [id: string, titulo: string, url: string]

interface CopiaIndice {
  v: string
  e: FilaEntidad[]
  b: FilaIndice[]
}

interface CopiaDetalle {
  v: string
  b: FilaDetalle[]
  f: FilaFuente[]
}

function construirIndice(copia: CopiaIndice): Indice {
  const entidades = new Map<string, Entidad>()
  for (const [id, nombre, sector, ibex35, gran_empresa, publica, participacion_publica] of copia.e)
    entidades.set(id, { id, nombre, sector, ibex35, gran_empresa, publica, participacion_publica })

  const alfabetico = new Intl.Collator('es-GT').compare
  const brechas: Entrada[] = new Array(copia.b.length)
  const porSlug = new Map<string, Entrada>()
  const porEmpresa = new Map<string, Entrada[]>()
  let ultimaRevision = ''

  for (let i = 0; i < copia.b.length; i++) {
    const [empresa, fecha, riesgo, resumen, titulo, datos, revision, revisar, id, categorias, confirmacion] = copia.b[i]
    const entidad = entidades.get(empresa)!
    const entrada: Entrada = {
      empresa,
      nombre: entidad.nombre,
      ibex35: entidad.ibex35,
      gran_empresa: entidad.gran_empresa,
      publica: entidad.publica,
      participacion_publica: entidad.participacion_publica,
      fecha,
      riesgo,
      resumen,
      titulo,
      datos,
      revision,
      revisar,
      slug: id,
      categorias,
      confirmacion,
      fechaMs: Date.parse(fecha),
    }
    brechas[i] = entrada
    porSlug.set(id, entrada)
    if (revision > ultimaRevision) ultimaRevision = revision

    let listaEmpresa = porEmpresa.get(empresa)
    if (!listaEmpresa) porEmpresa.set(empresa, (listaEmpresa = []))
    listaEmpresa.push(entrada)
  }

  let cacheSector: Map<string, Entrada[]> | undefined
  let cacheAnio: Map<string, Entrada[]> | undefined
  let cacheReiteradas: Set<string> | undefined
  let cacheEmpresas: Empresa[] | undefined
  let cacheAnios: string[] | undefined
  let cacheSectores: string[] | undefined
  let cacheRevision: Entrada[] | undefined

  const porAnio = () => {
    if (!cacheAnio) {
      cacheAnio = new Map()
      for (const b of brechas) {
        const anio = b.fecha.slice(0, 4)
        let lista = cacheAnio.get(anio)
        if (!lista) cacheAnio.set(anio, (lista = []))
        lista.push(b)
      }
    }
    return cacheAnio
  }

  return {
    version: copia.v,
    brechas,
    entidades,
    porSlug,
    porEmpresa,
    totales: { ...contar(brechas), revision: ultimaRevision },
    porSector: () => {
      if (!cacheSector) {
        cacheSector = new Map()
        for (const b of brechas) {
          const sector = entidades.get(b.empresa)!.sector
          let lista = cacheSector.get(sector)
          if (!lista) cacheSector.set(sector, (lista = []))
          lista.push(b)
        }
      }
      return cacheSector
    },
    porAnio,
    reiteradas: () => {
      if (!cacheReiteradas) {
        cacheReiteradas = new Set()
        for (const [id, casos] of porEmpresa) if (casos.length > 1) cacheReiteradas.add(id)
      }
      return cacheReiteradas
    },
    empresasOrdenadas: () => {
      if (!cacheEmpresas) {
        cacheEmpresas = []
        for (const [id, casos] of porEmpresa) {
          const { nombre, ibex35, gran_empresa, publica, participacion_publica } = entidades.get(id)!
          cacheEmpresas.push({
            id,
            nombre,
            ibex35,
            gran_empresa,
            publica,
            participacion_publica,
            brechas: casos.length,
            ultima: casos[0].fecha,
          })
        }
        cacheEmpresas.sort((a, b) => alfabetico(a.nombre, b.nombre))
      }
      return cacheEmpresas
    },
    anios: () => (cacheAnios ??= [...porAnio().keys()]),
    sectores: () =>
      (cacheSectores ??= [
        ...new Set([...porEmpresa.keys()].map((id) => entidades.get(id)!.sector)),
      ].sort(alfabetico)),
    porRevision: () =>
      (cacheRevision ??= brechas.toSorted((a, b) =>
        a.revision < b.revision ? 1 : a.revision > b.revision ? -1 : 0,
      )),
  }
}

function construirDetalles(copia: CopiaDetalle): Detalles {
  const fuentes = new Map<string, [string, string][]>()
  for (const [id, titulo, url] of copia.f) {
    let lista = fuentes.get(id)
    if (!lista) fuentes.set(id, (lista = []))
    lista.push([titulo, url])
  }
  const porSlug = new Map<string, Detalle>()
  for (const [id, hechos, respuesta, consejo] of copia.b)
    porSlug.set(id, { hechos, respuesta, consejo, fuentes: fuentes.get(id) ?? [] })
  return { version: copia.v, porSlug }
}


const versionLote = registro.lote.version
let indice: Indice | undefined
let detalles: Detalles | undefined
let lectura: Promise<ReturnType<typeof registroPresentacion>> | undefined

async function leerD1() {
  const lote = registro.lote.id
  const [cabecera, seleccion] = await env.DB.batch([
    env.DB.prepare("SELECT huella FROM lote WHERE id=? AND modo='gt-publicable'").bind(lote),
    env.DB.prepare(`SELECT r.id, r.tipo, v.numero, v.datos FROM seleccion s
      JOIN revision v ON v.id=s.id AND v.numero=s.numero JOIN registro r ON r.id=v.id
      WHERE s.lote=? AND r.tipo IN ('brecha','entidad','sector','categoria','fuente')
        AND v.estado IN ('aprobado','publicado','rectificado','restaurado')
      ORDER BY r.id`).bind(lote),
  ])
  const vista = { ...registro, brecha: [], entidad: [], sector: [], categoria: [], fuente: [] }
  type Conjunto = 'brecha' | 'entidad' | 'sector' | 'categoria' | 'fuente'
  type Fila = { id: string; tipo: Conjunto; numero: number; datos: string }
  if ((cabecera.results[0] as { huella?: string } | undefined)?.huella !== versionLote) {
    throw Error('D1 no contiene el lote aprobado.')
  }
  for (const fila of (seleccion.results as Fila[]).sort((a, b) => a.id.localeCompare(b.id))) {
    const proyectada = proyectarRevision({ ...fila, datos: JSON.parse(fila.datos) })
    ;(vista[fila.tipo] as unknown[]).push(proyectada)
  }
  // Las páginas prerenderizadas y el índice dinámico deben salir de la misma selección aprobada.
  for (const tipo of ['brecha','entidad','sector','categoria','fuente'] as const) {
    if (JSON.stringify(vista[tipo]) !== JSON.stringify(registro[tipo])) {
      throw Error('D1 no coincide con la proyección aprobada: ' + tipo)
    }
  }
  return registroPresentacion(vista)
}

function datosCloudflare() {
  lectura ??= leerD1().catch(error => {
    lectura = undefined
    throw error
  })
  return lectura
}

export async function version() {
  if (import.meta.env.GT_CLOUDFLARE) await datosCloudflare()
  return versionLote
}

export async function leerIndice(): Promise<Indice> {
  if (!indice && import.meta.env.GT_CLOUDFLARE) {
    const { empresas, brechas } = await datosCloudflare()
    indice = construirIndice({
      v: versionLote,
      e: empresas.map(e => [e.id, e.nombre, e.sector, e.ibex35, e.gran_empresa, e.publica as 'organismo' | null, e.participacion_publica]),
      b: brechas.map(b => [b.empresa, b.fecha, b.riesgo as Riesgo, b.resumen, b.titulo, b.datos, b.revision, b.revisar, b.id, b.categorias, b.confirmacion]),
    })
  }
  return indice ??= construirIndice({
    v: versionLote,
    e: empresas.map(e => [e.id, e.nombre, e.sector, e.ibex35, e.gran_empresa, e.publica, e.participacion_publica]),
    b: casos.map(b => [b.empresa, b.fecha, b.riesgo, b.resumen, b.titulo, b.datos, b.revision, b.revisar, b.slug, b.categorias, b.confirmacion]),
  })
}

export async function leerDetalles(): Promise<Detalles> {
  if (!detalles && import.meta.env.GT_CLOUDFLARE) {
    const { brechas, fuentes } = await datosCloudflare()
    detalles = construirDetalles({
      v: versionLote, b: brechas.map(b => [b.id, b.hechos, b.respuesta, b.consejo]),
      f: fuentes.map(f => [f.id, f.titulo, f.url]),
    })
  }
  return detalles ??= construirDetalles({
    v: versionLote,
    b: casos.map(b => [b.slug, b.hechos, b.respuesta, b.consejo]),
    f: casos.flatMap(b => b.fuentes.map<FilaFuente>(([titulo, url]) => [b.slug, titulo, url])),
  })
}

export function completarBrecha(entrada: Entrada, detalle: Detalle): Brecha {
  return { ...entrada, ...detalle }
}
