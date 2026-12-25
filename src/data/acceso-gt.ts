export const habilitado = (servicio: 'api' | 'mcp') => import.meta.env.DEV &&
  (servicio === 'api' ? import.meta.env.GT_API_LOCAL : import.meta.env.GT_MCP_LOCAL)

export const seguridad = { 'Cache-Control':'no-store', 'X-Content-Type-Options':'nosniff' }
export const maxBytes = 16_384
export const limites = { api: Number(import.meta.env.GT_API_LIMITE), mcp: Number(import.meta.env.GT_MCP_LIMITE) }
const ventanas = new Map<string,{ inicio:number; usadas:number }>()

export function acceso(request: Request, site: URL, servicio: 'api' | 'mcp') {
  if (!habilitado(servicio)) return 404
  const actual = new URL(request.url)
  const origin = request.headers.get('origin')
  if (actual.origin !== site.origin || origin !== null && origin !== site.origin ||
      request.headers.get('sec-fetch-site') === 'cross-site') return 403
  const ahora = Date.now()
  let ventana = ventanas.get(servicio)
  if (!ventana || ahora - ventana.inicio >= 60_000) {
    ventana = {inicio:ahora,usadas:0}
    ventanas.set(servicio,ventana)
  }
  return ++ventana.usadas > limites[servicio] ? 429 : undefined
}
