import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { abrir, baseEditorial, candidatos, diferencias, guardar, prepararCambios, tipos } from './editorial-catalogo.mjs'
import { ambitosCifra, clasificacion, fechaValida, precisionesCifra, unidadesCifra } from './esquema.mjs'
import { escenario } from './pruebas/escenarios.mjs'
import { pruebaEditorial } from './pruebas/editorial-demo.mjs'

const [modo, comando = 'ayuda', id, a, b, ...extra] = process.argv.slice(2)
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(modo ?? '') || extra.length) throw Error('Argumentos editoriales inválidos.')
const prueba = modo !== 'privado'
const deposito = new URL('../../CONTROL/P04-datos/',import.meta.url)
const carpeta = fileURLToPath(new URL(prueba ? 'p06c-ensayos/' + modo + '/' : 'p06c-catalogo/',deposito))
const base = prueba ? () => escenario('varios').registros : baseEditorial
const desde = () => abrir(carpeta,base())
const formato = valor => typeof valor === 'string' ? JSON.stringify(valor) : JSON.stringify(valor) ?? '(sin valor)'
const ayuda = 'Comandos: operar | listar [tipo] | ver ID [revisión] | historial ID | diff ID A B | pendientes [AAAA-MM-DD] | estado | demostracion (solo -Demo)'
const isoHoy = () => new Intl.DateTimeFormat('sv-SE',{timeZone:'America/Guatemala',year:'numeric',month:'2-digit',day:'2-digit'}).format()

const campos = {
  sector:[['nombre','Nombre del sector']],
  categoria:[['nombre','Nombre de la categoría']],
  entidad:[['nombre','Nombre de la entidad'],['clase','Clase (empresa, institucion-publica u otra)'],['sector','ID del sector'],['descripcion','Descripción (opcional)','opcional']],
  fuente:[['titulo','Título de la fuente'],['url','URL pública HTTPS'],['emisor','Quién publica'],['clase','Clase (primaria, tecnica, periodistica o secundaria)'],['independencia','ID del origen informativo independiente'],['fechaPublicacion','Fecha de publicación (opcional)','opcional'],['localizador','Página o frase localizadora (opcional)','opcional'],['verificada','¿Comprobaste su contenido? (s/n)','bool']],
  brecha:[
    ['titulo','Título'], ['entidad','ID de la entidad'], ['resumen','Resumen'],
    ['exposicion','Hechos acreditados y límites sobre datos personales'], ['nexo','Qué documenta el vínculo con Guatemala'],
    ['fuentes','IDs de todas las fuentes, separados por coma','lista'],
    ['investigacion','Investigación (bajo-investigacion, confirmado, descartado, fuera-del-alcance)'],
    ['afectacion','Dimensiones acreditadas (confidencialidad, integridad, disponibilidad)','lista'],
    ['datosPersonales','Exposición (desconocida, descartada, confirmada) o -','opcional'],
    ['evidenciaIncidente','IDs de fuentes que acreditan el incidente','lista'],
    ['evidenciaExposicion','IDs de fuentes que acreditan o descartan la exposición','lista'],
    ['evidenciaNexo','IDs de fuentes que respaldan el vínculo con Guatemala','lista'],
    ['categorias','IDs de categorías acreditadas','lista'],
    ['fechaIncidente','Fecha del incidente (opcional)','opcional'],
    ['fechaPublicacion','Fecha del primer aviso público (obligatoria en confirmado)','opcional'],
    ['riesgo','Riesgo (muy-alto, alto, medio, bajo, sin-evaluar, no-aplica) o -','opcional'],
    ['fundamentoRiesgo','Fundamento de la valoración (o - si no consta)','opcional'],
  ],
}

