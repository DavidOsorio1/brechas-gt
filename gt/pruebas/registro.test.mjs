import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { test } from 'node:test'
import { escenario } from './escenarios.mjs'
import { entradaLocal, conD1 } from '../entorno.mjs'
import { fechaValida } from '../esquema.mjs'
import { catalogar, materializar, materializarD1 } from '../registro.mjs'
import { consultarBrechas, consultarTema, estadisticas } from '../consultas.mjs'
import { indicePublico, serializarRss, tarjetaSocial } from '../salidas.mjs'

const modo = 'gt-prueba'
const privado = new URL('../../../CONTROL/P04-datos/ausencias-borradores.json', import.meta.url)

function conRevision(entrada, id, estado, cambios = {}, fecha = '2026-12-24') {
  const base = entrada.registros.findLast((r) => r.id === id)
  const numero = base.numero + 1
  const lote = { ...entrada.lote, id: entrada.lote.id + '-r' + numero, fechaCorte: fecha,
    seleccion: entrada.lote.seleccion.filter((ref) => ref.id !== id) }
  if (estado !== 'retirado') lote.seleccion.push({ id, numero })
  return { ...entrada, lote, registros: [...entrada.registros,
    { ...base, numero, estado, datos: { ...base.datos, ...cambios } }] }
}

test('cero, una y varias brechas y salidas consistentes', () => {
  for (const [nombre, casos, entidades] of [['vacio',0,0],['uno',1,1],['varios',3,2]]) {
    const registro = materializar(escenario(nombre), modo)
    assert.equal(estadisticas(registro).casos, casos)
    assert.equal(estadisticas(registro).entidades, entidades)
    assert.equal(indicePublico(registro).brecha.length, casos)
    assert.equal((serializarRss(registro, 'http://127.0.0.1:4324/').match(/<item>/g) ?? []).length, casos)
    assert.equal(registro.guia.some((r) => r.id === 'prueba-borrador'), false)
    assert.equal(JSON.stringify(registro).includes('MARCADOR-BORRADOR-PRIVADO'), false)
  }
})

test('misma fecha, identificadores distintos, idempotencia y rechazo de duplicado y versión mutable', () => {
  const entrada = escenario('varios')
  const db = new DatabaseSync(':memory:')
  try {
    const primero = materializar(entrada, modo, db)
    assert.deepEqual(materializar(entrada, modo, db), primero)
    assert.equal(primero.brecha.filter((r) => r.entidad === 'prueba-empresa' && r.fechaIncidente === '2026-12-02').length, 2)
    const r = entrada.registros.find((r) => r.tipo === 'brecha')
    assert.throws(() => materializar({ ...entrada, registros: [...entrada.registros, { ...r, id: 'prueba-duplicado' }] }, modo, db), /duplicado/)
    assert.throws(() => materializar({ ...entrada, registros: entrada.registros.map((v) =>
      v === r ? { ...r, datos: { ...r.datos, titulo: 'Revisión modificada' } } : v,
    ) }, modo, db), /inmutable/)
    assert.equal(db.prepare('SELECT count(*) n FROM revision WHERE id=?').get(r.id).n, 1)
  } finally { db.close() }
})

test('corrección, retiro, rechazo de lote antiguo y restauración explícita', () => {
  const entrada = escenario('varios')
  const id = 'prueba-caso-1'
  const db = new DatabaseSync(':memory:')
  try {
    const inicial = materializar(entrada, modo, db)
    const corregida = conRevision(entrada, id, 'rectificado', { fechaIncidente: '2026-12-01' })
    const vista = materializar(corregida, modo, db)
    assert.notEqual(vista.lote.version, inicial.lote.version)
    assert.equal(vista.brecha.find((r) => r.id === id).revision, 2)
    assert.equal(vista.brecha.find((r) => r.id === id).fechaIncidente, '2026-12-01')
    assert.equal(vista.brecha.length, inicial.brecha.length)
    const retiro = conRevision(corregida, id, 'retirado')
    const sinCaso = materializar(retiro, modo, db)
    assert.equal(sinCaso.brecha.length, 2)
    assert.equal(tarjetaSocial(sinCaso, id), undefined)
    assert.doesNotMatch(serializarRss(sinCaso, 'http://127.0.0.1:4324'), new RegExp(id))
    assert.throws(() => materializar(entrada, modo, db), /no publicable/)
    const restaurada = conRevision(retiro, id, 'restaurado')
    assert.equal(materializar(restaurada, modo, db).brecha.find((r) => r.id === id).revision, 4)
    assert.throws(() => materializar(corregida, modo, db), /no publicable/)
  } finally { db.close() }
})

