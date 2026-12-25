const etapas = ['antecedente','recepcion','pleno','remision','dictamen','registro-dictamen','primer-debate',
  'segundo-debate','tercer-debate','retroceso','urgencia','debate-unico','aprobacion-articulos','redaccion-final',
  'aprobacion','objeciones','envio-ejecutivo','sancion','veto','publicacion','vigencia-prevista','vigencia',
  'suspension','resolucion','reforma','sustitucion','derogacion','reglamento','creacion','constitucion',
  'implementacion','operacion','archivo','consulta','otro']
const estadosJuridicos = ['ausente','en-discusion','aprobado-sin-vigencia','suspendido','suspension-reportada','vigente','derogado-o-sustituido','archivado-sin-efecto','sin-verificar']
const estadosOperativos = ['ausente','en-implementacion','implementacion-parcial','operativo','suspendido','sin-verificar']

export function jurisdiccionGt({ ausencias = true } = {}) {
  return { nombre: 'Guatemala', ausencias, etapas, estadosJuridicos, estadosOperativos,
    departamentos: ['alta-verapaz','baja-verapaz','chimaltenango','chiquimula','el-progreso','escuintla','guatemala',
      'huehuetenango','izabal','jalapa','jutiapa','peten','quetzaltenango','quiche','retalhuleu','sacatepequez',
      'san-marcos','santa-rosa','solola','suchitepequez','totonicapan','zacapa'] }
}
