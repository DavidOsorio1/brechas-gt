import assert from 'node:assert/strict'
import { test } from 'node:test'
import { catalogar, materializar } from '../registro.mjs'
import { estadisticas } from '../consultas.mjs'
import { indicePublico, serializarRss } from '../salidas.mjs'
import { registroPresentacion } from '../presentacion.mjs'
import { escenario } from './escenarios.mjs'

const modo = 'gt-publicable'

function lote() {
  const ejemplo = escenario('uno')
  const seleccionado = new Set(ejemplo.lote.seleccion.map(({ id }) => id))
  const convertir = id => id.replace(/^prueba-/, 'metodologia-')
  const reemplazar = valor => {
    if (typeof valor === 'string') return convertir(valor)
    if (Array.isArray(valor)) return valor.map(reemplazar)
    if (valor && typeof valor === 'object') {
      return Object.fromEntries(Object.entries(valor).map(([k, v]) => [k, reemplazar(v)]))
    }
    return valor
  }
  const registros = reemplazar(ejemplo.registros.filter(r => seleccionado.has(r.id)))
  const fuente = registros.find(r => r.tipo === 'fuente')
  fuente.datos.url = 'https://editorial-brechas.example.org/referencia/'
  fuente.datos.clase = 'tecnica'
  const caso = registros.find(r => r.tipo === 'brecha')
  Object.assign(caso.datos, {
    investigacion: 'confirmado', confirmacion: 'incidente-confirmado', datosPersonales: 'desconocida',
    afectacion: ['disponibilidad'], evidenciaIncidente: [fuente.id], evidenciaExposicion: [],
    categorias: [], riesgo: 'sin-evaluar',
  })
  return { caso, fuente, entrada: { modo, registros, lote: {
    ...ejemplo.lote, id: 'metodologia-v1', seleccion: reemplazar(ejemplo.lote.seleccion),
  } } }
}

test('un incidente acreditado de disponibilidad entra al lote sin acreditar exposición', () => {
  const { entrada } = lote()
  const r = materializar(entrada, modo)
  assert.equal(r.brecha[0].confirmacion, 'incidente-confirmado')
  assert.equal(r.brecha[0].alcancePorConfirmar, true)
  assert.equal(estadisticas(r).exposiciones, 0)
  assert.equal(estadisticas(r).alcancePendiente, 1)
})

test('la clasificación y el riesgo siguen la evidencia incluso sin cifra de personas', () => {
  const { entrada, caso, fuente } = lote()
  Object.assign(caso.datos, {
    datosPersonales: 'descartada', evidenciaExposicion: [fuente.id],
    riesgo: 'no-aplica', fundamentoRiesgo: 'La revisión acotó la afectación al servicio.',
  })
  let r = materializar(entrada, modo)
  assert.equal(r.brecha[0].alcancePorConfirmar, false)
  assert.equal(registroPresentacion(r).brechas[0].riesgo, 'No aplica')
  Object.assign(caso.datos, {
    datosPersonales: 'confirmada', confirmacion: 'exposicion-confirmada', riesgo: 'sin-evaluar',
  })
  r = materializar(entrada, modo)
  assert.equal(r.brecha[0].alcancePorConfirmar, true)
  assert.equal(estadisticas(r).exposiciones, 1)
  Object.assign(caso.datos, {
    confirmacion: 'alcance-documentado', categorias: [entrada.registros.find(x => x.tipo === 'categoria').id],
    riesgo: 'alto', fundamentoRiesgo: 'Se acreditaron datos reutilizables para suplantación.',
  })
  r = materializar(entrada, modo)
  assert.equal(r.brecha[0].personas, null)
  assert.equal(r.brecha[0].alcancePorConfirmar, false)
  assert.equal(registroPresentacion(r).brechas[0].riesgo, 'Alto')
  assert.equal(r.brecha[0].fundamentoRiesgo, caso.datos.fundamentoRiesgo)
  assert.equal(estadisticas(r).exposiciones, 1)
})

test('un caso sin investigación confirmada, evidencia, nexo o aprobación queda fuera', () => {
  for (const campo of ['afectacion', 'evidenciaIncidente', 'evidenciaNexo']) {
    const { entrada, caso } = lote()
    caso.datos[campo] = []
    assert.throws(() => materializar(entrada, modo), /insuficiente/)
  }
  for (const investigacion of ['bajo-investigacion', 'descartado', 'fuera-del-alcance']) {
    const { entrada, caso } = lote()
    Object.assign(caso.datos, { investigacion, confirmacion: 'alegada' })
    assert.throws(() => materializar(entrada, modo), /no publicable|insuficiente/)
    entrada.lote.seleccion = entrada.lote.seleccion.filter(({ id }) => id !== caso.id)
    const r = materializar(entrada, modo)
    assert.equal(estadisticas(r).casos, 0)
    assert.doesNotMatch(JSON.stringify(indicePublico(r)) + serializarRss(r, 'http://127.0.0.1:4326/'), /metodologia-caso/)
  }
  const { entrada, caso, fuente } = lote()
  fuente.datos.clase = 'secundaria'
  assert.throws(() => materializar(entrada, modo), /insuficiente/)
  fuente.datos.clase = 'tecnica'
  caso.estado = 'borrador'
  assert.throws(() => materializar(entrada, modo), /no publicable/)
})

test('un riesgo valorado exige fundamento y un alcance documentado exige categorías', () => {
  const { entrada, caso, fuente } = lote()
  Object.assign(caso.datos, {
    datosPersonales: 'confirmada', confirmacion: 'alcance-documentado',
    riesgo: 'alto', evidenciaExposicion: [fuente.id],
  })
  assert.throws(() => catalogar(entrada.registros), /incoherentes/)
  caso.datos.categorias = [entrada.registros.find(r => r.tipo === 'categoria').id]
  assert.throws(() => catalogar(entrada.registros), /incoherentes/)
})
