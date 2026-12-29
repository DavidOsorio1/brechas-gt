import { existsSync, readFileSync } from 'node:fs'
import { catalogar, proyectarRevision } from './registro.mjs'
import { leerDepositoAusencias, revisionesRecientes } from './deposito-ausencias.mjs'

const campos = {
  tema: 'jurisdiccion titulo resumen importancia orientacion panorama pendiente situacion notaEditorial',
  fuente: 'titulo url emisor fechaPublicacion localizador',
  hito: 'actividadParlamentaria jurisdiccion instrumentos etapa titulo resumen fecha fechaPublicacion fechaVerificacion estado certeza fuentes',
  instrumento: 'rol objeto estadoDocumentado fuentePrincipal temasPresentacion jurisdiccion temas clase numero titulo fechaPrimeraIniciativa fuentes modifica sustituye suspende deriva reglamenta',
  componente: 'instrumento clase fase titulo resumen fuentes',
  evaluacion: 'instrumento componente eje estado fechaVerificacion desde hasta certeza resumen fuentes',
}

export function vistaEditorial(documento, presentacion) {
  const originales = revisionesRecientes(documento.registros)
  if (documento.jurisdiccion !== 'gt' || originales.some(r => r.estado !== 'borrador')) {
    throw new Error('Se esperaba el depósito de borradores GT')
  }
  const porTipo = tipo => originales.filter(r => r.tipo === tipo)
  const fuentes = new Set(porTipo('fuente').filter(r => r.datos.verificada && /^https:\/\//.test(r.datos.url)).map(r => r.id))
  const conFuentes = r => r.datos.fuentes?.some(id => fuentes.has(id))
  const confiable = r => r.datos.certeza !== 'sin-verificar'
  const instrumentos = porTipo('instrumento').filter(r => !['hist-4054','hist-auto-d26'].includes(r.id) && conFuentes(r))
  const ids = new Set(instrumentos.map(r => r.id))
  const componentes = porTipo('componente').filter(r => ids.has(r.datos.instrumento) && conFuentes(r))
  const grupos = {
    tema: porTipo('tema'),
    instrumento: instrumentos,
    componente: componentes,
    hito: porTipo('hito').filter(r => confiable(r) && conFuentes(r) && r.datos.instrumentos.some(id => ids.has(id))),
    evaluacion: porTipo('evaluacion').filter(r => confiable(r) && ids.has(r.datos.instrumento) && conFuentes(r) &&
      (!r.datos.componente || componentes.some(c => c.id === r.datos.componente))),
  }
  const usadas = new Set(Object.values(grupos).flat().flatMap(r => r.datos.fuentes ?? []))
  grupos.fuente = porTipo('fuente').filter(r => fuentes.has(r.id) && usadas.has(r.id))
  const informe = Object.fromEntries(Object.entries(grupos).map(([tipo, filas]) => [tipo, {
    existen: porTipo(tipo).length,
    visibles: filas.length,
    excluidos: porTipo(tipo).filter(r => !filas.includes(r)).map(r => r.id),
  }]))
  const registro = Object.fromEntries(Object.entries(grupos).map(([tipo, filas]) => [tipo, filas.map(({ id, datos }) => {
    const vista = Object.fromEntries(campos[tipo].split(' ').filter(k => k in datos).map(k => [k, datos[k]]))
    if (vista.fuentes) vista.fuentes = vista.fuentes.filter(f => fuentes.has(f))
    if (tipo === 'hito') vista.instrumentos = vista.instrumentos.filter(i => ids.has(i))
    return { id, ...vista }
  })]))
  if (presentacion) {
    if (presentacion.jurisdiccion !== documento.jurisdiccion) throw new Error('Jurisdicción editorial incompatible')
    for (const [tipo, cambios] of [
      ['tema', presentacion.temas], ['fuente', presentacion.fuentes], ['hito', presentacion.textos],
      ['componente', presentacion.textos], ['evaluacion', presentacion.textos],
    ]) {
      for (const fila of registro[tipo]) Object.assign(fila, cambios[fila.id])
    }
    const fuentesVisibles = new Set(registro.fuente.map(f => f.id))
    for (const hito of registro.hito) {
      const enlaces = presentacion.vinculos?.[hito.id]
      if (!enlaces) continue
      if (enlaces.some(id => !fuentesVisibles.has(id))) throw new Error('Fuente de presentación no verificada')
      hito.fuentes = enlaces
    }
    registro.relaciones = presentacion.relaciones
  }
  registro.lote = { id: 'revision-local', fechaCorte: documento.fechaVerificacion, prueba: false }
  return { registro, informe }
}

export function leerGuiasEditoriales() {
  const archivo = new URL('../../CONTROL/P04-datos/guias-borradores.json', import.meta.url)
  const { jurisdiccion, registros } = JSON.parse(readFileSync(archivo, 'utf8'))
  if (jurisdiccion !== 'gt' || registros.some(r => !['borrador','revision'].includes(r.estado) ||
      !['guia','fuente','categoria'].includes(r.tipo))) throw new Error('Se esperaba el depósito editorial de guías GT')
  const { recientes } = catalogar(registros)
  const vigentes = [...recientes.values()]
  const guia = vigentes.filter(r => r.tipo === 'guia').map(proyectarRevision)
  const ids = new Set(guia.flatMap(g => g.fuentes))
  const fuente = vigentes.filter(r => r.tipo === 'fuente' && r.datos.verificada && ids.has(r.id)).map(proyectarRevision)
  if (fuente.length !== ids.size || guia.some(g => !g.fuentes.length)) throw new Error('Guía editorial sin fuentes verificadas')
  return { guia, fuente, brecha: [] }
}

export function integracionEditorial(origen) {
  const ausencias = 'virtual:ausencias-editorial'
  const guias = 'virtual:guias-editorial'
  const modulos = new Map()
  const integracion = {
    name: 'ausencias-editorial-local',
    hooks: {
      'astro:config:setup': ({ command, injectRoute }) => {
        if (command !== 'dev') throw new Error('La vista editorial solo está disponible en desarrollo')
        modulos.set(ausencias, vistaEditorial(leerDepositoAusencias()).registro)
        modulos.set(guias, leerGuiasEditoriales())
        injectRoute({ pattern: '/revision-editorial/ausencias/[...tema]', entrypoint: './src/editorial/Ausencias.astro', prerender: false })
        if (existsSync(new URL('../src/editorial/Panel.astro', import.meta.url))) {
          injectRoute({ pattern: '/revision-editorial/panel', entrypoint: './src/editorial/Panel.astro', prerender: false })
          injectRoute({ pattern: '/revision-editorial/panel/ensayo', entrypoint: './src/editorial/ensayo-aviso.ts', prerender: false })
        }
        injectRoute({ pattern: '/revision-editorial/guias/[...dato]', entrypoint: './src/editorial/Guias.astro', prerender: false })
      },
    },
  }
  const plugin = {
    name: 'registros-editoriales-locales',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        let ruta
        try {
          ruta = decodeURIComponent((req.url ?? '').split('?')[0])
        } catch {
          return next()
        }
        if (ruta.includes(ausencias) || ruta.includes(guias) || ruta.includes('/guias-borradores.json') ||
          ruta.startsWith('/revision-editorial') &&
          (req.headers.host !== origen.host || ['cross-site','same-site'].includes(req.headers['sec-fetch-site']) ||
            req.headers.origin && req.headers.origin !== origen.origin)) {
          res.statusCode = 404
          res.end()
          return
        }
        next()
      })
    },
    resolveId(id) { if (modulos.has(id)) return '\0' + id },
    load(id) {
      if (id.startsWith('\0') && modulos.has(id.slice(1))) return 'export default ' + JSON.stringify(modulos.get(id.slice(1)))
    },
  }
  return { integracion, plugin }
}
