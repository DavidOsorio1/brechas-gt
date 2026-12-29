import { createHash, randomUUID } from 'node:crypto'
import { closeSync, fsyncSync, mkdirSync, openSync, readdirSync, readFileSync, renameSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { jurisdiccionGt } from './jurisdicciones.mjs'
import { leerDepositoAusencias } from './deposito-ausencias.mjs'
import { catalogar, validarBrecha } from './registro.mjs'
import { fechaValida } from './esquema.mjs'

const deposito = new URL('../../CONTROL/P04-datos/', import.meta.url)
export const carpetaEditorial = fileURLToPath(new URL('p06c-catalogo/', deposito))
export const baseEditorial = () => [
  { id:'gt', tipo:'jurisdiccion', numero:1, estado:'borrador', datos:jurisdiccionGt() },
  ...leerDepositoAusencias().registros,
  ...JSON.parse(readFileSync(new URL('guias-borradores.json', deposito), 'utf8')).registros,
]

export const tipos = ['brecha', 'entidad', 'fuente', 'sector', 'categoria']
const operacion = /^\d{8}$/
const normal = s => s.normalize('NFD').replace(/\p{M}/gu,'').trim().replace(/\s+/g,' ').toLowerCase()
function canon(valor) {
  if (Array.isArray(valor)) return valor.map(canon)
  if (valor && typeof valor === 'object') {
    return Object.fromEntries(Object.keys(valor).sort().map(k => [k, canon(valor[k])]))
  }
  return valor
}
const huella = valor => createHash('sha256').update(JSON.stringify(canon(valor))).digest('hex')
const nombre = n => String(n).padStart(8,'0')
const dia = valor => fechaValida(valor) && valor.length === 10

export function abrir(carpeta, base) {
  mkdirSync(carpeta, { recursive:true })
  const archivos = readdirSync(carpeta).filter(f => operacion.test(f)).sort()
  const registros = [...base]
  const cambios = []
  const baseHash = huella(base)
  let anterior = null
  for (const [i, f] of archivos.entries()) {
    if (f !== nombre(i+1)) throw Error('Falta una operación del historial. Revisa la copia antes de escribir.')
    const { sello, ...op } = JSON.parse(readFileSync(join(carpeta,f,'operacion.json'),'utf8'))
    if (op.numero !== i+1 || op.anterior !== anterior || huella(op) !== sello ||
        !Array.isArray(op.cambios) || !op.cambios.length) throw Error('Operación editorial dañada: ' + f)
    for (const cambio of op.cambios) {
      const { registro, motivo, seguimiento } = cambio
      if (!tipos.includes(registro.tipo) || registro.estado !== 'borrador' ||
          typeof motivo !== 'string' || !motivo.trim() || seguimiento != null && !dia(seguimiento)) {
        throw Error('Cambio editorial inválido: ' + f)
      }
      cambios.push({ ...cambio, fecha:op.fecha, operacion:op.numero })
      registros.push(registro)
    }
    anterior = sello
  }
  return { catalogo:catalogar(registros), registros, cambios, numero:archivos.length, anterior, baseHash,
    temporales:readdirSync(carpeta).filter(f => /^\.pendiente-[a-f0-9-]+$/.test(f)).length }
}

export function candidatos(registro, catalogo) {
  const { tipo, id, datos } = registro
  return [...catalogo.recientes.values()].filter(r => {
    if (r.tipo !== tipo || r.id === id || r.estado === 'retirado') return false
    if (tipo === 'brecha') {
      return datos.entidad === r.datos.entidad && (
        normal(datos.titulo) === normal(r.datos.titulo) ||
        (datos.fechaIncidente && datos.fechaIncidente === r.datos.fechaIncidente) ||
        (datos.fechaPublicacion && datos.fechaPublicacion === r.datos.fechaPublicacion) ||
        datos.fuentes.some(f => r.datos.fuentes.includes(f)))
    }
    if (tipo === 'entidad') return normal(datos.nombre) === normal(r.datos.nombre)
    if (tipo === 'fuente') return new URL(datos.url).href === new URL(r.datos.url).href
    return normal(datos.nombre) === normal(r.datos.nombre)
  })
}

export function prepararCambios(vista, cambios) {
  if (!cambios.length) throw Error('La operación está vacía.')
  const ids = new Set()
  for (const { registro:r, motivo, seguimiento } of cambios) {
    const previa = vista.catalogo.recientes.get(r.id)
    if (!tipos.includes(r.tipo) || r.estado !== 'borrador' || ids.has(r.id) ||
        r.numero !== (previa?.numero ?? 0) + 1 || (previa && previa.estado === 'retirado')) {
      throw Error('Identidad repetida, versión obsoleta o registro retirado: ' + r.id)
    }
    if (typeof motivo !== 'string' || !motivo.trim() || motivo.length > 1500 ||
        seguimiento != null && !dia(seguimiento)) throw Error('Falta un motivo o la fecha de seguimiento es inválida.')
    ids.add(r.id)
  }
  const catalogo = catalogar([...vista.registros, ...cambios.map(c => c.registro)])
  for (const { registro:r } of cambios) {
    if (r.tipo === 'brecha' && r.datos.confirmacion !== 'alegada') {
      const idsEvidencia = [...r.datos.evidenciaExposicion, ...r.datos.evidenciaNexo, ...(r.datos.evidenciaIncidente ?? [])]
      if (idsEvidencia.some(id => !catalogo.recientes.get(id)?.datos.verificada ||
          catalogo.recientes.get(id).estado === 'retirado')) {
        throw Error('La confirmación requiere fuentes verificadas y vigentes: ' + r.id)
      }
      const jurisdiccion = catalogo.recientes.get('gt')
      if (!jurisdiccion) throw Error('El catálogo no contiene la jurisdicción de Guatemala.')
      validarBrecha(r, catalogo.recientes, jurisdiccion.datos)
    }
  }
  return catalogo
}

export function guardar(carpeta, releerBase, vista, cambios, duplicadosConfirmados) {
  const actual = abrir(carpeta,releerBase())
  if (actual.anterior !== vista.anterior || actual.baseHash !== vista.baseHash) {
    throw Error('La versión base cambió. Prepara la operación de nuevo.')
  }
  const catalogo = prepararCambios(actual,cambios)
  for (const { registro } of cambios) {
    if (candidatos(registro, catalogo).length && !duplicadosConfirmados.has(registro.id)) {
      throw Error('Posible duplicado sin revisión humana: ' + registro.id)
    }
  }

  const op = { numero:actual.numero+1, anterior:actual.anterior, base:actual.baseHash,
    fecha:new Date().toISOString(), cambios }
  const temporal = join(carpeta,'.pendiente-' + randomUUID())
  const contenido = join(temporal,'operacion.json')
  mkdirSync(temporal,{mode:0o700})
  let confirmada = false
  try {
    const fd = openSync(contenido,'wx',0o600)
    try {
      writeFileSync(fd,JSON.stringify({ ...op, sello:huella(op) },null,2)+'\n')
      fsyncSync(fd)
    } finally { closeSync(fd) }
    // Una operación confirmada siempre es un directorio no vacío. El renombrado no lo reemplaza.
    try { renameSync(temporal,join(carpeta,nombre(op.numero))) }
    catch (error) {
      const vigente = abrir(carpeta,releerBase())
      if (vigente.numero >= op.numero) throw Error('Otra sesión guardó primero. Prepara la operación de nuevo.')
      throw error
    }
    confirmada = true
  } finally {
    if (!confirmada) {
      try { unlinkSync(contenido) } catch {}
      try { rmdirSync(temporal) } catch {
        // Un temporal huérfano queda fuera del historial; nunca se considera confirmado.
      }
    }
  }
  return op.numero
}

export function diferencias(antes, despues, prefijo = '') {
  if (huella(antes ?? null) === huella(despues ?? null)) return []
  if (antes && despues && typeof antes === 'object' && typeof despues === 'object' &&
      !Array.isArray(antes) && !Array.isArray(despues)) {
    return [...new Set([...Object.keys(antes),...Object.keys(despues)])].sort()
      .flatMap(k => diferencias(antes[k],despues[k],prefijo ? prefijo + '.' + k : k))
  }
  return [{ campo:prefijo || 'registro', antes, despues }]
}
