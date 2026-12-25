import type { APIRoute } from 'astro'
import { acceso, seguridad as headers, maxBytes as maxBytesCuerpo } from '../data/acceso-gt'
import { ArgumentoInvalido } from '../data/api-gt'
import { buscar, herramientas } from '../data/mcp'

export const prerender = false

// Servidor MCP sin sesiones para todas las versiones del protocolo. Desde la 2026-07-28, cada petición
// declara su versión en `_meta` y la repite en las cabeceras. En las anteriores se acuerda con `initialize`.
const actual = '2026-07-28'
const anteriores = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05']
const servidor = { name: 'brechas-gt', title: 'Brechas Guatemala', version: '1.0.0' }
const capacidades = { tools: {} }
const campo = (nombre: string) => 'io.modelcontextprotocol/' + nombre
const completoActual = { resultType: 'complete', _meta: { [campo('serverInfo')]: servidor } }
const cacheableActual = { ...completoActual, ttlMs: 3_600_000, cacheScope: 'public' }
const descubrirActual = { ...cacheableActual, supportedVersions: [actual], capabilities: capacidades }
const listaActual = { ...cacheableActual, tools: herramientas }
const listaAnterior = { tools: herramientas }
/** Error del protocolo, con su código JSON-RPC y su estado HTTP. */
class Fallo extends Error {
  constructor(
    readonly code: number,
    message: string,
    readonly status = 200,
    readonly data?: object,
  ) {
    super(message)
  }
}

async function llamar(params: { name?: unknown; arguments?: unknown } | undefined, site: URL) {
  if (typeof params?.name !== 'string' || !herramientas.some(h => h.name === params.name))
    throw new Fallo(-32602, 'Herramienta desconocida')
  try {
    const datos = buscar(params.name, params.arguments === undefined ? {} : params.arguments, site)
    return { structuredContent: datos, content: [{ type: 'text', text: JSON.stringify(datos) }] }
  } catch (motivo) {
    const text = motivo instanceof ArgumentoInvalido ? motivo.message : 'El registro no está disponible.'
    return { isError: true, content: [{ type: 'text', text }] }
  }
}

const decodificador = new TextDecoder()

/** Valor de una cabecera. Los que no caben en ASCII llegan como =?base64?…?= */
function cabecera(request: Request, nombre: string) {
  const valor = request.headers.get(nombre)
  const base64 = valor?.match(/^=\?base64\?(.*)\?=$/)?.[1]
  if (base64 === undefined) return valor
  try {
    return decodificador.decode(Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)))
  } catch {
    return null
  }
}

async function responderActual(method: string, params: any, request: Request, site: URL) {
  const version = params?._meta?.[campo('protocolVersion')]
  const cliente = params?._meta?.[campo('clientCapabilities')]
  const coincide = (nombre: string, valor: unknown) => {
    if (cabecera(request, nombre) !== valor)
      throw new Fallo(-32020, `Cabecera incompatible: ${nombre} must match the request body`, 400)
  }
  if (typeof version !== 'string')
    throw new Fallo(-32602, `Missing _meta field: ${campo('protocolVersion')}`, 400)
  coincide('MCP-Protocol-Version', version)
  if (version !== actual)
    throw new Fallo(-32022, 'Versión de protocolo no admitida', 400, {
      supported: [actual],
      requested: version,
    })
  if (typeof cliente !== 'object' || cliente === null)
    throw new Fallo(-32602, `Missing _meta field: ${campo('clientCapabilities')}`, 400)
  coincide('Mcp-Method', method)
  if (method === 'tools/call') coincide('Mcp-Name', params.name ?? null)

  if (method === 'server/discover') return descubrirActual
  if (method === 'tools/list') return listaActual
  if (method === 'tools/call') return { ...completoActual, ...(await llamar(params, site)) }
  throw new Fallo(-32601, 'Método no admitido', 404)
}

async function responderAnterior(method: string, params: any, request: Request, site: URL) {
  if (method === 'initialize') {
    const pedida = params?.protocolVersion
    return {
      protocolVersion: anteriores.includes(pedida) ? pedida : anteriores[0],
      capabilities: capacidades,
      serverInfo: servidor,
    }
  }
  const version = request.headers.get('mcp-protocol-version')
  if (version && !anteriores.includes(version))
    throw new Fallo(
      -32600,
      `Versión de protocolo no admitida. Supported: ${[actual, ...anteriores].join(', ')}`,
      400,
    )
  if (method === 'ping') return {}
  if (method === 'tools/list') return listaAnterior
  if (method === 'tools/call') return llamar(params, site)
  throw new Fallo(-32601, 'Método no admitido')
}

