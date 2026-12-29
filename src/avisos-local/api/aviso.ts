import type { APIRoute } from 'astro'
import { env } from 'cloudflare:workers'
import { esGuion, permitir } from '../../data/abuso'
import { leerCuerpo } from '../../data/cuerpo'
import { esPersona } from '../../data/turnstile'

export const prerender = false

function response(status: number) {
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  if (status === 405) headers.set('Allow', 'POST')
  if (status === 429) headers.set('Retry-After', '60')
  return new Response(null, { status, headers })
}
export const ALL: APIRoute = async ({ request, url, site }) => {
  const demo = import.meta.env.GT_AVISOS_DEMO && url.origin === site?.origin && url.hostname === '127.0.0.1'
  if (!demo) return response(404)
  const { AVISOS, TURNSTILE } = env
  if (request.method !== 'POST') return response(405)
  if (esGuion(request)) return response(403)
  if (request.headers.get('origin') !== url.origin) return response(403)
  if (request.headers.get('content-type') !== 'application/octet-stream') return response(415)
  // 384 bytes of wrapped key + 12 of IV + 16 of tag + 20–9000 of UTF-8.
  const size = Number(request.headers.get('content-length'))
  if (!Number.isInteger(size) || size < 432 || size > 10000) return response(413)
  const codigo = request.headers.get('x-turnstile')
  if (!codigo || codigo.length > 2048) return response(403)
  try {
    if (!(await permitir(request, 'aviso', 40, prefijoAvisos()))) return response(429)
    const data = await leerCuerpo(request, size)
    if (!data) return response(413)
    if (data.byteLength !== size) return response(400)
    const persona = demo ? codigo === 'p06e-local' : await esPersona(codigo, url.hostname, TURNSTILE)
    if (!persona) return response(403)
    // El cifrado da un resultado distinto cada vez: dos paquetes iguales son el mismo envío repetido.
    const nombre = prefijoAvisos() + new Uint8Array(await crypto.subtle.digest('SHA-256', data)).toHex()
    if ((await AVISOS.get(nombre)) !== null) return response(409)
    await AVISOS.put(nombre, data.toBase64(), {
      expirationTtl: 30 * 86400,
    })
    return response(201)
  } catch {
    return response(503)
  }
}

function prefijoAvisos() {
  return 'aviso-gt-' + (import.meta.env.GT_AVISOS_PUBLICA as JsonWebKey).n!.slice(0, 32) + '-'
}

export const GET: APIRoute = async ({ request, url, site }) => {
  if (!import.meta.env.GT_AVISOS_DEMO || url.origin !== site?.origin || url.hostname !== '127.0.0.1' ||
      request.headers.get('authorization') !== 'Bearer ' + import.meta.env.GT_AVISOS_OPERADOR) return response(404)
  const { AVISOS } = env
  const prefijo = prefijoAvisos()
  const id = url.searchParams.get('id')
  if (id) {
    if (!id.startsWith(prefijo) || !/^[a-f0-9]{64}$/.test(id.slice(prefijo.length))) return response(404)
    const cifrado = await AVISOS.get(id)
    return cifrado === null ? response(404) : Response.json({ cifrado }, { headers: { 'Cache-Control': 'no-store' } })
  }
  const pagina = await AVISOS.list({ prefix: prefijo, cursor: url.searchParams.get('cursor') ?? undefined })
  return Response.json(pagina, { headers: { 'Cache-Control': 'no-store' } })
}
