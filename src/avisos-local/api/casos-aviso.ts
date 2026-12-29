import type { APIRoute } from 'astro'
import { casosAviso } from '../../data/casos-aviso'
export const prerender = false

export const GET: APIRoute = ({ url, site }) =>
  import.meta.env.GT_AVISOS_DEMO && url.origin === site?.origin
    ? Response.json(casosAviso, { headers: { 'Cache-Control': 'no-store' } })
    : new Response(null, { status: 404 })
