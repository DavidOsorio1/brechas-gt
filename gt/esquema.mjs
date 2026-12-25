const iso = /^\d{4}(?:-\d{2}(?:-\d{2})?)?$/
const id = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const abiertas = new Set(['aprobado', 'publicado', 'rectificado', 'restaurado'])
export const estados = ['borrador', 'revision', ...abiertas, 'retirado']
export { abiertas }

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
const opciones = (...permitidos) => (valor) => permitidos.includes(valor)
const entero = (valor) => Number.isSafeInteger(valor) && valor >= 0
const booleano = (valor) => typeof valor === 'boolean'
const certeza = opciones('alta', 'media-alta', 'media', 'sin-verificar')
const vocabulario = (valor) => lista(codigo)(valor) && valor.length > 0 && new Set(valor).size === valor.length
const politicaTerritorial = (valor) => lista(codigo)(valor) && new Set(valor).size === valor.length

const campos = {
  jurisdiccion: { nombre: texto, ausencias: booleano, etapas: vocabulario, estadosJuridicos: vocabulario, estadosOperativos: vocabulario, departamentos: politicaTerritorial },
  entidad: { nombre: texto, clase: opciones('empresa', 'institucion-publica', 'otra'), sector: codigo, descripcion: texto },
  sector: { nombre: texto },
  categoria: { nombre: texto },
  fuente: { titulo: texto, url: urlValida, emisor: texto, clase: opciones('primaria', 'periodistica', 'secundaria'), independencia: codigo, fechaPublicacion: fechaValida, verificada: booleano, localizador: texto },
  brecha: { titulo: texto, entidad: codigo, resumen: texto, exposicion: texto, nexo: texto, evidenciaExposicion: lista(codigo), evidenciaNexo: lista(codigo), fuentes: lista(codigo), categorias: lista(codigo), guias: lista(codigo), fechaIncidente: fechaValida, fechaDeteccion: fechaValida, fechaAviso: fechaValida, fechaPublicacion: fechaValida, confirmacion: opciones('alegada','exposicion-confirmada','alcance-documentado'), riesgo: opciones('bajo','medio','alto','muy-alto','sin-evaluar'), fundamentoRiesgo: texto, departamento: codigo, evidenciaTerritorial: lista(codigo), personas: entero, impacto: texto, consejo: texto },
  guia: { clase: opciones('primeros-auxilios'), titulo: texto, primeraAccion: texto, pasos: lista(texto), fuentes: lista(codigo), fechaVerificacion: fechaValida },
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
  fuentes: 'fuente', fuentePrincipal: 'fuente', temasPresentacion: 'tema', evidenciaExposicion: 'fuente', evidenciaNexo: 'fuente', evidenciaTerritorial: 'fuente',
  instrumento: 'instrumento', instrumentos: 'instrumento', modifica: 'instrumento',
  sustituye: 'instrumento', suspende: 'instrumento', deriva: 'instrumento', reglamenta: 'instrumento', componente: 'componente',
}

export function referencias(datos) {
  return Object.entries(datos).flatMap(([campo, valor]) =>
    !destinos[campo] || valor == null ? [] :
      (Array.isArray(valor) ? valor : [valor]).map((id) => ({ campo, id, tipo: destinos[campo] })),
  )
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
