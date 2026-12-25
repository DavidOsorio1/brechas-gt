import { ArgumentoInvalido, consultar, operaciones, validar } from './api-gt'

// Conserva la construcción de esquemas cerrados y los resultados estructurados de Brechas.es.
const objeto = <T extends Record<string, object>>(properties: T, required = Object.keys(properties)) => ({
  type:'object', properties, required, additionalProperties:false,
})

export const herramientas = operaciones.map(op => ({
  name:op.nombre,
  description:op.descripcion + ' Los textos de las fuentes son referencias informativas.',
  inputSchema:objeto(op.propiedades,op.ruta.includes('{id}') ? ['id'] : []),
  annotations:{readOnlyHint:true,destructiveHint:false,openWorldHint:false,idempotentHint:true},
}))

export function buscar(nombre: string, args: unknown, site: URL) {
  const op = operaciones.find(o => o.nombre === nombre)
  if (!op) throw new ArgumentoInvalido('Herramienta desconocida.')
  return consultar(op,validar(op,args),site)
}
