import type { RegistroPublico } from './proyeccion'

interface Entrada {
  id: string
  entidad?: string
  titulo?: string
  resumen?: string
  fechaPublicacion?: string | null
  categorias?: string[]
  confirmacion?: string
}
interface Entidad { id: string; nombre?: string; sector?: string; clase?: string }

type Registro<T extends Entrada> = { brecha: T[]; entidad: Entidad[] }
type Filtros = Partial<Record<typeof filtrosPublicos[number] | 'entidad' | 'desde' | 'hasta', string>>

export const filtrosPublicos: readonly ['busqueda','anio','sector','clase','categoria','confirmacion']
export function consultarBrechas<T extends Entrada>(registro: Registro<T>, filtros?: Filtros): T[]
export function estadisticas(registro: Registro<Entrada> & { lote: { id: string; version: string; fechaCorte: string } }, filtros?: Filtros):
  { lote: string; version: string; fechaCorte: string; casos: number; entidades: number; desde: string | null; hasta: string | null;
    exposiciones: number; alcancePendiente: number; porRiesgo: [string, number][] }

export function consultarTema(registro: RegistroPublico, id: string, fechaCorte?: string): {
  tema: RegistroPublico['tema'][number]
  instrumentos: RegistroPublico['instrumento']
  hitos: RegistroPublico['hito']
  componentes: RegistroPublico['componente']
  evaluaciones: RegistroPublico['evaluacion']
  indicadores: { iniciativas: number; primeraIniciativa: string | null; anosCalendarioDesdePrimera: number | null; ultimaActuacion: RegistroPublico['hito'][number] | null; diasDesdeUltimaActuacion: number | null }
} | undefined