test('fuentes, independencia y vínculo son obligatorios en la selección', () => {
  const e = escenario('uno')
  const cambiar = (id, fn) => ({ ...e, registros: e.registros.map((r) => r.id === id ? fn(r) : r) })
  assert.throws(() => materializar(cambiar('prueba-fuente', (r) => ({ ...r, datos: { ...r.datos, url:'http://inseguro.invalid' } })), modo), /Campo inválido/)
  assert.throws(() => materializar(cambiar('prueba-caso-1', (r) => ({ ...r, datos: { ...r.datos, evidenciaNexo:[] } })), modo), /insuficiente/)
  const primera = e.registros.find((r) => r.id === 'prueba-fuente')
  const noticia = (id, grupo) => ({ ...primera, id, datos:{ ...primera.datos, clase:'periodistica', independencia:grupo, url:'https://registro.invalid/' + id } })
  const combinar = (grupo) => {
    const a = noticia('prueba-noticia-a','grupo-a'), b = noticia('prueba-noticia-b',grupo)
    const entrada = cambiar('prueba-caso-1', (r) => ({ ...r, datos: {
      ...r.datos, evidenciaExposicion:[a.id,b.id], fuentes:[primera.id,a.id,b.id],
    } }))
    entrada.registros.push(a,b)
    entrada.lote = { ...entrada.lote, seleccion:[...entrada.lote.seleccion, { id:a.id, numero:1 }, { id:b.id, numero:1 }] }
    return entrada
  }
  assert.throws(() => materializar(combinar('grupo-a'), modo), /insuficiente/)
  assert.equal(materializar(combinar('grupo-b'), modo).brecha.length, 1)
})

test('aislamiento de España, borradores, opciones editoriales y campos privados', () => {
  assert.throws(() => entradaLocal({ REGISTRO: 'muestra' }), /Elige REGISTRO/)
  assert.throws(() => entradaLocal({ REGISTRO: 'gt-publicable' }), /GT_LOTE/)
  const e = escenario('uno')
  assert.throws(() => materializar(e, 'gt-publicable'), /compatible/)
  assert.throws(() => materializar({ ...e, modo: 'gt-publicable' }, 'gt-publicable'), /prueba no puede publicarse/)
  const tentativa = { ...e, lote: { ...e.lote, seleccion: [...e.lote.seleccion, { id: 'prueba-borrador', numero:1 }] } }
  assert.throws(() => materializar(tentativa, modo), /no publicable/)
  const r = materializar(e, modo)
  assert.equal(r.brecha[0].personas, null)
  assert.equal(Object.hasOwn(r.brecha[0], 'riesgo'), false)
  assert.equal(Object.hasOwn(r.brecha[0], 'departamento'), false)
  for (const valor of [JSON.stringify(r), JSON.stringify(indicePublico(r)), serializarRss(r, 'http://127.0.0.1:4324'), tarjetaSocial(r,'prueba-caso-1')]) {
    assert.doesNotMatch(valor, /claveOrigen|MARCADOR-BORRADOR|brechas\.es|evidenciaTerritorial/)
  }
})

test('publicable vacío solo con selección explícita y firma de revisión', () => {
  const fuente = escenario('vacio')
  const entrada = { ...fuente, modo: 'gt-publicable', registros: fuente.registros.filter(({ id }) => id === 'gt'), lote:{ ...fuente.lote,id:'lote-gt-vacio' } }
  const r = materializar(entrada,'gt-publicable')
  assert.equal(r.lote.prueba,false)
  assert.equal(r.brecha.length,0)
})

