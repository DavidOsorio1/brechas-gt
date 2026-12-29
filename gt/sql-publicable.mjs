import { readFileSync, writeFileSync } from 'node:fs'
import { catalogar, instrucciones, migraciones, preparar } from './registro.mjs'

const [, , origen, destino] = process.argv
if (!origen || !destino) throw Error('Uso: node gt/sql-publicable.mjs LOTE_APROBADO SALIDA_SQL')
const plan = preparar(JSON.parse(readFileSync(origen, 'utf8')), 'gt-publicable')
// La infraestructura recibe exclusivamente las revisiones del lote y omite las notas y claves de origen privadas.
const registros = plan.registros.map(r => ({ ...r, nota: null, claveOrigen: r.tipo === 'brecha' ? r.id : null }))
const catalogo = catalogar(registros)
const literal = valor => valor === null ? 'NULL' : typeof valor === 'number' ? String(valor) : "'" + valor.replaceAll("'", "''") + "'"
const lineas = instrucciones({ catalogo, registros, lote: plan.lote }).map(([sql, valores]) => {
  let indice = 0
  return sql.replaceAll('?', () => literal(valores[indice++])) + ';'
})
writeFileSync(destino, [...migraciones.map(m => m.sql.trim()), ...lineas].join('\n') + '\n', { flag: 'wx', mode: 0o600 })
console.log(JSON.stringify({ lote: plan.lote.id, huella: plan.lote.huella, registros: registros.length }))
