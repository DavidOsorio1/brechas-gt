export type CasoAviso = {
  id: string
  titulo: string
  entidad: string
  alias: string[]
  fecha?: string
  palabras: string[]
  ruta: string
  estado: 'publicado' | 'seguimiento'
}

const normalizar = (texto: string) => ' ' + texto.normalize('NFD').replace(/\p{M}/gu, '')
  .toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim() + ' '

export function coincidencias(texto: string, casos: CasoAviso[]) {
  const normal = normalizar(texto)
  const fechas = [...texto.matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)].map(([fecha]) => fecha)
  const contiene = (valor: string) => !!valor.trim() && normal.includes(normalizar(valor))
  return casos.flatMap(caso => {
    if (![caso.entidad, ...caso.alias].some(contiene)) return []
    const fecha = !!caso.fecha && fechas.includes(caso.fecha)
    if (fechas.length && !fecha) return []
    const termino = caso.palabras.some(contiene)
    return fecha || termino ? [{ caso, probable: fecha && termino }] : []
  })
}
