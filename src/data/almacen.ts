import { brechas as casos, empresas } from 'virtual:registro-estatico'
import registro from 'virtual:registro-gt'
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

export async function version() {
  return versionLote
}

export async function leerIndice(): Promise<Indice> {
  return indice ??= construirIndice({
    v: versionLote,
    e: empresas.map(e => [e.id, e.nombre, e.sector, e.ibex35, e.gran_empresa, e.publica, e.participacion_publica]),
    b: casos.map(b => [b.empresa, b.fecha, b.riesgo, b.resumen, b.titulo, b.datos, b.revision, b.revisar, b.slug, b.categorias, b.confirmacion]),
  })
}

export async function leerDetalles(): Promise<Detalles> {
  return detalles ??= construirDetalles({
    v: versionLote,
    b: casos.map(b => [b.slug, b.hechos, b.respuesta, b.consejo]),
    f: casos.flatMap(b => b.fuentes.map<FilaFuente>(([titulo, url]) => [b.slug, titulo, url])),
  })
}

export function completarBrecha(entrada: Entrada, detalle: Detalle): Brecha {
  return { ...entrada, ...detalle }
}
