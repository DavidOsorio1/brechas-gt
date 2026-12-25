import type { APIRoute } from 'astro'
import registro from 'virtual:registro-gt'
import { serializarRss } from '../../gt/salidas.mjs'
export const GET: APIRoute = ({ site }) =>
  new Response(serializarRss(registro, site!.origin), { headers: { 'Content-Type': 'application/rss+xml; charset=utf-8' } })
