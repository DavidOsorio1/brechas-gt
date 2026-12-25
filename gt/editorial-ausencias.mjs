import { readFileSync } from 'node:fs'

const campos = {
  tema: 'jurisdiccion titulo resumen importancia orientacion',
  fuente: 'titulo url emisor fechaPublicacion localizador',
  hito: 'jurisdiccion instrumentos etapa titulo resumen fecha fechaPublicacion fechaVerificacion estado certeza fuentes',
  instrumento: 'jurisdiccion temas clase numero titulo fechaPrimeraIniciativa fuentes modifica sustituye suspende deriva reglamenta',
  componente: 'instrumento clase fase titulo resumen fuentes',
  evaluacion: 'instrumento componente eje estado fechaVerificacion desde hasta certeza resumen fuentes',
}

export function vistaEditorial(documento, presentacion) {
  const originales = documento.registros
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
    if (tipo === 'hito') {
      vista.instrumentos = vista.instrumentos.filter(i => ids.has(i))
      if (id === 'hist-h-datos-18-1') {
        vista.actividadParlamentaria = true
        vista.fechaPublicacion = '2026-07-16'
        vista.titulo = 'La comisión continúa el estudio de la iniciativa 6464'
      } else if (id === 'hist-h-datos-19-1') {
        vista.fechaPublicacion = '2026-12-02'
        vista.titulo = 'El Congreso publica una previsión sobre el dictamen'
      }
    }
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

export function integracionEditorial(origen) {
  const modulo = 'virtual:ausencias-editorial'
  let registro
  const integracion = {
    name: 'ausencias-editorial-local',
    hooks: {
      'astro:config:setup': ({ command, injectRoute }) => {
        if (command !== 'dev') throw new Error('La vista editorial solo está disponible en desarrollo')
        const archivo = new URL('../../CONTROL/P04-datos/ausencias-borradores.json', import.meta.url)
        const catalogo = new URL('../../CONTROL/P04-datos/ausencias-presentacion-r2.json', import.meta.url)
        registro = vistaEditorial(JSON.parse(readFileSync(archivo, 'utf8')), JSON.parse(readFileSync(catalogo, 'utf8'))).registro
        injectRoute({ pattern: '/revision-editorial/ausencias/[...tema]', entrypoint: './src/editorial/Ausencias.astro', prerender: false })
      },
    },
  }
  const plugin = {
    name: modulo,
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const ruta = decodeURI((req.url ?? '').split('?')[0])
        if (ruta.includes(modulo) || ruta.startsWith('/revision-editorial') &&
          (req.headers.host !== origen.host || req.headers['sec-fetch-site'] === 'cross-site' ||
            req.headers.origin && req.headers.origin !== origen.origin)) {
          res.statusCode = 404
          res.end()
          return
        }
        next()
      })
    },
    resolveId(id) { if (id === modulo) return '\0' + id },
    load(id) { if (id === '\0' + modulo) return 'export default ' + JSON.stringify(registro) },
  }
  return { integracion, plugin }
}
