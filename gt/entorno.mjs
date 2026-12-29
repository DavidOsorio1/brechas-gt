import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { escenario } from './pruebas/escenarios.mjs'
import { catalogar, materializar, materializarD1, preparar, proyectarRevision, validarBrecha } from './registro.mjs'
import { jurisdiccionGt } from './jurisdicciones.mjs'
import { consultarTema } from './consultas.mjs'
import { leerDepositoAusencias } from './deposito-ausencias.mjs'
import { leerGuiasEditoriales, vistaEditorial } from './editorial-ausencias.mjs'
import { abrir, baseEditorial, carpetaEditorial, tipos } from './editorial-catalogo.mjs'
import { referencias } from './esquema.mjs'

const desdePlugin = createRequire(import.meta.resolve('@cloudflare/vite-plugin'))
const local = new URL('../.gt-local/', import.meta.url)
const privado = new URL('../../CONTROL/P04-datos/', import.meta.url)

export function entradaLocal(env = process.env) {
  const modo = env.REGISTRO
  if (modo === 'gt-prueba') {
    if (env.GT_LOTE) throw new Error('GT_LOTE solo corresponde a gt-publicable')
    const nombre = env.GT_ESCENARIO ?? 'varios'
    return { modo, entrada: escenario(nombre), nombre }
  }
  if (modo === 'gt-publicable') {
    if (!env.GT_LOTE || env.GT_ESCENARIO) throw new Error('gt-publicable necesita GT_LOTE y un lote exacto aprobado')
    const entrada = JSON.parse(readFileSync(env.GT_LOTE, 'utf8'))
    const plan = preparar(entrada, modo)
    // La base de la salida aprobada solo contiene las versiones elegidas.
    return { modo, entrada: { ...entrada, registros: plan.registros }, nombre: plan.lote.huella }
  }
  throw new Error('Elige REGISTRO=gt-prueba o REGISTRO=gt-publicable. Para España usa muestra con los comandos originales.')
}

export async function conD1(nombre, operar, opciones = {}) {
  if (!/^[a-z0-9-]+$/.test(nombre)) throw new Error('Identificador D1 local inválido')
  const { Miniflare, convertV4MiniflareOptions, Log, LogLevel } = desdePlugin('miniflare')
  // workerd abre SQLite y sus archivos auxiliares bajo esta ruta. En Windows, el
  // TEMP del anfitrión puede ser demasiado profundo para el almacenamiento D1.
  if (opciones.persistir === false) mkdirSync(local, { recursive: true })
  const temporal = opciones.persistir === false
    ? mkdtempSync(fileURLToPath(new URL('d1-tmp-', local)))
    : null
  let mf
  try {
    mf = new Miniflare(convertV4MiniflareOptions({
      modules: true,
      script: 'export default { fetch() { return new Response(null, { status: 404 }) } }',
      compatibilityDate: '2026-12-10',
      host: '127.0.0.1',
      port: 0,
      cf: false,
      log: new Log(LogLevel.WARN),
      d1Databases: { REGISTRO_GT: nombre },
      resourcePersistencePath: temporal ?? fileURLToPath(new URL('d1/' + nombre + '/', opciones.privado ? privado : local)),
    }))
    return await operar(await mf.getD1Database('REGISTRO_GT'))
  } finally {
    try {
      await mf?.dispose()
    } finally {
      if (temporal) rmSync(temporal, { recursive: true, force: true, maxRetries: 3 })
    }
  }
}

