import type { RegistroPublico } from '../../gt/proyeccion'
import { consultarTema } from '../../gt/consultas.mjs'
import { territorio } from './territorio'

export interface ConfigAusencias {
  pais: string
  temas: { ruta: string; id: string; titulo: string; resumen: string }[]
}

export const ausenciasGt: ConfigAusencias = {
  pais: territorio.pais,
  temas: [
    { ruta: 'proteccion-de-datos', id: 'hist-proteccion-datos', titulo: 'Protección de datos personales',
      resumen: 'Cómo se han discutido las reglas para el uso y la protección de nuestros datos.' },
    { ruta: 'ciberseguridad', id: 'hist-ciberseguridad', titulo: 'Ciberseguridad',
      resumen: 'Qué medidas y capacidades se han planteado para afrontar incidentes digitales.' },
  ],
}

export const temasDisponibles = (registro: RegistroPublico, config = ausenciasGt) => [
  ...config.temas,
  ...registro.tema.filter(t => !config.temas.some(c => c.id === t.id))
    .map(t => ({ ruta: t.id, id: t.id, titulo: t.titulo, resumen: t.resumen })),
]
export const consultarAusencia = (registro: RegistroPublico, id: string) => consultarTema(registro, id)

const etapas: Record<string, string> = {
  recepcion: 'Presentación', pleno: 'Conocimiento del pleno', remision: 'Remisión', dictamen: 'Dictamen',
  'registro-dictamen': 'Registro de dictamen', 'primer-debate': 'Primera lectura',
  'segundo-debate': 'Segunda lectura', 'tercer-debate': 'Tercera lectura', aprobacion: 'Aprobación',
  publicacion: 'Publicación', vigencia: 'Vigencia', suspension: 'Suspensión',
  reglamento: 'Reglamentación', implementacion: 'Implementación', resolucion: 'Resolución',
  'vigencia-prevista': 'Vigencia prevista', 'debate-unico': 'Debate único',
}
const estados: Record<string, string> = {
  'en-discusion': 'En discusión', 'implementacion-parcial': 'Implementación parcial',
  'suspension-reportada': 'Suspensión provisional reportada', 'sin-verificar': 'Sin confirmar',
  'creado-juridicamente': 'Creado jurídicamente', 'archivado-sin-efecto': 'Archivado sin entrar en vigor',
  'aprobado-sin-vigencia': 'Aprobado con entrada en vigor pendiente', previsto: 'Previsto',
  consulta: 'Seguimiento', otro: 'Anuncio', antecedente: 'Antecedente',
}
export const etiqueta = (clave: string) => etapas[clave] ?? estados[clave] ?? clave.replaceAll('-', ' ')

export function actuales<T extends { eje: string; desde?: string; hasta?: string; fechaVerificacion?: string }>(
  filas: T[], corte: string,
) {
  return filas.filter(f => (!f.desde || f.desde <= corte) && (!f.hasta || f.hasta >= corte))
    .sort((a, b) => (b.fechaVerificacion ?? '').localeCompare(a.fechaVerificacion ?? ''))
}

const tramites = new Set(['recepcion','pleno','remision','dictamen','registro-dictamen','primer-debate',
  'segundo-debate','tercer-debate','urgencia','debate-unico','aprobacion-articulos','redaccion-final',
  'aprobacion','objeciones','envio-ejecutivo','retroceso','archivo'])

export function fechasDocumentadas(hitos: RegistroPublico['hito'], corte: string) {
  const verificados = hitos.filter(h => h.certeza !== 'sin-verificar')
  const ultimo = (fechas: (string | undefined)[]) => fechas
    .filter((f): f is string => !!f && f <= corte).sort().at(-1)
  const formal = ultimo(verificados.filter(h => tramites.has(h.etapa)).map(h => h.fecha))
  const actividad = ultimo(verificados.filter(h => tramites.has(h.etapa) || h.actividadParlamentaria).map(h => h.fecha))
  // Fechas civiles de Guatemala. UTC se usa solo como aritmética de días de calendario.
  const dias = (desde?: string) => desde?.length === 10 && corte.length === 10
    ? (Date.parse(corte) - Date.parse(desde)) / 86_400_000 : undefined
  return {
    formal, actividad, diasFormal: dias(formal), diasActividad: dias(actividad),
    publicacion: ultimo(verificados.map(h => h.fechaPublicacion ?? (h.etapa === 'publicacion' ? h.fecha : undefined))),
  }
}

export function fechaCiudadana(valor?: string) {
  if (!valor) return 'Fecha sin documentar'
  if (valor.length === 4) return valor
  return new Intl.DateTimeFormat('es-GT', { timeZone:'UTC', month:'long', year:'numeric',
    ...(valor.length === 10 ? { day: 'numeric' as const } : {}) }).format(new Date(valor.length === 7 ? valor + '-01' : valor))
}

export const categoriasHito = ['Presentación','Dictamen','Debate y lecturas','Aprobación','Modificación','Suspensión o retroceso','Antecedentes']
export function categoriaHito(etapa: string) {
  if (['recepcion','pleno','remision'].includes(etapa)) return 0
  if (etapa.includes('dictamen')) return 1
  if (etapa.includes('debate') || etapa === 'urgencia' || etapa === 'consulta') return 2
  if (['aprobacion','aprobacion-articulos','redaccion-final','sancion','publicacion'].includes(etapa)) return 3
  if (['reforma','sustitucion','reglamento','implementacion'].includes(etapa)) return 4
  if (['suspension','retroceso','objeciones','veto','derogacion'].includes(etapa)) return 5
  return 6
}