test('filtros de año, sector, tipo, categoría, confirmación y texto sin acentos', () => {
  const r = materializar(escenario('varios'),modo)
  assert.deepEqual(consultarBrechas(r,{anio:'2026',sector:'prueba-administracion',clase:'institucion-publica',categoria:'prueba-contacto',confirmacion:'alcance-documentado',busqueda:'institucion'}).map(({ id }) => id), ['prueba-caso-3'])
  assert.equal(consultarBrechas(r,{anio:'2025'}).length, 0)
  assert.equal(consultarBrechas(r,{sector:'prueba-comercio'}).length, 2)
  assert.equal(r.brecha.find(({id}) => id==='prueba-caso-3').personas,0)
})

test('iniciativas simultáneas, aprobación, suspensión reportada, institución prevista y precisión', () => {
  const r = materializar(escenario('ausencias'),modo)
  const vista = consultarTema(r, 'prueba-tema')
  assert.equal(vista.indicadores.iniciativas, 2)
  assert.equal(vista.indicadores.primeraIniciativa, '2019')
  assert.equal(vista.indicadores.ultimoHito.fecha, '2026-12-18')
  assert.equal(vista.indicadores.diasDesdeUltimaActuacion, 6)
  assert.equal(vista.hitos[1].fecha, '2020-06')
  assert.equal(vista.componentes[0].fase, 'previsto')
  assert.deepEqual(vista.evaluaciones.map((e) => e.estado), ['aprobado-sin-vigencia','suspension-reportada','sin-verificar'])
  assert.equal(vista.instrumentos.find((i) => i.clase === 'decreto').vigenciaEfectiva, null)
  for (const fecha of ['2026','2026-12','2024-02-29']) assert(fechaValida(fecha))
  for (const fecha of [null,'2026-02-29','2026-13','2026-12-00','2026-1']) assert(!fechaValida(fecha))
  const e = escenario('ausencias')
  e.registros.find((r) => r.tipo === 'jurisdiccion').datos.ausencias = false
  assert.throws(() => materializar(e, modo), /deshabilitado/)
})

test('jurisdicción alternativa con su catálogo propio', () => {
  const r = materializar(escenario('otra-jurisdiccion'), modo)
  const vista = consultarTema(r, 'prueba-tema')
  assert(vista.hitos.some((h) => h.etapa === 'revision-especial'))
  assert.equal(vista.evaluaciones[0].estado, 'en-consulta')
  assert.equal(r.jurisdiccion[0].id, 'prueba-jurisdiccion-alternativa')
})

test('cronologías privadas de P03 sin duplicados y fuera de la proyección', () => {
  const datos = JSON.parse(readFileSync(privado, 'utf8'))
  const e = escenario('vacio')
  const registros = [...e.registros, ...datos.registros]
  assert.equal(catalogar(registros).versiones.size, registros.length)
  assert(datos.registros.every((r) => r.estado === 'borrador'))
  assert.equal(datos.registros.filter((r) => r.tipo === 'hito').length, 84)
  assert(datos.registros.some((r) => r.tipo === 'hito' && r.datos.fecha === '1985'))
  const decreto = datos.registros.find((r) => r.id === 'hist-26-2026')
  assert.equal(decreto.datos.vigenciaEfectiva, null)
  assert.equal(decreto.datos.vigenciaPrevista, '2026-12-17')
  assert(datos.registros.some((r) => r.tipo === 'evaluacion' && r.datos.estado === 'suspension-reportada'))
  assert.doesNotMatch(JSON.stringify(materializar({ ...e, registros }, modo)), /hist-|11722/)
})

test('D1 local y SQLite reconstruyen el mismo lote y permiten corrección y retiro', async () => {
  await conD1('gt-ensayo-transitorio', async (db) => {
    const e = escenario('varios')
    const a = await materializarD1(e, modo, db)
    assert.deepEqual(a, materializar(e, modo))
    assert.deepEqual(await materializarD1(e,modo,db),a)
    const corregida = conRevision(e,'prueba-caso-1','rectificado',{ fechaPublicacion:'2026-12-05' })
    const b = await materializarD1(corregida,modo,db)
    assert.deepEqual(b, materializar(corregida, modo))
    const retiro = conRevision(corregida,'prueba-caso-1','retirado')
    const c = await materializarD1(retiro,modo,db)
    assert.deepEqual(c, materializar(retiro, modo))
    await assert.rejects(materializarD1(e,modo,db),/no publicable/)
  }, { persistir: false })
})
