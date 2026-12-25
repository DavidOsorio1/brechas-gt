import { utcMonth, utcYear } from 'd3-time'

export interface PeriodoTemporal {
  inicio: Date
  fin: Date
}

export function periodoTemporal(fecha?: string): PeriodoTemporal | undefined {
  if (!fecha) return
  const inicio = new Date(fecha.length === 4 ? fecha + '-01-01' : fecha.length === 7 ? fecha + '-01' : fecha)
  const fin = fecha.length === 4 ? utcYear.offset(inicio,1) : fecha.length === 7 ? utcMonth.offset(inicio,1) : inicio
  return { inicio, fin }
}

export function agruparPuntos<T>(puntos: T[], posicion: (punto: T) => number, separacion: number) {
  const grupos: T[][] = []
  for (const punto of puntos.toSorted((a,b) => posicion(a)-posicion(b))) {
    const grupo = grupos.at(-1)
    if (grupo && posicion(punto)-posicion(grupo[0]) < separacion) grupo.push(punto)
    else grupos.push([punto])
  }
  return grupos
}
