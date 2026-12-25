import type { APIRoute } from 'astro'
import { operaciones, validar, consultar, ArgumentoInvalido } from '../../../data/api-gt'
import { acceso, seguridad } from '../../../data/acceso-gt'
import { especificacion } from '../../../data/openapi-gt'
export const prerender = false

export const ALL: APIRoute = ({request,url,params,site}) => {
  const error = (status:number, mensaje:string, extra?:HeadersInit) =>
    Response.json({error:{codigo:status,mensaje}},{status,headers:{...seguridad,...extra}})
  const bloqueo = acceso(request,site!,'api')
  if (bloqueo) return error(bloqueo, bloqueo===429 ? 'Espera un minuto.' : 'Consulta no disponible.',bloqueo===429 ? {'Retry-After':'60'} : undefined)
  if (request.method !== 'GET') return error(405,'Usa GET.',{Allow:'GET'})
  try {
    if (url.search.length > 2048) throw new ArgumentoInvalido('Consulta demasiado larga.')
    const ruta = (params.ruta ?? '').replace(/\/$/,'')
    if (ruta === 'openapi.json' && !url.search) return Response.json(especificacion(site!),{headers:seguridad})
    const segmentos = ruta.split('/')
    const op = operaciones.find(o => {
      const patron = o.ruta.split('/')
      return patron.length === segmentos.length && patron.every((p,i) => p === '{id}' || p === segmentos[i])
    })
    if (!op) return error(404,'Ruta inexistente.')
    const argumentos = Object.create(null)
    if (op.ruta.includes('{id}')) argumentos.id = segmentos[1]
    for (const [k,v] of url.searchParams) {
      if (Object.hasOwn(argumentos,k)) throw new ArgumentoInvalido('Parámetro repetido.')
      argumentos[k] = v
    }
    return Response.json(consultar(op,validar(op,argumentos,true),site!),{headers:seguridad})
  } catch (e) {
    return e instanceof ArgumentoInvalido ? error(e.status,e.message) : error(500,'La consulta no está disponible.')
  }
}
