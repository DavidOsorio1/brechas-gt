import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { entradaLocal } from '../entorno.mjs'
import { materializar } from '../registro.mjs'
import { estadisticas } from '../consultas.mjs'
import { indicePublico } from '../salidas.mjs'

const { entrada, modo } = entradaLocal()
const registro = materializar(entrada, modo)
const carpeta = new URL('../../.gt-local/salida/' + registro.lote.version + '/', import.meta.url)
const files = readdirSync(carpeta, { recursive: true, withFileTypes: true }).filter((f) => f.isFile())
const paths = files.map((f) => join(f.parentPath, f.name).replaceAll('\\','/'))
const raw = files.map((f) => readFileSync(join(f.parentPath, f.name),'utf8')).join('\n')
assert.doesNotMatch(raw, /MARCADOR-BORRADOR-PRIVADO|hist-h-|hist-f-|aviso@brechas\.es|challenges\.cloudflare\.com|\bIberdrola\b/)
assert(!paths.some((p) => /\/(api|avisar|mcp|sanciones|plazos|proveedores|cve|datos\/brechas-aepd)(\/|\.)/.test(p)))
const index = JSON.parse(readFileSync(new URL('datos/registro.json', carpeta), 'utf8'))
assert.deepEqual(index, indicePublico(registro))
assert.equal(paths.filter((p) => /\/brecha\/[^/]+\/index\.html$/.test(p)).length, registro.brecha.length)
assert.equal(paths.filter((p) => /\/tarjetas\/[^/]+\.svg$/.test(p)).length, registro.brecha.length)
assert.equal(paths.filter((p) => /\/entidad\/[^/]+\/index\.html$/.test(p)).length, registro.entidad.length)
for (const caso of registro.brecha) {
  const html = readFileSync(new URL('brecha/' + caso.id + '/index.html', carpeta), 'utf8')
  assert(html.includes(registro.lote.version))
  assert(html.includes('Revisión ' + caso.revision))
  assert(html.includes('/entidad/' + caso.entidad + '/'))
}
const portada = readFileSync(new URL('index.html', carpeta), 'utf8')
assert(portada.includes(estadisticas(registro).casos + ' casos documentados'))
console.log(JSON.stringify({ lote: registro.lote.id, version: registro.lote.version, archivos: files.length, casos: registro.brecha.length }))
