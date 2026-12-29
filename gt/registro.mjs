import { camposPublicos, proyectarRevision } from './proyeccion.mjs'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
import { DatabaseSync } from 'node:sqlite'
import { abiertas, fechaValida, referencias, validarRegistro } from './esquema.mjs'

const carpeta = new URL('./migraciones/', import.meta.url)
export const migraciones = readdirSync(carpeta).filter((nombre) => nombre.endsWith('.sql')).sort()
  .map((nombre) => ({ nombre, sql: readFileSync(new URL(nombre, carpeta), 'utf8') }))

const clave = ({ id, numero }) => id + '@' + numero
const hash = (valor) => createHash('sha256').update(JSON.stringify(valor)).digest('hex')
const canon = (valor) => Array.isArray(valor) ? valor.map(canon) :
  valor && typeof valor === 'object'
    ? Object.fromEntries(Object.keys(valor).sort().map((campo) => [campo, canon(valor[campo])]))
    : valor
const huella = (valor) => hash(canon(valor))
const crearMigraciones = 'CREATE TABLE IF NOT EXISTS migracion_gt (nombre TEXT PRIMARY KEY NOT NULL, huella TEXT NOT NULL) STRICT'
const guardarMigracion = 'INSERT INTO migracion_gt (nombre, huella) VALUES (?,?)'
function verificarMigracion(nombre, anterior, actual) {
  if (anterior && anterior.huella !== actual) throw new Error('La migración aplicada cambió: ' + nombre)
}

export async function migrarD1(db) {
  await db.prepare(crearMigraciones).run()
  for (const { nombre, sql } of migraciones) {
    const anterior = await db.prepare('SELECT huella FROM migracion_gt WHERE nombre=?').bind(nombre).first()
    const actual = hash(sql)
    verificarMigracion(nombre, anterior, actual)
    if (anterior) continue
    const pasos = sql.split(';').map((parte) => parte.trim()).filter(Boolean).map((sentencia) => db.prepare(sentencia))
    await db.batch([...pasos, db.prepare(guardarMigracion).bind(nombre, actual)])
  }
}
const porId = (a, b) => a.id.localeCompare(b.id)
const fixtureId = /(^|-)fictici[oa]s?(?:-|$)|^prueba-/

export function catalogar(registros) {
  const identidades = new Map()
  const versiones = new Map()
  const recientes = new Map()
  const origenes = new Map()
  for (const registro of registros) {
    validarRegistro(registro)
    const { id, tipo, claveOrigen = null, numero, estado, datos, nota = null } = registro
    const previa = identidades.get(id)
    if (previa && (previa.tipo !== tipo || previa.claveOrigen !== claveOrigen)) throw new Error('Identidad incompatible: ' + id)
    if (claveOrigen && origenes.has(claveOrigen) && origenes.get(claveOrigen) !== id) {
      throw new Error('Incidente duplicado: ' + claveOrigen)
    }
    if (claveOrigen) origenes.set(claveOrigen, id)
    identidades.set(id, { id, tipo, claveOrigen })
    const canonica = { id, tipo, claveOrigen, numero, estado, datos: canon(datos), nota }
    const version = versiones.get(clave(canonica))
    if (version && huella(version) !== huella(canonica)) throw new Error('Revisión inmutable: ' + clave(canonica))
    versiones.set(clave(canonica), canonica)
    if ((recientes.get(id)?.numero ?? 0) < numero) recientes.set(id, canonica)
  }
  for (const revision of versiones.values()) {
    for (const ref of referencias(revision.datos)) {
      if (identidades.get(ref.id)?.tipo !== ref.tipo) throw new Error('Referencia inválida: ' + revision.id + ' → ' + ref.id)
    }
    for (const cifra of Object.values(revision.datos.cifras ?? {})) {
      if (!cifra.fuente) continue
      const fuente = versiones.get(cifra.fuente + '@' + cifra.revisionFuente)
      if (!fuente || cifra.precision !== 'desconocida' && (!fuente.datos.verificada || fuente.estado === 'retirado')) {
        throw new Error('La cifra requiere una revisión de fuente válida y, si es conocida, verificada: ' + revision.id)
      }
    }
    if (revision.tipo === 'rectificacion' && !versiones.has(revision.datos.brecha + '@' + revision.datos.revisionAfectada)) {
      throw new Error('Revisión de brecha inexistente: ' + revision.id)
    }
  }
  return { identidades, versiones, recientes }
}