function verRevision(vista, id, numero) {
  const r = numero ? vista.catalogo.versiones.get(id+'@'+numero) : vista.catalogo.recientes.get(id)
  if (!r) throw Error('No existe esa revisión.')
  return r
}
function mostrarDiff(anterior,nuevo) {
  for (const {campo,antes,despues} of diferencias(anterior,nuevo)) {
    console.log(campo + ': ' + formato(antes) + ' → ' + formato(despues))
  }
}
function seguimientoActual(vista, ident) {
  return vista.cambios.findLast(c => c.registro.id === ident)?.seguimiento ?? null
}
function limitaEnsayo(r) {
  if (prueba && (!r.id.startsWith('prueba-') || r.tipo === 'fuente' && !new URL(r.datos.url).hostname.endsWith('.invalid'))) {
    throw Error('En un ensayo usa IDs con prueba- y fuentes ficticias del dominio .invalid.')
  }
}
async function editarCifras(datos, preguntar, buscarFuente) {
  const cifras = { ...datos.cifras }
  if (datos.personas != null && !cifras['personas-guatemala']) {
    console.log('Personas de P04 sin ámbito ni cita estructurados: ' + datos.personas + '. Guárdalas sin reclasificar si no tienes evidencia.')
  }
  for (;;) {
    const unidad = await preguntar('Unidad (personas, cuentas, registros; - para terminar)', '-')
    if (unidad === '-') break
    if (!unidadesCifra.includes(unidad)) throw Error('Unidad de cifra inválida.')
    const ambito = await preguntar('Ámbito documentado (guatemala, global, sin-especificar)')
    if (!ambitosCifra.includes(ambito)) throw Error('Ámbito de cifra inválido.')
    const clave = unidad + '-' + ambito
    const previa = cifras[clave]
    const precision = await preguntar('Precisión (exacta, aproximada, minima, desconocida; - para quitar)', previa?.precision)
    if (precision === '-') {
      delete cifras[clave]
      if (clave === 'personas-guatemala') datos.personas = null
      continue
    }
    if (!precisionesCifra.includes(precision)) throw Error('Precisión de cifra inválida.')
    const cifra = { precision }
    const usaPersonas = clave === 'personas-guatemala' && precision === 'exacta'
    const cantidadAnterior = previa?.valor ?? (previa?.precision === 'exacta' && clave === 'personas-guatemala' ? datos.personas : null)
    if (precision !== 'desconocida') {
      const entrada = await preguntar('Cantidad entera sin separadores', cantidadAnterior?.toString())
      const valor = Number(entrada)
      if (!/^\d+$/.test(entrada) || !Number.isSafeInteger(valor)) throw Error('Ingresa una cantidad entera no negativa.')
      if (usaPersonas) datos.personas = valor
      else cifra.valor = valor
    }
    if (clave === 'personas-guatemala' && !usaPersonas) datos.personas = null
    const fuente = await preguntar('ID de fuente de la cifra (- solo si es desconocida)', previa?.fuente ?? (precision === 'desconocida' ? '-' : undefined))
    if (fuente !== '-') {
      const revision = fuente === previa?.fuente ? previa.revisionFuente : buscarFuente(fuente)?.numero
      const entrada = await preguntar('Número de revisión de esa fuente', revision?.toString())
      const numero = Number(entrada)
      if (!/^\d+$/.test(entrada) || !Number.isSafeInteger(numero) || numero < 1) throw Error('Revisión de fuente inválida.')
      cifra.fuente = fuente
      cifra.revisionFuente = numero
    } else if (precision !== 'desconocida') throw Error('Una cifra conocida exige fuente documental.')
    cifras[clave] = cifra
  }
  if (Object.keys(cifras).length) datos.cifras = cifras
  else delete datos.cifras
}

