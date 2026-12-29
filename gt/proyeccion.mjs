// Cada superficie recibe campos permitidos. Claves de origen, notas y estados editoriales quedan en el editor.
export const camposPublicos = {
  jurisdiccion: 'nombre ausencias',
  entidad: 'nombre clase sector descripcion', sector: 'nombre', categoria: 'nombre',
  fuente: 'titulo url fechaPublicacion emisor localizador',
  brecha: 'titulo entidad resumen exposicion nexo fuentes categorias guias seccionesGuias fechaIncidente fechaDeteccion fechaAviso fechaPublicacion confirmacion personas impacto consejo',
  guia: 'titulo introduccion primeraAccion pasos evitar recomendaciones secciones ayuda categorias fuentes fechaVerificacion', respuesta: 'brecha resumen fuentes fechaPublicacion',
  rectificacion: 'brecha resumen revisionAfectada fechaPublicacion fuentes',
  tema: 'jurisdiccion titulo resumen importancia orientacion panorama pendiente situacion',
  instrumento: 'rol objeto estadoDocumentado fuentePrincipal temasPresentacion jurisdiccion temas clase numero titulo ponentes comisiones modifica sustituye suspende deriva reglamenta vigenciaPrevista vigenciaEfectiva fuentes fechaPrimeraIniciativa',
  hito: 'actividadParlamentaria jurisdiccion instrumentos etapa titulo resumen fecha fechaPublicacion fechaVerificacion estado certeza fuentes',
  componente: 'instrumento titulo clase fase resumen fuentes',
  evaluacion: 'instrumento componente eje estado desde hasta fechaVerificacion certeza resumen fuentes',
}
export function proyectarRevision({ id, tipo, numero, datos }) {
  const campos = camposPublicos[tipo].split(' ').filter(campo => campo in datos)
  const publico = { id, revision: numero, ...Object.fromEntries(campos.map(campo => [campo, datos[campo]])) }
  if (tipo === 'brecha' && datos.investigacion === 'confirmado') {
    publico.datosPersonales = datos.datosPersonales
    publico.alcancePorConfirmar = datos.datosPersonales === 'desconocida' || datos.confirmacion === 'exposicion-confirmada'
    publico.riesgo = datos.riesgo
    if (datos.fundamentoRiesgo) publico.fundamentoRiesgo = datos.fundamentoRiesgo
    if (datos.cifras) publico.cifras = Object.fromEntries(Object.entries(datos.cifras).map(([clave, cifra]) => [
      clave, { precision: cifra.precision, ...(cifra.valor === undefined ? {} : { valor: cifra.valor }) },
    ]))
  }
  return publico
}