export function preparar(entrada, modo, anteriores = []) {
  if (!['gt-prueba', 'gt-publicable'].includes(modo) || entrada?.modo !== modo ||
      !Array.isArray(entrada.registros) || !Array.isArray(entrada.lote?.seleccion) ||
      !/^[a-z0-9-]+$/.test(entrada.lote.id ?? '') ||
      !fechaValida(entrada.lote.fechaCorte) || entrada.lote.fechaCorte.length !== 10) {
    throw new Error('Se requiere un lote explícito y compatible con ' + modo)
  }
  const catalogo = catalogar([...anteriores, ...entrada.registros])
  const seleccion = new Map()
  for (const ref of entrada.lote.seleccion) {
    const version = catalogo.versiones.get(clave(ref))
    const anterior = catalogo.recientes.get(ref.id)
    if (!version || !abiertas.has(version.estado) || seleccion.has(ref.id) ||
        anterior.estado === 'retirado' ||
        version.tipo === 'brecha' && anterior.datos.investigacion && anterior.datos.investigacion !== 'confirmado' ||
        anterior.estado === 'restaurado' && anterior.numero !== version.numero) {
      throw new Error('Revisión no publicable: ' + clave(ref))
    }
    seleccion.set(ref.id, version)
  }
  const registros = [...seleccion.values()].sort(porId)
  if (modo === 'gt-publicable' && registros.some(({ id, datos }) =>
    fixtureId.test(id) || (datos.url && /(^|\.)(?:invalid|test|localhost|example)$|^example\.(?:com|net|org)$/.test(new URL(datos.url).hostname)),
  )) throw new Error('Una revisión de prueba no puede publicarse')
  const jur = registros.filter(({ tipo }) => tipo === 'jurisdiccion')
  if (jur.length !== 1) throw new Error('Se requiere una jurisdicción por lote')
  if (!jur[0].datos.ausencias && registros.some(({ tipo }) => ['tema','instrumento','hito','componente','evaluacion'].includes(tipo))) {
    throw new Error('Ausencias está deshabilitado para este lote')
  }
  const jurisdiccion = jur[0].id
  for (const r of registros) {
    const { datos, tipo } = r
    for (const ref of referencias(datos)) {
      if (!seleccion.has(ref.id)) throw new Error('Dependencia sin aprobar: ' + r.id + ' → ' + ref.id)
    }
    if (datos.jurisdiccion && datos.jurisdiccion !== jurisdiccion) throw new Error('Jurisdicción incompatible: ' + r.id)
    if (tipo === 'fuente' && !datos.verificada) throw new Error('Fuente sin verificar: ' + r.id)
    if (tipo === 'brecha') {
      for (const cifra of Object.values(datos.cifras ?? {})) {
        if (cifra.fuente && seleccion.get(cifra.fuente)?.numero !== cifra.revisionFuente) {
          throw new Error('La revisión de fuente de la cifra no coincide: ' + r.id)
        }
      }
      validarBrecha(r, seleccion, jur[0].datos, { exigirInvestigacion: modo === 'gt-publicable' })
      for (const { guia, seccion } of datos.seccionesGuias ?? []) {
        if (!seleccion.get(guia)?.datos.secciones?.some(s => s.id === seccion)) {
          throw new Error('Apartado de guía ausente en el lote: ' + r.id)
        }
      }
    }
    if (tipo === 'hito' && (!jur[0].datos.etapas.includes(datos.etapa) || !datos.fuentes.length || datos.certeza === 'sin-verificar')) {
      throw new Error('Hito sin respaldo o etapa inválida: ' + r.id)
    }
    if (['guia','respuesta','rectificacion','instrumento','componente','evaluacion'].includes(tipo) && !datos.fuentes.length) {
      throw new Error('Falta evidencia: ' + r.id)
    }
    if (tipo === 'evaluacion') {
      const opciones = datos.eje === 'juridico' ? jur[0].datos.estadosJuridicos : jur[0].datos.estadosOperativos
      if (!opciones.includes(datos.estado) || datos.componente && seleccion.get(datos.componente).datos.instrumento !== datos.instrumento) {
        throw new Error('Evaluación incompatible: ' + r.id)
      }
      if (datos.estado !== 'sin-verificar' && datos.certeza === 'sin-verificar') {
        throw new Error('Afirmación de estado sin verificar: ' + r.id)
      }
    }
  }
  const lote = { id: entrada.lote.id, modo, fechaCorte: entrada.lote.fechaCorte }
  return { catalogo, registros, lote: { ...lote, huella: huella({ ...lote, registros }) } }
}