async function operar() {
  const rl = createInterface({ input:process.stdin, output:process.stdout, terminal:!!process.stdin.isTTY })
  const lineas = rl[Symbol.asyncIterator]()
  const preguntar = async (pregunta, sugerida) => {
    process.stdout.write(pregunta + (sugerida !== undefined ? ' ['+sugerida+']' : '') + ': ')
    const r = await lineas.next()
    if (r.done) throw Error('Entrada terminada. No se guardó la operación.')
    return r.value.trim() || sugerida || ''
  }
  const vista = desde()
  const cambios = []
  try {
    for (;;) {
      const accion = await preguntar('Acción (nuevo, editar, seguimiento, restaurar, guardar, cancelar)', 'nuevo')
      if (accion === 'cancelar') return console.log('Operación cancelada.')
      if (accion === 'guardar') break
      if (!['nuevo','editar','seguimiento','restaurar'].includes(accion)) throw Error('Acción desconocida.')
      const ident = await preguntar('Identificador estable')
      if (cambios.some(c => c.registro.id === ident)) throw Error('Ese ID ya fue preparado en esta operación.')
      const anterior = vista.catalogo.recientes.get(ident)
      if (accion === 'nuevo' ? anterior : !anterior) throw Error(accion === 'nuevo' ? 'El ID ya existe.' : 'El ID no existe.')
      const tipo = anterior?.tipo ?? await preguntar('Tipo (brecha, entidad, fuente, sector, categoria)')
      if (!tipos.includes(tipo)) throw Error('Tipo fuera de P06C.')
      let datos = { ...anterior?.datos }
      const claveOrigen = tipo === 'brecha' ? anterior?.claveOrigen ?? await preguntar('Clave estable del incidente',ident) : null
      if (accion === 'restaurar') {
        const numero = Number(await preguntar('Número de la revisión anterior que quieres recuperar'))
        if (!Number.isSafeInteger(numero) || numero < 1 || numero >= anterior.numero) {
          throw Error('Elige una revisión anterior existente.')
        }
        datos = { ...verRevision(vista, ident, numero).datos }
      }
      if (accion === 'nuevo' || accion === 'editar') {
        console.log('Intro conserva el valor sugerido. Escribe - para quitar un campo opcional o vaciar una lista.')
        for (const [k, etiqueta, clase] of campos[tipo]) {
          const anterior = datos[k]
          const material = clase === 'bool' && diferencias(vista.catalogo.recientes.get(ident)?.datos, datos)
            .some(d => d.campo !== 'verificada')
          const sugerida = clase === 'bool' ? (anterior && !material ? 's' : 'n') : clase === 'lista' ? (anterior ?? []).join(',') : anterior
          const v = await preguntar(etiqueta,sugerida === null ? undefined : sugerida)
          if (clase === 'bool' && !['s','n'].includes(v)) throw Error('Responde s o n.')
          if (clase === 'opcional' && (!v || v === '-')) delete datos[k]
          else datos[k] = clase === 'bool' ? v === 's' : clase === 'lista' ? (v === '-' ? [] : v.split(',').map(x=>x.trim()).filter(Boolean)) : v
        }
        if (tipo === 'brecha') {
          datos.guias ??= []
          datos.confirmacion = clasificacion(datos)
          const respuesta = await preguntar('¿Registrar o modificar cifras de alcance? (s/n)', 'n')
          if (!['s','n'].includes(respuesta)) throw Error('Responde s o n.')
          if (respuesta === 's') {
            await editarCifras(datos, preguntar, fuente =>
              cambios.find(c => c.registro.id === fuente)?.registro ?? vista.catalogo.recientes.get(fuente))
          }
        }
      }
      const previaFecha = seguimientoActual(vista,ident) ?? '-'
      const fecha = await preguntar('Próxima revisión (AAAA-MM-DD o -)',previaFecha)
      const motivo = await preguntar('Motivo del cambio')
      const registro = { id:ident,tipo,claveOrigen,numero:(anterior?.numero ?? 0)+1,estado:'borrador',datos,nota:motivo }
      limitaEnsayo(registro)
      cambios.push({ registro, motivo, seguimiento:fecha === '-' ? null : fecha })
      console.log('Preparado ' + ident + '@' + registro.numero + '. Puedes añadir otro cambio.')
    }
    const propuesto = prepararCambios(vista,cambios)
    const confirmados = new Set()
    for (const c of cambios) {
      const r = c.registro
      console.log('\n' + r.id + '@' + r.numero + ' · borrador · ' + c.motivo)
      mostrarDiff(vista.catalogo.recientes.get(r.id)?.datos,r.datos)
      console.log('Próxima revisión: ' + (c.seguimiento ?? 'sin fecha'))
      const posibles = candidatos(r,propuesto)
      if (posibles.length) {
        console.log('Posibles duplicados: ' + posibles.map(p=>p.id).join(', '))
        if (await preguntar('Escribe DISTINTO solo si comprobaste que deben permanecer separados') !== 'DISTINTO') {
          return console.log('Consulta los candidatos. No se guardó la operación.')
        }
        confirmados.add(r.id)
      }
    }
    if (await preguntar('Escribe GUARDAR para registrar toda la operación como borrador') !== 'GUARDAR') {
      return console.log('No se guardó la operación.')
    }
    console.log('Operación '+guardar(carpeta,base,vista,cambios,confirmados)+' guardada.')
  } finally { rl.close() }
}

