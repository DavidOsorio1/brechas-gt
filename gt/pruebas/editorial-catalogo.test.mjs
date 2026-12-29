import assert from 'node:assert/strict'
import { mkdtempSync, mkdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import test from 'node:test'
import { abrir, candidatos, guardar } from '../editorial-catalogo.mjs'
import { estadisticas } from '../consultas.mjs'
import { materializar, proyectarRevision } from '../registro.mjs'
import { escenario } from './escenarios.mjs'

const base = () => escenario('varios').registros
function destino(t) {
  const dir = mkdtempSync(join(tmpdir(), 'p06c-catalogo-'))
  t.after(() => {
    const verificado = realpathSync(dir)
    assert.equal(dirname(verificado),realpathSync(tmpdir()))
    rmSync(verificado, { recursive:true, force:true })
  })
  return dir
}
const mostrar = (id, tipo, datos, otros = {}) => ({
  registro:{ id, tipo, numero:1, estado:'borrador', datos, ...otros },
  motivo:'Prueba ficticia', seguimiento:null,
})
const sector = id => mostrar(id,'sector',{nombre:id})
const empresa = sector => mostrar('prueba-catalogo-empresa','entidad',{
  nombre:'Empresa del catálogo de prueba', clase:'empresa', sector,
})

test('guarda varias revisiones juntas y rechaza un catálogo obsoleto', t => {
  const dir = destino(t)
  const primero = abrir(dir,base())
  const otro = abrir(dir,base())
  assert.equal(guardar(dir,base,primero,[sector('prueba-catalogo-sector'),empresa('prueba-catalogo-sector')],new Set()),1)
  assert.throws(() => guardar(dir,base,otro,[sector('prueba-catalogo-tarde')],new Set()),/versión base cambió/)
  const vigente = abrir(dir,base())
  assert.equal(vigente.numero,1)
  assert(vigente.catalogo.recientes.has('prueba-catalogo-sector'))
  assert(vigente.catalogo.recientes.has('prueba-catalogo-empresa'))
  assert(!vigente.catalogo.recientes.has('prueba-catalogo-tarde'))
})

test('una referencia inválida o revisión repetida deja todo el conjunto sin guardar', t => {
  const dir = destino(t)
  const vista = abrir(dir,base())
  assert.throws(() => guardar(dir,base,vista,[sector('prueba-sector-b'),empresa('prueba-no-existe')],new Set()),/Referencia inválida/)
  assert.throws(() => guardar(dir,base,vista,[sector('prueba-sector-b'),sector('prueba-sector-b')],new Set()),/Identidad repetida/)
  assert.throws(() => guardar(dir,base,vista,[sector('prueba-comercio')],new Set()),/versión obsoleta/)
  assert.equal(abrir(dir,base()).numero,0)
})

test('ignora una preparación interrumpida y detiene la lectura si se altera historial confirmado', t => {
  const dir = destino(t)
  const parcial = join(dir,'.pendiente-aabb')
  mkdirSync(parcial)
  writeFileSync(join(parcial,'operacion.json'),'{"numero":')
  const vista = abrir(dir,base())
  assert.equal(vista.temporales,1)
  assert.equal(guardar(dir,base,vista,[sector('prueba-sector-c')],new Set()),1)
  const fichero = join(dir,'00000001','operacion.json')
  const registro = JSON.parse(readFileSync(fichero,'utf8'))
  registro.cambios[0].motivo='Alteración ficticia'
  writeFileSync(fichero,JSON.stringify(registro))
  assert.throws(() => abrir(dir,base()),/Operación editorial dañada/)
})

test('bloquea el duplicado exacto y pide decisión humana para candidatos', t => {
  const dir = destino(t)
  const vista = abrir(dir,base())
  const caso = vista.catalogo.recientes.get('prueba-caso-1')
  const exacto = mostrar('prueba-catalogo-otra','brecha',caso.datos,{claveOrigen:caso.claveOrigen})
  assert.throws(() => guardar(dir,base,vista,[exacto],new Set()),/Incidente duplicado/)
  const posible = {...exacto,registro:{...exacto.registro,claveOrigen:'prueba-distinta'}}
  assert(candidatos(posible.registro,vista.catalogo).some(r => r.id === caso.id))
  assert.throws(() => guardar(dir,base,vista,[posible],new Set()),/Posible duplicado/)
  assert.equal(guardar(dir,base,vista,[posible],new Set([posible.registro.id])),1)
})

test('la confirmación necesita respaldo de exposición y de vínculo GT', t => {
  const dir = destino(t)
  const vista = abrir(dir,base())
  const caso = vista.catalogo.recientes.get('prueba-caso-1')
  const sinNexo = mostrar(caso.id,'brecha',{...caso.datos,evidenciaNexo:[]},{claveOrigen:caso.claveOrigen,numero:2})
  assert.throws(() => guardar(dir,base,vista,[sinNexo],new Set()),/Evidencia editorial insuficiente/)
  const fuente = vista.catalogo.recientes.get(caso.datos.evidenciaExposicion[0])
  const nuevaFuente = mostrar(fuente.id,'fuente',{...fuente.datos,verificada:false},{numero:2})
  const propuesto = mostrar(caso.id,'brecha',caso.datos,{claveOrigen:caso.claveOrigen,numero:2})
  assert.throws(() => guardar(dir,base,vista,[nuevaFuente,propuesto],new Set()),/fuentes verificadas/)
  assert.equal(abrir(dir,base()).numero,0)
})

test('cifras conservan unidad, ámbito, precisión, nulo y revisión de fuente sin exponer metadatos', t => {
  const dir = destino(t)
  const vista = abrir(dir,base())
  const caso = vista.catalogo.recientes.get('prueba-caso-1')
  const fuente = { fuente:'prueba-fuente', revisionFuente:1 }
  const cifras = {
    'personas-guatemala':{ precision:'exacta', ...fuente },
    'personas-global':{ precision:'aproximada', valor:60000, ...fuente },
    'cuentas-sin-especificar':{ precision:'minima', valor:2000, ...fuente },
    'registros-global':{ precision:'exacta', valor:50000, ...fuente },
  }
  const actualizar = (numero, datos) => mostrar(caso.id,'brecha',{ ...caso.datos, ...datos },{ claveOrigen:caso.claveOrigen, numero })
  const lectura = () => abrir(dir,base())
  const duplicados = new Set([caso.id])
  assert.throws(() => guardar(dir,base,vista,[actualizar(2,{personas:null,cifras})],duplicados),/Cifra incoherente/)
  const conFuente = (cita) => ({ personas:15000, cifras:{ ...cifras, 'personas-guatemala':{ ...cifras['personas-guatemala'], ...cita } } })
  assert.throws(() => guardar(dir,base,vista,[actualizar(2,conFuente({fuente:'prueba-no-citada'}))],duplicados),/fuera de las fuentes/)
  assert.throws(() => guardar(dir,base,vista,[actualizar(2,conFuente({revisionFuente:99}))],duplicados),/revisión de fuente válida/)
  const actualizacion = actualizar(2,{personas:15000,cifras})
  assert.equal(guardar(dir,base,vista,[actualizacion],duplicados),1)
  assert.equal(guardar(dir,base,lectura(),[actualizar(3,{personas:18000,cifras})],duplicados),2)
  assert.equal(guardar(dir,base,lectura(),[actualizar(4,{personas:null,cifras:{
    'personas-guatemala':{ precision:'desconocida' },
    'registros-global':cifras['registros-global'],
  }})],duplicados),3)
  const vigente = lectura()
  assert.equal(vigente.catalogo.versiones.get(caso.id+'@2').datos.personas,15000)
  assert.equal(vigente.catalogo.versiones.get(caso.id+'@3').datos.personas,18000)
  const final = vigente.catalogo.recientes.get(caso.id)
  assert.equal(final.datos.personas,null)
  assert.equal(final.datos.cifras['registros-global'].valor,50000)
  assert.equal(proyectarRevision(final).personas,null)
  assert.equal(Object.hasOwn(proyectarRevision(final),'cifras'),false)
  const entrada = escenario('varios')
  assert.deepEqual(materializar({...entrada,registros:vigente.registros},entrada.modo),materializar(entrada,entrada.modo))
})

test('una cifra citada necesita fuente verificada y cada corte aplica solo una revisión del incidente', () => {
  const entrada = escenario('varios')
  const borrador = entrada.registros.find(r => r.id === 'prueba-caso-1')
  const fuente = entrada.registros.find(r => r.id === 'prueba-fuente')
  const r1 = { ...borrador, datos:{ ...borrador.datos, personas:15000, cifras:{
    'personas-guatemala':{ precision:'exacta', fuente:fuente.id, revisionFuente:1 },
  } } }
  const r2 = { ...r1, numero:2, datos:{ ...r1.datos, personas:18000 } }
  const registros = [...entrada.registros.filter(r => r.id !== r1.id),r1,r2]
  const salida = (numero, baseRegistros = registros, numeroFuente=1) => materializar({
    ...entrada, registros:baseRegistros,
    lote:{ ...entrada.lote, seleccion:entrada.lote.seleccion.map(ref =>
      ref.id === r1.id ? { ...ref, numero } : ref.id === fuente.id ? { ...ref, numero:numeroFuente } : ref) },
  },entrada.modo)
  const antes = salida(1), despues = salida(2)
  const { version, ...totalesAntes } = estadisticas(antes)
  const { version: versionNueva, ...totalesDespues } = estadisticas(despues)
  assert.notEqual(versionNueva,version)
  assert.deepEqual(totalesDespues,totalesAntes)
  assert.deepEqual(antes.brecha.filter(b => b.id === r1.id).map(b => b.personas),[15000])
  assert.deepEqual(despues.brecha.filter(b => b.id === r1.id).map(b => b.personas),[18000])
  assert.throws(() => salida(2,registros.map(r => r.id === fuente.id ? { ...r, datos:{ ...r.datos, verificada:false } } : r)),/verificada/)
  assert.throws(() => salida(2,[...registros,{ ...fuente, numero:2 }],2),/revisión de fuente de la cifra no coincide/)
})
