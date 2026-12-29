import { territorio } from './territorio.ts'
export const riesgos = ['Muy alto', 'Alto', 'Medio', 'Bajo', 'Sin evaluar', 'No aplica'] as const
export type Riesgo = (typeof riesgos)[number]

/** Columnas de la empresa que deciden sus etiquetas. */
export interface Distintivos {
  /** Sociedad del IBEX 35: la propia empresa o su matriz. */
  ibex35: string | null
  /** 1 si factura más de 1.000 millones de euros al año. */
  gran_empresa: number
  /** Empresa pública, organismo público o null si es privada. */
  publica: 'empresa' | 'organismo' | null
  /** Administración con menos de la mitad del capital, como «SEPI, 10 %». */
  participacion_publica: string | null
}
export interface Resumen extends Distintivos {
  slug?: string
  empresa: string
  nombre: string
  fecha: string
  riesgo: Riesgo
  resumen: string
  titulo: string
  datos: string
  /** Día en que hay que volver a mirar el caso, o null si el alcance está claro. */
  revisar: string | null
}
export interface Brecha extends Resumen {
  hechos: string
  respuesta: string
  consejo: string
  revision: string
  fuentes: [string, string][]
}
export interface Sancion {
  empresa: string
  fecha: string
  autoridad: string
  /** Una resolución es un procedimiento cuyo resultado no recoge la ficha. */
  tipo: 'multa' | 'infraccion' | 'apercibimiento' | 'resolucion'
  /** Multa fijada, en euros, o null si no consta. */
  importe: number | null
  /** Lo que se pagó con las reducciones, si consta. */
  pagado: number | null
  nota: string | null
  expediente: string | null
  url: string | null
}
export interface Empresa extends Distintivos {
  id: string
  nombre: string
  brechas: number
  ultima: string
}

/** Casos que destaca la portada: los de mayor riesgo entre los más recientes. */
export const graves = { riesgos: ['Muy alto', 'Alto'], dias: 30, cantidad: 4 } as const

export const slug = (b: Pick<Resumen, 'empresa' | 'fecha' | 'slug'>) => b.slug ?? (b.empresa + '-' + b.fecha)
const logosRevision: readonly string[] = import.meta.env.GT_LOGOS_REVISION
export const original = (id: string) => logosRevision?.includes(id)
  ? '/src/logos-revision/' + id + '.png'
  : '/entidad.svg' + (id ? '#' + encodeURIComponent(id) : '')
export const miniatura = (id: string) => original(id)
// Crear un formateador cuesta más que usarlo, y cada lista escribe cientos de fechas.
const formato = (month: 'short' | 'long') =>
  new Intl.DateTimeFormat(territorio.idioma, { timeZone: 'UTC', day: 'numeric', month, year: 'numeric' })
// PURE los deja fuera del JavaScript del buscador, que no escribe fechas.
const largo = /* @__PURE__ */ formato('long')
const corto = /* @__PURE__ */ formato('short')
export const fecha = (iso: string, corta = false) => (corta ? corto : largo).format(new Date(iso))
