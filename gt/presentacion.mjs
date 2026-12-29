import { consultarBrechas } from './consultas.mjs'
import { nivelesRiesgo } from './esquema.mjs'

// La proyección pública aporta los IDs editoriales. Los campos vacíos mantienen
// el contrato del listado original sin trasladar etiquetas españolas.
/** @param {import('./proyeccion').RegistroPublico} registro */
export function registroPresentacion(registro) {
  const sectores = new Map(registro.sector.map(({ id, nombre }) => [id, nombre]))
  const categorias = new Map(registro.categoria.map(({ id, nombre }) => [id, nombre]))
  const fuentes = new Map(registro.fuente.map((fuente) => [fuente.id, fuente]))
  const casos = consultarBrechas(registro)
  return {
    empresas: registro.entidad.map((e) => ({
      id: e.id, nombre: e.nombre, sector: sectores.get(e.sector) ?? '',
      ibex35: null, gran_empresa: 0, publica: e.clase === 'institucion-publica' ? 'organismo' : null,
      participacion_publica: null, privacidad: null,
    })),
    brechas: casos.map((b) => ({
      id: b.id, empresa: b.entidad, fecha: b.fechaPublicacion, riesgo: nivelesRiesgo[b.riesgo] ?? 'Sin evaluar',
      categorias: b.categorias, confirmacion: b.confirmacion,
      titulo: b.titulo, resumen: b.resumen, hechos: b.exposicion + ' ' + b.nexo,
      datos: b.categorias.map((id) => categorias.get(id)).filter(Boolean).join(', '),
      revision: registro.lote.fechaCorte, revisar: b.alcancePorConfirmar ? 'pendiente' : null, respuesta: '', consejo: '',
      incidente: b.fechaIncidente, aviso: b.fechaPublicacion,
    })),
    fuentes: casos.flatMap((b) => b.fuentes.flatMap((id) => {
      const fuente = fuentes.get(id)
      return fuente ? [{ ...fuente, id: b.id }] : []
    })),
    origenes: [],
    sanciones: [],
  }
}
