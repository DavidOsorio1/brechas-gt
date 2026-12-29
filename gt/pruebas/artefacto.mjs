import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { entradaLocal } from '../entorno.mjs'
import { materializar } from '../registro.mjs'
import { indicePublico } from '../salidas.mjs'

const { entrada, modo } = entradaLocal()
const registro = materializar(entrada, modo)
const worker = new URL('../../.cloudflare/output/v1/workers/default/', import.meta.url)
const carpeta = new URL('assets/', worker)
const files = readdirSync(worker, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
const paths = files.map((f) => join(f.parentPath, f.name).replaceAll('\\','/'))
const publicos = paths.filter(p => p.includes('/assets/'))
const raw = paths.filter(p => /\.(html|json|js|mjs|svg|xml|css)$/.test(p)).map(p => readFileSync(p, 'utf8')).join('\n')
assert.doesNotMatch(raw, /prueba-p06c-brecha|prueba-p06c-empresa|prueba-p06c-institucion|data-panel-editorial|seleccionar-pendientes|Aviso ficticio de recepción|data-modo-local|brechas-vista-local|MARCADOR-BORRADOR-PRIVADO|datos-personales-expuestos|proteger-cuentas-tras-brecha|hist-proteccion-datos|hist-ciberseguridad|suspensión provisional reportada|hist-h-|hist-f-|aviso@brechas\.es|challenges\.cloudflare\.com|\bIberdrola\b/)
assert(!publicos.some(p => /\/(revision-editorial|logos|medios|api|avisar|mcp|sanciones|plazos|proveedores|cve|datos\/brechas-aepd)(\/|\.)/.test(p)))
const indice = JSON.parse(readFileSync(new URL('datos/registro.json', carpeta), 'utf8'))
assert.deepEqual(indice, indicePublico(registro))
const compacto = JSON.parse(readFileSync(new URL('datos/indice.json', carpeta), 'utf8'))
assert.deepEqual(compacto.b.map((b) => b[7]).sort(), registro.brecha.map((b) => b.id).sort())
assert.equal(publicos.filter(p => /\/brecha\/[^/]+\/index\.html$/.test(p)).length, registro.brecha.length)
assert.equal(publicos.filter(p => /\/tarjetas\/[^/]+\.svg$/.test(p)).length, registro.brecha.length)
assert.equal(publicos.filter(p => /\/empresa\/[^/]+\/index\.html$/.test(p)).length, registro.entidad.length)
assert.equal(publicos.filter(p => /\/guias\/[^/]+\/index\.html$/.test(p)).length, registro.guia.length)
for (const caso of registro.brecha) {
  const html = readFileSync(new URL('brecha/' + caso.id + '/index.html', carpeta), 'utf8')
  assert(html.includes(registro.lote.version))
  assert(html.includes('Revisión ' + caso.revision))
  assert(html.includes('/empresa/' + caso.entidad + '/'))
}
console.log(JSON.stringify({ lote: registro.lote.id, version: registro.lote.version, archivos: publicos.length, casos: registro.brecha.length }))
