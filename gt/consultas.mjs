import { nivelesRiesgo } from './esquema.mjs'

export const filtrosPublicos = ['busqueda', 'anio', 'sector', 'clase', 'categoria', 'confirmacion']

function normalizar(texto) {
  return texto.normalize('NFD').replace(/\p{Mark}/gu, '').toLowerCase().trim()
}

export function consultarBrechas(registro, filtros = {}) {
  const porId = new Map(registro.entidad.map((fila) => [fila.id, fila]))
  const palabras = normalizar(filtros.busqueda ?? '').split(/\s+/).filter(Boolean)
  return registro.brecha.filter((b) => {
    const entidad = porId.get(b.entidad)
    return (!filtros.entidad || b.entidad === filtros.entidad) &&
      (!filtros.desde || !!b.fechaPublicacion && b.fechaPublicacion >= filtros.desde) &&
      (!filtros.hasta || !!b.fechaPublicacion && b.fechaPublicacion <= filtros.hasta) &&
      (!filtros.anio || b.fechaPublicacion?.slice(0, 4) === filtros.anio) &&
      (!filtros.sector || entidad.sector === filtros.sector) &&
      (!filtros.clase || entidad.clase === filtros.clase) &&
      (!filtros.categoria || b.categorias.includes(filtros.categoria)) &&
      (!filtros.confirmacion || b.confirmacion === filtros.confirmacion) &&
      palabras.every((palabra) => normalizar(b.titulo + ' ' + b.resumen + ' ' + entidad.nombre).includes(palabra))
  }).sort((a, b) => (b.fechaPublicacion ?? '').localeCompare(a.fechaPublicacion ?? '') || a.id.localeCompare(b.id))
}

export function estadisticas(registro, filtros) {
  const brechas = consultarBrechas(registro, filtros)
  const fechadas = brechas.filter((b) => b.fechaPublicacion)
  return {
    lote: registro.lote.id, version: registro.lote.version, fechaCorte: registro.lote.fechaCorte,
    casos: brechas.length, entidades: new Set(brechas.map((b) => b.entidad)).size,
    exposiciones: brechas.filter(b => ['exposicion-confirmada', 'alcance-documentado'].includes(b.confirmacion)).length,
    alcancePendiente: brechas.filter(b => b.alcancePorConfirmar).length,
    porRiesgo: Object.entries(nivelesRiesgo).map(([id, nombre]) => [
      nombre, brechas.filter(b => (b.riesgo ?? 'sin-evaluar') === id).length,
    ]),
    desde: fechadas.at(-1)?.fechaPublicacion ?? null,
    hasta: fechadas[0]?.fechaPublicacion ?? null,
  }
}

export function consultarTema(registro, id, fechaCorte = registro.lote.fechaCorte) {
  const tema = registro.tema.find((tema) => tema.id === id)
  if (!tema) return undefined
  const instrumentos = registro.instrumento.filter((fila) => fila.temas.includes(id))
  const ids = new Set(instrumentos.map(({ id }) => id))
  const hitos = registro.hito.filter((h) => h.instrumentos.some((id) => ids.has(id)))
    .sort((a, b) => (a.fecha ?? '9999').localeCompare(b.fecha ?? '9999') || a.id.localeCompare(b.id))
  const iniciativas = instrumentos.filter((i) => i.clase === 'iniciativa')
  const primera = iniciativas.map((i) => i.fechaPrimeraIniciativa).filter(Boolean).sort()[0]
  const ocurridos = hitos.filter((h) => h.fecha && h.certeza !== 'sin-verificar' &&
    h.etapa !== 'vigencia-prevista' && (h.fecha < fechaCorte || fechaCorte.startsWith(h.fecha)))
  const ultimoHito = ocurridos.at(-1) ?? null
  const ultimaActuacion = ocurridos.findLast((h) => !['consulta','otro'].includes(h.etapa)) ?? null
  return {
    tema, instrumentos, hitos, componentes: registro.componente.filter((r) => ids.has(r.instrumento)),
    evaluaciones: registro.evaluacion.filter((r) => ids.has(r.instrumento)),
    indicadores: {
      iniciativas: iniciativas.length, primeraIniciativa: primera ?? null,
      anosCalendarioDesdePrimera: primera && fechaCorte.slice(0,4) >= primera.slice(0,4) ?
        Number(fechaCorte.slice(0,4)) - Number(primera.slice(0,4)) : null,
      ultimoHito, ultimaActuacion, diasDesdeUltimaActuacion: ultimaActuacion?.fecha?.length === 10 && fechaCorte.length === 10
        ? (Date.parse(fechaCorte) - Date.parse(ultimaActuacion.fecha)) / 86_400_000 : null,
    },
  }
}
