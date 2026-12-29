const iso = /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/
const id = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const abiertas = new Set(['aprobado', 'publicado', 'rectificado', 'restaurado'])
export const estados = ['borrador', 'revision', ...abiertas, 'retirado']
export { abiertas }
export const estadosInvestigacion = ['bajo-investigacion', 'confirmado', 'descartado', 'fuera-del-alcance']
export const nivelesRiesgo = {
  'muy-alto': 'Muy alto', alto: 'Alto', medio: 'Medio', bajo: 'Bajo',
  'sin-evaluar': 'Sin evaluar', 'no-aplica': 'No aplica',
}
export function clasificacion(datos) {
  if (datos.investigacion !== 'confirmado') return 'alegada'
  if (datos.datosPersonales !== 'confirmada') return 'incidente-confirmado'
  return datos.categorias?.length ? 'alcance-documentado' : 'exposicion-confirmada'
}

export function fechaValida(valor) {
  if (typeof valor !== 'string' || !iso.test(valor) || valor.startsWith('0000')) return false
  const completa = [valor, valor + '-01', valor + '-01-01'].find((fecha) => fecha.length === 10)
  const parsed = new Date(completa + 'T00:00:00Z')
  return !Number.isNaN(parsed.valueOf()) && parsed.toISOString().slice(0, 10) === completa
}

function urlValida(valor) {
  if (typeof valor !== 'string') return false
  try {
    const url = new URL(valor)
    return url.protocol === 'https:' && !!url.hostname && !url.username && !url.password
  } catch {
    return false
  }
}

const texto = (valor) => typeof valor === 'string' && valor.trim().length > 0
const codigo = (valor) => typeof valor === 'string' && id.test(valor)
const lista = (validar) => (valor) => Array.isArray(valor) && valor.every(validar)
const pasoGuia = (valor) => texto(valor) || (valor && Object.keys(valor).length === 2 && texto(valor.titulo) && texto(valor.texto))
const opciones = (...permitidos) => (valor) => permitidos.includes(valor)
const entero = (valor) => Number.isSafeInteger(valor) && valor >= 0
export const unidadesCifra = ['personas', 'cuentas', 'registros']
export const ambitosCifra = ['guatemala', 'global', 'sin-especificar']
export const precisionesCifra = ['exacta', 'aproximada', 'minima', 'desconocida']
const camposCifra = ['precision','valor','fuente','revisionFuente']
const cifras = valor => valor && typeof valor === 'object' && !Array.isArray(valor) &&
  Object.entries(valor).every(([clave, cifra]) => {
    if (!unidadesCifra.some(unidad => ambitosCifra.some(ambito => clave === unidad + '-' + ambito)) ||
        !cifra || typeof cifra !== 'object' || !precisionesCifra.includes(cifra.precision) ||
        !Object.keys(cifra).every(campo => camposCifra.includes(campo))) return false
    const conocida = cifra.precision !== 'desconocida'
    const usaPersonas = clave === 'personas-guatemala' && cifra.precision === 'exacta'
    return (conocida && !usaPersonas ? entero(cifra.valor) : cifra.valor === undefined) &&
      (conocida || cifra.fuente !== undefined || cifra.revisionFuente !== undefined
        ? codigo(cifra.fuente) && entero(cifra.revisionFuente) && cifra.revisionFuente > 0
        : true)
  })
const booleano = (valor) => typeof valor === 'boolean'
const certeza = opciones('alta', 'media-alta', 'media', 'sin-verificar')
const vocabulario = (valor) => lista(codigo)(valor) && valor.length > 0 && new Set(valor).size === valor.length
const politicaTerritorial = (valor) => lista(codigo)(valor) && new Set(valor).size === valor.length

const clasesOrientacion = opciones('obligacion','derecho','tramite','institucional','seguridad','editorial')
const modelo = (valor) => valor && texto(valor.titulo) && texto(valor.texto) && Object.keys(valor).length === 2
const fundamento = (valor) => valor && clasesOrientacion(valor.clase) && texto(valor.texto) &&
  vocabulario(valor.fuentes) && Object.keys(valor).length === 3