// Solo se invoca en un servidor de revisión en loopback. No prepara un lote publicable.
export function cargarRevisionIntegrada() {
  const documento = leerDepositoAusencias()
  const presentacion = JSON.parse(readFileSync(new URL('ausencias-presentacion-r2.json', privado), 'utf8'))
  const { registro: cronologias } = vistaEditorial(documento, presentacion)
  const guias = leerGuiasEditoriales()
  const jurisdiccion = { id:'gt', tipo:'jurisdiccion', numero:1, estado:'aprobado', datos:jurisdiccionGt() }
  const corte = documento.fechaVerificacion
  const base = materializar({
    modo:'gt-prueba', registros:[jurisdiccion],
    lote:{ id:'revision-integrada', fechaCorte:corte, seleccion:[{id:'gt', numero:1}] },
  }, 'gt-prueba')
  const tema = cronologias.tema.map(({ notaEditorial: _nota, ...visible }) => visible)
  const registro = { ...base, ...cronologias, tema, guia:guias.guia,
    fuente:[...new Map([...cronologias.fuente, ...guias.fuente].map(f => [f.id, f])).values()] }
  const archivo = new URL('revision-casos.json', privado)
  const seguimientos = {}
  if (existsSync(archivo)) {
    const { seleccion } = JSON.parse(readFileSync(archivo, 'utf8'))
    const { catalogo, cambios } = abrir(carpetaEditorial, baseEditorial())
    const vistos = new Set()
    const revisiones = seleccion.map(({ id, numero }) => {
      const revision = catalogo.versiones.get(id + '@' + numero)
      const actual = catalogo.recientes.get(id)
      if (!revision || !tipos.includes(revision.tipo) || actual.estado === 'retirado' ||
          revision.tipo === 'brecha' && (revision.datos.investigacion !== 'confirmado' || actual.datos.investigacion !== 'confirmado') ||
          vistos.has(id) || id.startsWith('prueba-')) throw Error('Selección local inválida: ' + id)
      vistos.add(id)
      return revision
    })
    const porId = new Map(revisiones.map(r => [r.id, r]))
    for (const revision of revisiones) {
      if (revision.tipo === 'brecha') validarBrecha(revision, porId, jurisdiccion.datos, { exigirInvestigacion: true })
      for (const ref of referencias(revision.datos)) {
        if (!vistos.has(ref.id) && !registro[ref.tipo]?.some(fila => fila.id === ref.id)) {
          throw Error('Falta una dependencia de revisión local: ' + ref.id)
        }
      }
      registro[revision.tipo].push(proyectarRevision(revision))
      const cambio = cambios.find(c => c.registro.id === revision.id && c.registro.numero === revision.numero)
      if (revision.tipo === 'brecha' && cambio?.seguimiento) seguimientos[revision.id] = cambio.seguimiento
    }
  }
  const version = createHash('sha256').update(JSON.stringify({ registro, seguimientos })).digest('hex')
  return { ...registro, seguimientos, lote:{ ...base.lote, prueba:false, version } }
}

export async function cargarRegistroLocal() {
  const { modo, entrada, nombre } = entradaLocal()
  // Los escenarios P05B-R1 retiran los ejemplos de auxilios sin reescribir los almacenes de P05B.
  const escenarioId = modo === 'gt-prueba' && nombre.startsWith('p05b') ? nombre + '-r1' : nombre
  return conD1(modo + '-' + escenarioId, db => materializarD1(entrada, modo, db), {
    persistir: modo !== 'gt-publicable',
  })
}

export async function cargarBorradores() {
  const documento = leerDepositoAusencias()
  if (documento.jurisdiccion !== 'gt' || !Array.isArray(documento.registros) ||
      documento.registros.some((r) => r.estado !== 'borrador')) throw new Error('El archivo privado solo puede contener borradores GT')
  const jurisdiccion = { id: 'gt', tipo: 'jurisdiccion', numero: 1, estado: 'borrador', datos: jurisdiccionGt() }
  const registros = [jurisdiccion, ...documento.registros]
  const catalogo = catalogar(registros)
  if (catalogo.versiones.size !== registros.length) throw new Error('Hito o revisión histórica duplicados')
  const entrada = {
    modo: 'gt-prueba', registros,
    lote: { id: 'prueba-privada-sin-seleccion', fechaCorte: documento.fechaVerificacion, seleccion: [] },
  }
  // Solo este comando accede al depósito editorial. No comparte el identificador de la base pública.
  return conD1('gt-editorial-ausencias', async (db) => {
    await guardarPrivado(entrada, db)
    const resultado = await db.prepare('SELECT tipo, COUNT(*) AS total FROM registro GROUP BY tipo ORDER BY tipo').all()
    const iniciativas = [...catalogo.recientes.values()].filter(r => r.tipo === 'instrumento' && r.datos.clase === 'iniciativa').length
    const clases = ['tema','instrumento','hito','componente','evaluacion']
    const consulta = Object.fromEntries(clases.map((tipo) => [tipo, [...catalogo.recientes.values()].filter((r) => r.tipo === tipo &&
      r.id !== 'hist-4054' && r.datos.certeza !== 'sin-verificar').map((r) => ({ id: r.id, ...r.datos }))]))
    consulta.lote = { fechaCorte: documento.fechaVerificacion }
    const temas = consulta.tema.map(({ id, titulo }) => ({ titulo, ...consultarTema(consulta, id).indicadores }))
    return { clases: resultado.results, iniciativas, temas }
  }, { privado: true })
}

async function guardarPrivado(entrada, db) {
  // No hay un manifiesto aprobable: todos los registros son borradores.
  const { migrarD1, instrucciones, leerRevisionesD1 } = await import('./registro.mjs')
  await migrarD1(db)
  const catalogo = catalogar([...await leerRevisionesD1(db), ...entrada.registros])
  const lote = { ...entrada.lote, modo: entrada.modo, huella: 'uso-editorial-sin-proyeccion' }
  await db.batch(instrucciones({ catalogo, registros: [], lote }).map(([sql, args]) => db.prepare(sql).bind(...args)))
}
