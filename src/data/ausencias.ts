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
export const etiqueta = (clave: string) => etapas[clave] ?? clave.replaceAll('-', ' ')

export function actuales<T extends { eje: string; desde?: string; hasta?: string; fechaVerificacion?: string }>(
  filas: T[], corte: string,
) {
  return filas.filter(f => (!f.desde || f.desde <= corte) && (!f.hasta || f.hasta >= corte))
    .sort((a, b) => (b.fechaVerificacion ?? '').localeCompare(a.fechaVerificacion ?? ''))
}