function corroborada(ids, seleccion) {
  const fuentes = ids.map(id => seleccion.get(id).datos)
  const prensa = fuentes.filter(({ clase }) => clase === 'periodistica')
  return fuentes.some(({ clase }) => clase === 'primaria' || clase === 'tecnica') ||
    new Set(prensa.map(({ independencia }) => independencia)).size >= 2 &&
    new Set(prensa.map(({ url }) => url)).size >= 2
}

export function validarBrecha({ id, datos }, seleccion, jurisdiccion, { exigirInvestigacion = false } = {}) {
  const nueva = datos.investigacion != null
  const referencias = [
    ...datos.evidenciaExposicion, ...datos.evidenciaNexo, ...(datos.evidenciaIncidente ?? []),
    ...(datos.evidenciaTerritorial ?? []),
  ]
  if (datos.confirmacion === 'alegada' || exigirInvestigacion && !nueva ||
      nueva && (datos.investigacion !== 'confirmado' || !datos.afectacion?.length || !datos.fechaPublicacion) ||
      !datos.evidenciaNexo.length || referencias.some(fuente =>
        !datos.fuentes.includes(fuente) || !seleccion.get(fuente)?.datos.verificada ||
        seleccion.get(fuente).estado === 'retirado') ||
      !corroborada(nueva ? datos.evidenciaIncidente ?? [] : datos.evidenciaExposicion, seleccion) ||
      nueva && datos.datosPersonales !== 'desconocida' && !corroborada(datos.evidenciaExposicion, seleccion)) {
    throw new Error('Evidencia editorial insuficiente: ' + id)
  }
  if (datos.departamento && (!jurisdiccion.departamentos.includes(datos.departamento) || !datos.evidenciaTerritorial?.length)) {
    throw new Error('Departamento sin evidencia o fuera del catálogo: ' + id)
  }
}

export function instrucciones({ catalogo, registros, lote }) {
  const ordenes = []
  const agregar = (sql, ...args) => ordenes.push([sql, args])
  for (const r of catalogo.identidades.values()) {
    agregar('INSERT INTO registro (id,tipo,clave_origen) VALUES (?,?,?) ON CONFLICT(id) DO UPDATE SET tipo=CASE WHEN registro.tipo=excluded.tipo AND registro.clave_origen IS excluded.clave_origen THEN registro.tipo ELSE NULL END', r.id, r.tipo, r.claveOrigen)
  }
  for (const r of catalogo.versiones.values()) {
    agregar('INSERT INTO revision (id,numero,estado,datos,nota) VALUES (?,?,?,?,?) ON CONFLICT(id,numero) DO UPDATE SET estado=CASE WHEN revision.estado=excluded.estado AND revision.datos=excluded.datos AND revision.nota IS excluded.nota THEN revision.estado ELSE NULL END', r.id, r.numero, r.estado, JSON.stringify(r.datos), r.nota)
    for (const ref of referencias(r.datos)) {
      agregar('INSERT OR IGNORE INTO relacion (origen,numero,destino,campo) VALUES (?,?,?,?)', r.id, r.numero, ref.id, ref.campo)
    }
  }
  agregar('INSERT INTO lote (id,modo,fecha_corte,huella) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET huella=CASE WHEN lote.huella=excluded.huella THEN lote.huella ELSE NULL END', lote.id, lote.modo, lote.fechaCorte, lote.huella)
  for (const { id, numero } of registros) {
    agregar('INSERT INTO seleccion (lote,id,numero) VALUES (?,?,?) ON CONFLICT(lote,id) DO UPDATE SET numero=CASE WHEN seleccion.numero=excluded.numero THEN seleccion.numero ELSE NULL END', lote.id, id, numero)
  }
  return ordenes
}

