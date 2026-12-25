import { leerDepositoAusencias } from '../deposito-ausencias.mjs'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vistaEditorial } from '../editorial-ausencias.mjs'

test('proyecta solo borradores elegibles y sus fuentes verificadas', () => {
  const copia = {
    jurisdiccion: 'gt', fechaVerificacion: '2026-12-24',
    registros: [
      { id: 'tema', tipo: 'tema', numero: 1, estado: 'borrador', datos: { titulo: 'Prueba', notas: 'Reservado' } },
      { id: 'fuente', tipo: 'fuente', numero: 1, estado: 'borrador', datos: { verificada: true, url: 'https://registro.invalid/test' } },
      { id: 'hist-4054', tipo: 'instrumento', numero: 1, estado: 'borrador', datos: { fuentes: ['fuente'] } },
      { id: 'instrumento', tipo: 'instrumento', numero: 1, estado: 'borrador', datos: { fuentes: ['fuente'], temas: ['tema'] } },
      { id: 'hito-1', tipo: 'hito', numero: 1, estado: 'borrador', datos: { certeza: 'alta', fuentes: ['fuente'], instrumentos: ['instrumento','hist-4054'] } },
      { id: 'hito-2', tipo: 'hito', numero: 1, estado: 'borrador', datos: { certeza: 'sin-verificar', fuentes: ['fuente'], instrumentos: ['instrumento'] } },
    ],
  }
  const original = structuredClone(copia)
  const { registro, informe } = vistaEditorial(copia)
  assert.deepEqual(registro.hito.map(r => [r.id, r.instrumentos]), [['hito-1', ['instrumento']]])
  assert.deepEqual(informe.hito.excluidos, ['hito-2'])
  assert.deepEqual(informe.instrumento.excluidos, ['hist-4054'])
  assert.doesNotMatch(JSON.stringify(registro), /Reservado|borrador|hist-4054/)
  assert.deepEqual(copia, original)
})


test('el catálogo ciudadano conserva los hitos y distingue los documentos con un mismo código', () => {
  const leer = nombre => JSON.parse(readFileSync(new URL('../../../CONTROL/P04-datos/' + nombre, import.meta.url), 'utf8'))
  const original = leer('ausencias-borradores.json')
  const { registro, informe } = vistaEditorial(original, leer('ausencias-presentacion-r2.json'))
  assert.equal(informe.hito.existen, 84)
  assert.equal(registro.hito.length, 83)
  assert.equal(registro.fuente.length, 47)
  const fuentes = new Map(registro.fuente.map(f => [f.id,f]))
  for (const f of fuentes.values()) assert.doesNotMatch(f.titulo, /\bF\d{2}\b/)
  const urls = id => registro.hito.find(h => h.id === id).fuentes.map(f => fuentes.get(f).url)
  assert.match(urls('hist-h-datos-16-1')[0], /ceb66-6464/)
  assert.match(urls('hist-h-datos-18-1')[0], /16492/)
  assert.match(urls('hist-h-datos-19-1')[0], /17632/)
  assert.equal(registro.relaciones['hist-57-2008'].rol, 'marco')
  assert.equal(registro.relaciones['hist-6464'].rol, 'iniciativa')
  assert.equal(registro.relaciones['hist-26-2026'].rol, 'diseno')
  assert(original.registros.every(r => r.estado === 'borrador'))
})


test('las revisiones de P05B alimentan la vista sin aprobar el depósito', () => {
  const entrada = leerDepositoAusencias()
  const { registro, informe } = vistaEditorial(entrada)
  assert.equal(informe.hito.existen,85)
  assert.equal(registro.hito.length,84)
  const hito = registro.hito.find(h => h.id === 'hist-h-6103-segundo-debate')
  assert.equal(hito.fecha,'2023-02-01')
  assert.deepEqual(hito.fuentes,['hist-f-7'])
  assert.equal(registro.hito.filter(h => h.fecha === '2023-02-01' && h.etapa === 'segundo-debate' && h.instrumentos.includes('hist-6103')).length,1)
  assert.equal(registro.instrumento.find(i=>i.id === 'hist-57-2008').rol,'marco')
  assert(entrada.registros.every(r=>r.estado === 'borrador'))
})