/** Respuesta a un mensaje, o undefined si es una notificación o una respuesta, que no la esperan. */
async function atender(mensaje: any, request: Request, site: URL) {
  const { jsonrpc, id, method, params } = mensaje ?? {}
  const conId = typeof id === 'string' || typeof id === 'number'
  try {
    const esRespuesta = mensaje?.result !== undefined || mensaje?.error !== undefined
    if (jsonrpc !== '2.0' || (typeof method !== 'string' && !esRespuesta))
      throw new Fallo(-32600, 'Mensaje JSON-RPC inválido', 400)
    if (id === undefined || esRespuesta) return
    if (!conId) throw new Fallo(-32600, 'Identificador de solicitud inválido', 400)
    const declara = params?._meta?.[campo('protocolVersion')] !== undefined
    const usaActual = request.headers.get('mcp-protocol-version') === actual && method !== 'initialize'
    const responder = declara || usaActual ? responderActual : responderAnterior
    const result = await responder(method, params, request, site)
    return { status: 200, cuerpo: { jsonrpc: '2.0', id, result } }
  } catch (motivo) {
    if (!(motivo instanceof Fallo)) return { status:500, cuerpo:{ jsonrpc:'2.0', id:conId ? id : null, error:{code:-32603,message:'Consulta no disponible'} } }
    const { status, code, message, data } = motivo
    return { status, cuerpo: { jsonrpc: '2.0', id: conId ? id : null, error: { code, message, data } } }
  }
}

/** Lee el cuerpo JSON con límite real de bytes aunque llegue como Transfer-Encoding: chunked. */
async function leerJsonLimitado(request: Request, limite: number) {
  const lector = request.body?.getReader()
  if (!lector) throw new SyntaxError('Empty body')
  const trozos: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await lector.read()
      if (done) break
      total += value.byteLength
      if (total > limite) {
        await lector.cancel()
        throw new Fallo(413, 'Solicitud demasiado grande', 413)
      }
      trozos.push(value)
    }
  } finally {
    lector.releaseLock()
  }
  const bytes = new Uint8Array(total)
  let offset = 0
  for (const t of trozos) {
    bytes.set(t, offset)
    offset += t.byteLength
  }
  return JSON.parse(decodificador.decode(bytes))
}

export const ALL: APIRoute = async ({ request, site }) => {
  const bloqueo = acceso(request, site!, 'mcp')
  if (bloqueo) return new Response(null, {status:bloqueo, headers:bloqueo===429 ? {...headers,'Retry-After':'60'} : headers})
  if (request.method !== 'POST')
    return new Response(null, { status: 405, headers: { ...headers, Allow: 'POST' } })
  const rechazar = (status: number, code: number, message: string) =>
    Response.json({ jsonrpc: '2.0', id: null, error: { code, message } }, { status, headers })
  if (Number(request.headers.get('content-length')) > maxBytesCuerpo)
    return rechazar(413, -32600, 'Solicitud demasiado grande')
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? ''))
    return rechazar(415, -32600, 'Envía application/json')
  const accept = request.headers.get('accept')
  if (accept && !accept.includes('application/json') && !accept.includes('*/*'))
    return rechazar(406, -32600, 'El transporte local devuelve application/json')
  let mensaje
  try {
    mensaje = await leerJsonLimitado(request, maxBytesCuerpo)
  } catch (motivo) {
    if (motivo instanceof Fallo && motivo.status === 413)
      return rechazar(413, -32600, 'Solicitud demasiado grande')
    return rechazar(400, -32700, 'JSON inválido')
  }

  if (Array.isArray(mensaje)) {
    // Los lotes solo existen hasta la versión 2025-03-26, que aún no enviaba la cabecera.
    const version = request.headers.get('mcp-protocol-version')
    if ((version && version > '2025-03-26') || !mensaje.length || mensaje.length > 10)
      return rechazar(400, -32600, 'Envía un solo mensaje por solicitud')
    const resultados = await Promise.all(mensaje.map((uno) => atender(uno, request, site!)))
    const respuestas = resultados.flatMap((respuesta) => (respuesta ? [respuesta.cuerpo] : []))
    return respuestas.length
      ? Response.json(respuestas, { headers })
      : new Response(null, { status: 202, headers })
  }
  const respuesta = await atender(mensaje, request, site!)
  return respuesta
    ? Response.json(respuesta.cuerpo, { status: respuesta.status, headers })
    : new Response(null, { status: 202, headers })
}
