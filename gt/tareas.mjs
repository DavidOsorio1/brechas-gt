import assert from 'node:assert/strict'
import { cargarBorradores, cargarRegistroLocal, entradaLocal } from './entorno.mjs'
import { materializar } from './registro.mjs'
import { estadisticas } from './consultas.mjs'

const tarea = process.argv[2]
if (tarea === 'borradores') {
  const documento = await cargarBorradores()
  console.log(JSON.stringify(documento, null, 2))
} else if (tarea === 'datos' || tarea === 'verificar') {
  const registro = await cargarRegistroLocal()
  if (tarea === 'verificar') {
    const { entrada, modo } = entradaLocal()
    assert.deepEqual(registro, materializar(entrada, modo))
    console.log('D1 y SQLite coinciden en toda la proyección')
  }
  console.log(JSON.stringify({
    ...estadisticas(registro), fuentes: registro.fuente.length, guias: registro.guia.length,
    temas: registro.tema.length, hitos: registro.hito.length,
  }, null, 2))
} else {
  throw new Error('Tarea GT desconocida')
}