function listar(vista, tipo) {
  const clase = ['empresa','institucion-publica'].includes(tipo) ? tipo : null
  const tipoBuscado = clase ? 'entidad' : tipo
  if (tipoBuscado && !tipos.includes(tipoBuscado)) throw Error('Tipo fuera de P06C.')
  for (const r of vista.catalogo.recientes.values()) {
    if (!tipos.includes(r.tipo) || tipoBuscado && r.tipo !== tipoBuscado || clase && r.datos.clase !== clase) continue
    console.log(r.id+'@'+r.numero+' · '+(r.tipo === 'entidad' ? r.datos.clase : r.tipo)+' · '+r.estado+' · '+formato(r.datos.titulo ?? r.datos.nombre))
  }
}
function pendientes(vista, corte = isoHoy()) {
  if (!fechaValida(corte) || corte.length !== 10) throw Error('Usa AAAA-MM-DD.')
  const tareas = [...vista.catalogo.recientes.values()].filter(r => tipos.includes(r.tipo) &&
    (r.estado === 'borrador' || r.estado === 'revision' || seguimientoActual(vista,r.id) != null))
  if (!tareas.length) console.log('Sin pendientes.')
  for (const r of tareas.sort((x,y)=>(seguimientoActual(vista,x.id)??'~').localeCompare(seguimientoActual(vista,y.id)??'~'))) {
    const seguimiento = seguimientoActual(vista,r.id)
    console.log(r.id+'@'+r.numero+' · '+r.estado+' · '+
      (seguimiento ? seguimiento + (seguimiento <= corte ? ' · toca revisar' : ' · programado') : 'sin fecha'))
  }
}
try {
  if (comando === 'ayuda') console.log(ayuda)
  else if (comando === 'operar') await operar()
  else {
    const vista = desde()
    if (comando === 'demostracion') {
      if (!prueba) throw Error('La demostración requiere -Demo con un nombre.')
      pruebaEditorial(carpeta,base,vista,pendientes,mostrarDiff)
    } else if (comando === 'listar') listar(vista,id)
    else if (comando === 'ver') {
      const r = verRevision(vista,id,a)
      console.log(r.id+'@'+r.numero+' · '+r.tipo+' · '+r.estado)
      for (const [campo,valor] of Object.entries(r.datos)) console.log(campo+': '+formato(valor))
    } else if (comando === 'historial') {
      verRevision(vista,id)
      for (const r of [...vista.catalogo.versiones.values()].filter(r=>r.id===id).sort((x,y)=>x.numero-y.numero)) {
        const c = vista.cambios.find(c=>c.registro.id===id && c.registro.numero===r.numero)
        console.log(id+'@'+r.numero+' · '+r.estado+' · '+formato(r.nota ?? 'revisión de base')+
          (c ? ' · '+c.fecha+' · próxima: '+(c.seguimiento??'sin fecha') : ''))
      }
    } else if (comando === 'diff') {
      if (!a || !b) throw Error('Indica ID y las dos revisiones.')
      const conSeguimiento = numero => {
        const r = verRevision(vista,id,numero)
        const fecha = vista.cambios.find(c => c.registro.id === id && c.registro.numero === r.numero)?.seguimiento
        return { ...r, seguimiento:fecha ?? null }
      }
      mostrarDiff(conSeguimiento(a),conSeguimiento(b))
    } else if (comando === 'pendientes') pendientes(vista,id)
    else if (comando === 'estado') console.log(vista.numero+' operaciones verificadas; '+vista.temporales+' temporales sin confirmar (se ignoran).')
    else throw Error(ayuda)
  }
} catch (error) {
  console.error(error.message)
  process.exitCode=1
}
