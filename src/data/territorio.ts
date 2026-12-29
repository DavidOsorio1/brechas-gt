export const territorio = {
  nombre: 'Brechas Guatemala',
  pais: 'Guatemala',
  idioma: 'es-GT',
  idiomaSocial: 'es_GT',
  zonaHoraria: 'America/Guatemala',
  moneda: 'GTQ',
  operador: 'Rojo y Azul Global, Educación y Desarrollo (RAGED)',
} as const

// Direcciones previstas para producción.
export const origenProduccion = 'https://brechasgt.com'
const rutaMcp = '/mcp'
export const direcciones = {
  origenProduccion,
  rutaMcp,
  mcpProduccion: new URL(rutaMcp, origenProduccion).href,
} as const