const consultaRevisiones = 'SELECT r.id, r.tipo, r.clave_origen AS claveOrigen, v.numero, v.estado, v.datos, v.nota FROM registro r JOIN revision v ON v.id=r.id'
const consultaSeleccion = consultaRevisiones + ' JOIN seleccion s ON s.id=v.id AND s.numero=v.numero WHERE s.lote=?'
const interpretar = (filas) => filas.map((r) => ({ ...r, datos: JSON.parse(r.datos) }))

export function materializar(entrada, modo, db = new DatabaseSync(':memory:')) {
  try {
    db.exec(crearMigraciones)
    for (const { nombre, sql } of migraciones) {
      const anterior = db.prepare('SELECT huella FROM migracion_gt WHERE nombre=?').get(nombre)
      const actual = hash(sql)
      verificarMigracion(nombre, anterior, actual)
      if (anterior) continue
      db.exec('BEGIN IMMEDIATE')
      try {
        db.exec(sql)
        db.prepare(guardarMigracion).run(nombre, actual)
        db.exec('COMMIT')
      } catch (error) {
        db.exec('ROLLBACK')
        throw error
      }
    }
    db.exec('BEGIN IMMEDIATE')
    try {
      const plan = preparar(entrada, modo, interpretar(db.prepare(consultaRevisiones).all()))
      const anterior = db.prepare('SELECT huella FROM lote WHERE id=?').get(plan.lote.id)
      if (anterior && anterior.huella !== plan.lote.huella) throw new Error('Lote inmutable: ' + plan.lote.id)
      for (const [sql, args] of instrucciones(plan)) db.prepare(sql).run(...args)
      const proyeccion = proyectar(plan.lote, interpretar(db.prepare(consultaSeleccion).all(plan.lote.id)))
      db.exec('COMMIT')
      return proyeccion
    } catch (error) {
      db.exec('ROLLBACK')
      throw error
    }
  } finally {
    if (arguments.length < 3) db.close()
  }
}

export async function leerRevisionesD1(db) {
  return interpretar((await db.prepare(consultaRevisiones).all()).results)
}

export async function materializarD1(entrada, modo, db) {
  await migrarD1(db)
  const anteriores = await leerRevisionesD1(db)
  const plan = preparar(entrada, modo, anteriores)
  const anterior = await db.prepare('SELECT huella FROM lote WHERE id=?').bind(plan.lote.id).first()
  if (anterior && anterior.huella !== plan.lote.huella) throw new Error('Lote inmutable: ' + plan.lote.id)
  await db.batch(instrucciones(plan).map(([sql, args]) => db.prepare(sql).bind(...args)))
  return proyectar(plan.lote, interpretar((await db.prepare(consultaSeleccion).bind(plan.lote.id).all()).results))
}

export { proyectarRevision } from './proyeccion.mjs'

export function proyectar(lote, registros) {
  if (huella({ id: lote.id, modo: lote.modo, fechaCorte: lote.fechaCorte, registros: [...registros].sort(porId) }) !== lote.huella) {
    throw new Error('La selección no coincide con la versión aprobada del lote')
  }
  const salida = Object.fromEntries(Object.keys(camposPublicos).map((tipo) => [tipo, []]))
  for (const fila of [...registros].sort(porId)) {
    salida[fila.tipo].push(proyectarRevision(fila))
  }
  return { lote: { id: lote.id, fechaCorte: lote.fechaCorte, version: lote.huella, prueba: lote.modo === 'gt-prueba' }, ...salida }
}
