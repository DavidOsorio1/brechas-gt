import { test } from 'node:test'
import assert from 'node:assert/strict'
import { vistaEditorial } from '../editorial-ausencias.mjs'

test('proyecta solo borradores elegibles y sus fuentes verificadas', () => {
  const copia = {
    jurisdiccion: 'gt', fechaVerificacion: '2026-12-24',
    registros: [
      { id: 'tema', tipo: 'tema', estado: 'borrador', datos: { titulo: 'Prueba', notas: 'Reservado' } },
      { id: 'fuente', tipo: 'fuente', estado: 'borrador', datos: { verificada: true, url: 'https://registro.invalid/test' } },
      { id: 'hist-4054', tipo: 'instrumento', estado: 'borrador', datos: { fuentes: ['fuente'] } },
      { id: 'instrumento', tipo: 'instrumento', estado: 'borrador', datos: { fuentes: ['fuente'], temas: ['tema'] } },
      { id: 'hito-1', tipo: 'hito', estado: 'borrador', datos: { certeza: 'alta', fuentes: ['fuente'], instrumentos: ['instrumento','hist-4054'] } },
      { id: 'hito-2', tipo: 'hito', estado: 'borrador', datos: { certeza: 'sin-verificar', fuentes: ['fuente'], instrumentos: ['instrumento'] } },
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
