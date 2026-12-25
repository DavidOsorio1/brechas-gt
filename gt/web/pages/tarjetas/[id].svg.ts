import type { APIRoute } from 'astro'
import registro from 'virtual:registro-gt'
import { tarjetaSocial } from '../../../salidas.mjs'

export const getStaticPaths = () => registro.brecha.map((caso) => ({ params: { id: caso.id } }))

export const GET: APIRoute = ({ params }) => {
  const svg = tarjetaSocial(registro, params.id)
  return svg ? new Response(svg, { headers: { 'Content-Type': 'image/svg+xml; charset=utf-8' } }) : new Response(null, { status: 404 })
}