const seccionGuia = (valor) => valor && codigo(valor.id) && texto(valor.titulo) &&
  texto(valor.primeraAccion) && lista(texto)(valor.pasos) && valor.pasos.length > 0 &&
  (valor.continua === undefined || texto(valor.continua)) &&
  lista(fundamento)(valor.fundamento) && valor.fundamento.length > 0 &&
  (valor.plantillas === undefined || lista(modelo)(valor.plantillas)) &&
  Object.keys(valor).every(k => ['id','titulo','primeraAccion','pasos','continua','fundamento','plantillas'].includes(k))
const seccionesGuia = (valor) => lista(seccionGuia)(valor) &&
  new Set(valor.map(s => s.id)).size === valor.length
const ayudaGuia = (valor) => valor && texto(valor.nombre) && texto(valor.alcance) && texto(valor.limite) &&
  texto(valor.canal) && codigo(valor.fuente) && fechaValida(valor.comprobacion) &&
  (valor.telefono === undefined || texto(valor.telefono)) &&
  Object.keys(valor).every(k => ['nombre','alcance','limite','canal','fuente','comprobacion','telefono'].includes(k))
const enlaceGuia = valor => valor && codigo(valor.guia) && codigo(valor.seccion) && Object.keys(valor).length === 2

const campos = {
  jurisdiccion: { nombre: texto, ausencias: booleano, etapas: vocabulario, estadosJuridicos: vocabulario, estadosOperativos: vocabulario, departamentos: politicaTerritorial },
  entidad: { nombre: texto, clase: opciones('empresa', 'institucion-publica', 'otra'), sector: codigo, descripcion: texto },
  sector: { nombre: texto },
  categoria: { nombre: texto },
  fuente: { titulo: texto, url: urlValida, emisor: texto, clase: opciones('primaria', 'tecnica', 'periodistica', 'secundaria'), independencia: codigo, fechaPublicacion: fechaValida, verificada: booleano, localizador: texto },
  brecha: {
    titulo: texto, entidad: codigo, resumen: texto, exposicion: texto, nexo: texto,
    investigacion: opciones(...estadosInvestigacion),
    afectacion: lista(opciones('confidencialidad', 'integridad', 'disponibilidad')),
    datosPersonales: opciones('desconocida', 'descartada', 'confirmada'),
    evidenciaIncidente: lista(codigo), evidenciaExposicion: lista(codigo), evidenciaNexo: lista(codigo),
    fuentes: lista(codigo), categorias: lista(codigo), guias: lista(codigo), seccionesGuias: lista(enlaceGuia),
    fechaIncidente: fechaValida, fechaDeteccion: fechaValida, fechaAviso: fechaValida, fechaPublicacion: fechaValida,
    confirmacion: opciones('alegada', 'incidente-confirmado', 'exposicion-confirmada', 'alcance-documentado'),
    riesgo: opciones(...Object.keys(nivelesRiesgo)), fundamentoRiesgo: texto,
    departamento: codigo, evidenciaTerritorial: lista(codigo), personas: entero, cifras, impacto: texto, consejo: texto,
  },
  guia: { titulo: texto, introduccion: texto, primeraAccion: texto, pasos: lista(pasoGuia), evitar: lista(texto), recomendaciones: lista(texto), secciones: seccionesGuia, ayuda: lista(ayudaGuia), categorias: lista(codigo), fuentes: lista(codigo), fechaVerificacion: fechaValida },
  respuesta: { brecha: codigo, resumen: texto, fuentes: lista(codigo), fechaPublicacion: fechaValida },
  rectificacion: { brecha: codigo, resumen: texto, revisionAfectada: entero, fechaPublicacion: fechaValida, fuentes: lista(codigo) },
  tema: { panorama:texto, pendiente:texto, situacion:texto, notaEditorial:texto, jurisdiccion: codigo, titulo: texto, resumen: texto, importancia: texto, orientacion: texto },
  instrumento: { rol: opciones('marco','antecedente','iniciativa','relacionado','diseno','investigacion','implementacion'), objeto:texto, estadoDocumentado:texto, fuentePrincipal:codigo, temasPresentacion:lista(codigo), jurisdiccion: codigo, temas: lista(codigo), clase: opciones('iniciativa','decreto','reglamento','resolucion','estrategia','precedente','tratado','otro'), numero: texto, titulo: texto, ponentes: lista(texto), comisiones: lista(texto), modifica: lista(codigo), sustituye: lista(codigo), suspende: lista(codigo), deriva: lista(codigo), reglamenta: lista(codigo), vigenciaPrevista: fechaValida, vigenciaEfectiva: fechaValida, fechaPrimeraIniciativa: fechaValida, fuentes: lista(codigo) },
  hito: { actividadParlamentaria:booleano, jurisdiccion: codigo, instrumentos: lista(codigo), etapa: codigo, titulo: texto, resumen: texto, fecha: fechaValida, fechaPublicacion: fechaValida, fechaVerificacion: fechaValida, estado: codigo, certeza, fuentes: lista(codigo) },
  componente: { instrumento: codigo, titulo: texto, clase: opciones('institucion','direccion','centro','reglamento','mecanismo','obligacion','sancion','servicio'), fase: opciones('previsto','creado-juridicamente','constituido','sin-verificar'), resumen: texto, fuentes: lista(codigo) },
  evaluacion: { instrumento: codigo, componente: codigo, eje: opciones('juridico','operativo'), estado: codigo, desde: fechaValida, hasta: fechaValida, fechaVerificacion: fechaValida, certeza, resumen: texto, fuentes: lista(codigo) },
}
const requiere = {
  jurisdiccion: ['nombre','ausencias','etapas','estadosJuridicos','estadosOperativos','departamentos'],
  entidad: ['nombre','clase','sector'], sector: ['nombre'], categoria: ['nombre'],
  fuente: ['titulo','url','emisor','clase','independencia','verificada'],
  brecha: ['titulo','entidad','resumen','exposicion','nexo','evidenciaExposicion','evidenciaNexo','fuentes','categorias','guias','confirmacion'],
  guia: ['titulo','primeraAccion','pasos','fuentes','fechaVerificacion'],
  respuesta: ['brecha','resumen','fuentes'],
  rectificacion: ['brecha','resumen','revisionAfectada','fuentes'],
  tema: ['jurisdiccion','titulo','resumen'],
  instrumento: ['jurisdiccion','temas','clase','titulo','fuentes'],
  hito: ['jurisdiccion','instrumentos','etapa','titulo','resumen','fechaVerificacion','estado','certeza','fuentes'],
  componente: ['instrumento','titulo','clase','fase','resumen','fuentes'],
  evaluacion: ['instrumento','eje','estado','fechaVerificacion','certeza','resumen','fuentes'],
}
const destinos = {
  jurisdiccion: 'jurisdiccion', entidad: 'entidad', sector: 'sector',
  categorias: 'categoria', guias: 'guia', brecha: 'brecha', temas: 'tema',
  fuentes: 'fuente', fuentePrincipal: 'fuente', temasPresentacion: 'tema', evidenciaIncidente: 'fuente',
  evidenciaExposicion: 'fuente', evidenciaNexo: 'fuente', evidenciaTerritorial: 'fuente',
  instrumento: 'instrumento', instrumentos: 'instrumento', modifica: 'instrumento',
  sustituye: 'instrumento', suspende: 'instrumento', deriva: 'instrumento', reglamenta: 'instrumento', componente: 'componente',
}

