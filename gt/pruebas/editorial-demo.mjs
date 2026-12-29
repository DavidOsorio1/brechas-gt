import assert from 'node:assert/strict'
import { abrir, candidatos, guardar } from '../editorial-catalogo.mjs'
import { preparar, proyectar } from '../registro.mjs'
import { escenario } from './escenarios.mjs'

export function pruebaEditorial(carpeta, base, vista, pendientes, mostrarDiff) {
  if (vista.numero) throw Error('La demostración requiere un nombre -Demo nuevo.')
  const nuevo = (id, tipo, datos, motivo, seguimiento = null) => ({
    registro:{ id,tipo,datos,numero:1,estado:'borrador',nota:motivo,claveOrigen:tipo==='brecha' ? 'prueba-origen-p06c' : null },
    motivo,seguimiento,
  })
  const fuente = (id, emisor) => nuevo(id,'fuente',{
    titulo:'Comunicado ficticio ' + emisor, emisor, url:'https://registro.invalid/'+id,
    clase:'primaria', independencia:id, verificada:true, fechaPublicacion:'2026-12-24',
  },'Fuente simulada comprobada en la demostración.')
  const datos = {
    titulo:'Brecha ficticia de Sala de Ensayo', entidad:'prueba-p06c-empresa', resumen:'Demostración P06C de exposición.',
    exposicion:'El comunicado ficticio describe exposición de datos de contacto.',
    nexo:'El comunicado ficticio identifica operaciones en Guatemala.',
    evidenciaExposicion:['prueba-p06c-fuente'], evidenciaNexo:['prueba-p06c-fuente'],
    fuentes:['prueba-p06c-fuente','prueba-p06c-fuente-2'], categorias:['prueba-contacto'], guias:[],
    fechaIncidente:'2026-12-23', fechaPublicacion:'2026-12-24', confirmacion:'exposicion-confirmada',
  }
  const altos = [
    nuevo('prueba-p06c-empresa','entidad',{ nombre:'Sala de Ensayo SA', clase:'empresa', sector:'prueba-comercio' },'Alta ficticia de empresa.'),
    nuevo('prueba-p06c-institucion','entidad',{ nombre:'Archivo Público de Ensayo', clase:'institucion-publica', sector:'prueba-administracion' },'Alta ficticia de institución.'),
    fuente('prueba-p06c-fuente','Sala de Ensayo SA'),
    fuente('prueba-p06c-fuente-2','Archivo Público de Ensayo'),
    nuevo('prueba-p06c-brecha','brecha',datos,'Alta ficticia con evidencia y nexo.','2027-01-05'),
  ]
  assert.equal(guardar(carpeta,base,vista,altos,new Set()),1)
  let local = abrir(carpeta,base())
  const anterior = local.catalogo.recientes.get('prueba-caso-1')
  const cambio = (datos, motivo, numero, seguimiento) => ({
    registro:{ ...anterior, datos, nota:motivo, numero, estado:'borrador' }, motivo,seguimiento,
  })
  const actualizado = cambio({...anterior.datos,resumen:'Resumen ficticio actualizado con una nueva referencia.',
    fuentes:[...anterior.datos.fuentes,'prueba-p06c-fuente-2']},'Añadir fuente ficticia de alcance.',2,'2027-01-05')
  // Las fichas de escenario son dos incidentes ficticios conocidos, aunque compartan entidad y fecha.
  const distintos = new Set([anterior.id])
  assert(candidatos(actualizado.registro,local.catalogo).some(r=>r.id==='prueba-caso-2'))
  assert.equal(guardar(carpeta,base,local,[actualizado],distintos),2)
  local = abrir(carpeta,base())
  assert.deepEqual(candidatos({...altos[4].registro,id:'prueba-p06c-posible-duplicado',claveOrigen:'prueba-posible-duplicado'},
    local.catalogo).map(r=>r.id),['prueba-p06c-brecha'])
  console.log('Duplicado posible detectado: prueba-p06c-brecha.')
  console.log('Diferencias entre prueba-caso-1@1 y @2:')
  mostrarDiff(anterior.datos,actualizado.registro.datos)
  assert.equal(guardar(carpeta,base,local,[cambio(anterior.datos,'Recuperar el contenido de la revisión 1.',3,'2027-01-05')],distintos),3)
  local = abrir(carpeta,base())
  assert.equal(local.catalogo.recientes.get(anterior.id).numero,3)
  assert.deepEqual(local.catalogo.recientes.get(anterior.id).datos,anterior.datos)
  assert(local.catalogo.versiones.has(anterior.id+'@2'))
  console.log('Se recuperó el contenido anterior como revisión 3. La revisión 2 sigue en historial.')
  pendientes(local,'2027-01-05')

  const original = escenario('varios')
  const plan = preparar({...original,registros:local.registros},'gt-prueba')
  const publico = proyectar(plan.lote,plan.registros)
  assert(!JSON.stringify(publico).includes('prueba-p06c-'))
  assert.equal(publico.brecha.find(b=>b.id===anterior.id).revision,1)
  console.log('Demostración correcta: 3 operaciones persistidas. El lote seleccionado conserva la revisión 1 y excluye las altas y los borradores.')
}
