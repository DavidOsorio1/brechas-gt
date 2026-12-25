import { readFileSync } from 'node:fs'

export function leerDepositoAusencias() {
  const carpeta = new URL('../../CONTROL/P04-datos/', import.meta.url)
  const leer = nombre => JSON.parse(readFileSync(new URL(nombre, carpeta), 'utf8'))
  const inicial = leer('ausencias-borradores.json')
  const ampliacion = leer('ausencias-revisiones-p05b.json')
  if (inicial.jurisdiccion !== ampliacion.jurisdiccion) throw new Error('Jurisdicción incompatible')
  return { ...inicial, registros: [...inicial.registros, ...ampliacion.registros] }
}

export function revisionesRecientes(registros) {
  const recientes = new Map()
  for (const r of registros) if ((recientes.get(r.id)?.numero ?? 0) < r.numero) recientes.set(r.id, r)
  return [...recientes.values()]
}