export function referencias(datos) {
  const directas = Object.entries(datos).flatMap(([campo, valor]) =>
    !destinos[campo] || valor == null ? [] :
      (Array.isArray(valor) ? valor : [valor]).map((id) => ({ campo, id, tipo: destinos[campo] })),
  )
  const fuentesCifras = Object.values(datos.cifras ?? {}).filter(cifra => cifra.fuente)
    .map(cifra => ({ campo: 'cifras', id: cifra.fuente, tipo: 'fuente' }))
  return [...directas, ...fuentesCifras]
}

export function validarRegistro(registro) {
  const { id, tipo, numero, estado, datos, claveOrigen, nota } = registro
  if (!codigo(id) || !Object.hasOwn(campos, tipo) || !entero(numero) || !numero || !estados.includes(estado) ||
      (nota != null && !texto(nota)) || !datos || typeof datos !== 'object' || Array.isArray(datos)) throw new Error('Registro inválido')
  if (tipo === 'brecha' ? !codigo(claveOrigen) : claveOrigen != null) throw new Error('Clave de origen inválida: ' + id)
  for (const [campo, valor] of Object.entries(datos)) {
    if (!Object.hasOwn(campos[tipo], campo) || (valor !== null && !campos[tipo][campo](valor)) ||
        (Array.isArray(valor) && new Set(valor).size !== valor.length)) throw new Error('Campo inválido: ' + id + '.' + campo)
  }
  if (tipo === 'guia') {
    const citas = [...(datos.secciones ?? []).flatMap(s => s.fundamento.flatMap(f => f.fuentes)),
      ...(datos.ayuda ?? []).map(a => a.fuente)]
    if (citas.some(f => !datos.fuentes?.includes(f))) throw new Error('Referencia fuera de las fuentes de ' + id)
  }
  if (tipo === 'brecha' && datos.cifras) {
    const personasGt = datos.cifras['personas-guatemala']
    const sinRespaldo = Object.values(datos.cifras).some(cifra => cifra.fuente && !datos.fuentes?.includes(cifra.fuente))
    if (sinRespaldo || personasGt && (personasGt.precision === 'exacta' ? !entero(datos.personas) : datos.personas != null)) {
      throw new Error('Cifra incoherente o fuente fuera de las fuentes de ' + id)
    }
  }
  if (tipo === 'brecha' && (datos.investigacion != null || datos.confirmacion === 'incidente-confirmado')) {
    if (!datos.investigacion || datos.confirmacion !== clasificacion(datos) ||
        datos.investigacion === 'confirmado' && !datos.datosPersonales ||
        datos.datosPersonales !== 'confirmada' && (datos.categorias?.length || datos.personas != null) ||
        datos.investigacion !== 'confirmado' && datos.datosPersonales === 'confirmada' ||
        datos.investigacion === 'confirmado' && (datos.datosPersonales === 'descartada'
          ? datos.riesgo !== 'no-aplica'
          : !datos.riesgo || datos.riesgo === 'no-aplica' ||
            datos.datosPersonales !== 'confirmada' && datos.riesgo !== 'sin-evaluar') ||
        datos.riesgo && datos.riesgo !== 'sin-evaluar' && !datos.fundamentoRiesgo) {
      throw new Error('Clasificación, exposición o riesgo incoherentes: ' + id)
    }
  }
  if (tipo === 'brecha' && datos.seccionesGuias) {
    const elegidas = datos.seccionesGuias.map(e => e.guia)
    if (new Set(elegidas).size !== elegidas.length || elegidas.some(g => !datos.guias?.includes(g))) {
      throw new Error('Apartado sin asociación editorial: ' + id)
    }
  }
  for (const campo of requiere[tipo]) {
    if (!Object.hasOwn(datos, campo) || datos[campo] == null) throw new Error('Falta ' + id + '.' + campo)
  }
  if (tipo === 'instrumento' && !datos.temas.length || tipo === 'hito' && !datos.instrumentos.length ||
      tipo === 'evaluacion' && (datos.eje === 'operativo') !== Boolean(datos.componente)) {
    throw new Error('Relación obligatoria ausente o incompatible: ' + id)
  }
  if (tipo === 'brecha' && datos.fechaIncidente && datos.fechaDeteccion && datos.fechaIncidente > datos.fechaDeteccion ||
      tipo === 'evaluacion' && datos.desde && datos.hasta && datos.desde > datos.hasta) {
    throw new Error('Fechas fuera de orden: ' + id)
  }
}
