import { jurisdiccionGt } from '../jurisdicciones.mjs'

export function escenario(nombre = 'varios') {
  if (!['vacio', 'uno', 'varios', 'ausencias', 'otra-jurisdiccion', 'p05b', 'p05b-corregido', 'p05b-retirado', 'p05b-vacio', 'p05b-uno', 'p05c-guias', 'p05c-vacio', 'p05c-r1-guias', 'p05c-r1-vacio'].includes(nombre)) throw new Error('Escenario desconocido: ' + nombre)
  const demo = nombre.startsWith('p05b')
  const p05b = demo && !['p05b-vacio','p05b-uno'].includes(nombre)
  const p05c = nombre.startsWith('p05c-')
  const r1 = nombre.startsWith('p05c-r1-')
  const guiasConCasos = p05c && nombre.endsWith('-guias')
  const registros = []
  const incluir = (id, tipo, datos, extras = {}) => registros.push({ id, tipo, numero: 1, estado: 'aprobado', datos, ...extras })
  const otro = nombre === 'otra-jurisdiccion'
  const jurisdiccion = otro ? 'prueba-jurisdiccion-alternativa' : 'gt'
  incluir(jurisdiccion, 'jurisdiccion', otro ? {
    nombre: 'Jurisdicción ficticia alternativa', ausencias: true,
    etapas: ['consulta-comunal','revision-especial'], estadosJuridicos: ['en-consulta','sin-verificar'],
    estadosOperativos: ['en-preparacion','sin-verificar'], departamentos: [],
  } : jurisdiccionGt())
  if (['uno', 'varios', 'p05b-uno'].includes(nombre) || p05b || guiasConCasos) {
    incluir('prueba-comercio', 'sector', { nombre: 'Comercio' })
    incluir('prueba-administracion', 'sector', { nombre: 'Administración pública' })
    incluir('prueba-identificacion', 'categoria', { nombre: 'Identificación' })
    incluir('prueba-contacto', 'categoria', { nombre: 'Contacto' })
    incluir('prueba-empresa', 'entidad', { nombre: 'Empresa ficticia de prueba', clase: 'empresa', sector: 'prueba-comercio' })
    incluir('prueba-institucion', 'entidad', { nombre: 'Institución pública ficticia', clase: 'institucion-publica', sector: 'prueba-administracion' })
    incluir('prueba-fuente', 'fuente', { titulo: 'Comunicado simulado', emisor: 'Equipo de pruebas', url: 'https://registro.invalid/comunicado', clase: 'primaria', independencia: 'prueba-emisor', fechaPublicacion: '2026-12-03', verificada: true })
    incluir('prueba-guia', 'guia', { titulo: 'Guía ficticia de protección', primeraAccion: 'Revisa el canal oficial del servicio.', pasos: ['Usa un dispositivo de confianza.'], fuentes: ['prueba-fuente'], fechaVerificacion: '2026-12-24' })
    const brecha = {
      entidad: 'prueba-empresa', resumen: 'Exposición simulada para validar el registro local.',
      exposicion: 'Caso ficticio, sin datos personales reales.', nexo: 'Vínculo con Guatemala simulado para la prueba.',
      fuentes: ['prueba-fuente'], evidenciaExposicion: ['prueba-fuente'], evidenciaNexo: ['prueba-fuente'],
      categorias: ['prueba-identificacion'], guias: ['prueba-guia'], fechaIncidente: '2026-12-02',
      fechaPublicacion: '2026-12-03', confirmacion: 'exposicion-confirmada', riesgo: 'medio',
      departamento: 'guatemala', evidenciaTerritorial: ['prueba-fuente'], personas: null,
    }
    incluir('prueba-caso-1', 'brecha', { ...brecha, titulo: 'Primera brecha ficticia' }, { claveOrigen: 'prueba-incidente-a' })
    if (nombre === 'varios' || guiasConCasos || p05b) {
      incluir('prueba-caso-2', 'brecha', { ...brecha, ...(p05c ? { categorias: ['prueba-identificacion','prueba-contacto'], guias: ['prueba-guia', 'prueba-guia-cuentas'] } : {}), ...(r1 ? { seccionesGuias: [{ guia: 'prueba-guia-cuentas', seccion: 'cuenta-ficticia' }] } : {}), titulo: 'Segundo incidente ficticio en la misma fecha' }, { claveOrigen: 'prueba-incidente-b' })
      incluir('prueba-caso-3', 'brecha', { ...brecha, titulo: 'Brecha ficticia de una institución', entidad: 'prueba-institucion', categorias: ['prueba-contacto'], guias: [], fechaIncidente: null, personas: 0, confirmacion: 'alcance-documentado' }, { claveOrigen: 'prueba-incidente-c' })
    }
  }
  if (p05c) {
    const fuente = 'prueba-fuente-guias'
    incluir(fuente, 'fuente', { titulo: 'Fuente ficticia de guías', url: 'https://registro.invalid/guias',
      emisor: 'Equipo de pruebas', clase: 'primaria', independencia: 'prueba-emisor', verificada: true })
    if (!guiasConCasos) incluir('prueba-guia', 'guia', { titulo: 'Guía ficticia de protección',
      primeraAccion: 'Confirma el aviso simulado.', pasos: ['Revisa el dato de prueba.'],
      fuentes: [fuente], fechaVerificacion: '2026-12-24' })
    incluir('prueba-guia-cuentas', 'guia', {
      titulo: 'Guía ficticia sobre cuentas', introduccion: 'Texto de ensayo para una cuenta simulada.',
      primeraAccion: 'Usa el sitio de prueba.', pasos: [{ titulo: 'Entrada ficticia', texto: 'Verifica el acceso simulado.' }],
      evitar: ['No uses una clave de ejemplo en otro lugar.'], recomendaciones: ['Revisa tu lista simulada.'],
      ...(guiasConCasos ? { categorias: ['prueba-contacto'] } : {}),
      fuentes: [fuente], fechaVerificacion: '2026-12-24',
      ...(r1 ? {
        secciones: [{
          id: 'cuenta-ficticia', titulo: 'Apartado ficticio', primeraAccion: 'Revisa los datos simulados.',
          pasos: ['Utiliza la fuente ficticia.'],
          fundamento: [{ clase: 'seguridad', texto: 'Recomendación ficticia para la prueba.', fuentes: [fuente] }],
          plantillas: [{ titulo: 'Modelo ficticio', texto: 'Modelo de prueba [campo].' }],
        }],
        ayuda: [{
          nombre: 'Institución ficticia', alcance: 'Orienta en este escenario.', limite: 'Solo sirve para la prueba.',
          canal: 'Canal ficticio', fuente, comprobacion: '2026-12-24',
        }],
      } : {}),
    })
  }
  if (nombre === 'ausencias' || otro || p05b) {
    incluir('prueba-norma-fuente', 'fuente', { titulo: 'Documento oficial simulado', emisor: 'Comisión ficticia', url: 'https://registro.invalid/norma', clase: 'primaria', independencia: 'prueba-comision', verificada: true })
    const fuentes = ['prueba-norma-fuente']
    incluir('prueba-tema', 'tema', { jurisdiccion, titulo: 'Tema normativo ficticio', resumen: 'Escenario para probar cronologías sin trámites reales.' })
    const base = { jurisdiccion, temas: ['prueba-tema'], clase: 'iniciativa', fuentes }
    incluir('prueba-iniciativa-a', 'instrumento', { ...base, titulo: 'Primera iniciativa ficticia', fechaPrimeraIniciativa: '2019' })
    incluir('prueba-iniciativa-b', 'instrumento', { ...base, titulo: 'Segunda iniciativa ficticia', fechaPrimeraIniciativa: '2020-06' })
    incluir('prueba-norma', 'instrumento', { ...base, clase: 'decreto', titulo: 'Norma ficticia de validación', deriva: ['prueba-iniciativa-a'], vigenciaPrevista: '2027-01-01', vigenciaEfectiva: null })
    incluir('prueba-componente', 'componente', { instrumento: 'prueba-norma', titulo: 'Centro previsto ficticio', fase: 'previsto', clase: 'centro', resumen: 'Sin operación confirmada.', fuentes })
    const hito = { jurisdiccion, etapa: otro ? 'consulta-comunal' : 'recepcion', fechaVerificacion: '2026-12-24', estado: 'registrado', certeza: 'alta', fuentes }
    incluir('prueba-hito-a', 'hito', { ...hito, instrumentos: ['prueba-iniciativa-a'], titulo: 'Presentación ficticia A', resumen: 'Fecha conocida por año.', fecha: '2019' })
    incluir('prueba-hito-b', 'hito', { ...hito, instrumentos: ['prueba-iniciativa-b'], titulo: 'Presentación ficticia B', resumen: 'Fecha conocida por mes.', fecha: '2020-06' })
    incluir('prueba-hito-c', 'hito', { ...hito, etapa: otro ? 'revision-especial' : 'aprobacion', instrumentos: ['prueba-norma'], titulo: 'Aprobación ficticia', resumen: 'Aprobación con implementación pendiente.', fecha: '2026-12-02' })
    incluir('prueba-hito-d', 'hito', { ...hito, etapa: otro ? 'revision-especial' : 'suspension', instrumentos: ['prueba-norma'], titulo: 'Suspensión provisional ficticia reportada', resumen: 'Alcance definitivo pendiente.', fecha: '2026-12-18', certeza: 'media-alta' })
    const evalBase = { instrumento: 'prueba-norma', fechaVerificacion: '2026-12-24', fuentes }
    incluir('prueba-eval-aprobacion','evaluacion',{ ...evalBase, eje:'juridico', estado: otro ? 'en-consulta':'aprobado-sin-vigencia', certeza:'alta', desde:'2026-12-02', hasta:'2026-12-18', resumen:'Aprobación sin operación acreditada.' })
    incluir('prueba-eval-juridica','evaluacion',{ ...evalBase, eje:'juridico', estado: otro ? 'en-consulta':'suspension-reportada', certeza:'media-alta', desde:'2026-12-18', resumen:'Amparo reportado en el ejercicio.' })
    incluir('prueba-eval-operativa','evaluacion',{ ...evalBase, eje:'operativo', componente:'prueba-componente', estado:'sin-verificar', certeza:'sin-verificar', resumen:'Ausencia de evidencia de servicio.' })
  }
  if (demo) {
    if (p05b) {
      const fuente = registros.find(r => r.id === 'prueba-fuente')
      incluir('prueba-fuente-2','fuente',{ ...fuente.datos, titulo:'Segunda referencia simulada', url:'https://registro.invalid/segunda' })
      const caso = registros.find(r => r.id === 'prueba-caso-1')
      caso.datos.fuentes = [...caso.datos.fuentes,'prueba-fuente-2']
      if (nombre !== 'p05b') {
        registros.push({ ...caso, numero:2, estado:nombre === 'p05b-retirado' ? 'retirado':'rectificado',
          datos:{ ...caso.datos, fechaPublicacion:'2026-12-05' } })
      }
    }
  }
  incluir('prueba-borrador', 'guia', { titulo: 'MARCADOR-BORRADOR-PRIVADO', primeraAccion: 'Reservado.', pasos: [], fuentes: [], fechaVerificacion: '2026-12-24' }, { estado: 'borrador' })
  return { modo: 'gt-prueba', registros, lote: {
    id: 'prueba-' + nombre, fechaCorte: '2026-12-24',
    seleccion: [...new Map(registros.map(r => [r.id,r])).values()].filter((r) => ['aprobado','rectificado'].includes(r.estado)).map(({ id, numero }) => ({ id, numero })),
  } }
}
