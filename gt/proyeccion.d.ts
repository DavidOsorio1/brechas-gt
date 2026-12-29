export interface RelacionEditorial {
  rol: 'marco' | 'antecedente' | 'iniciativa' | 'relacionado' | 'diseno' | 'investigacion' | 'implementacion'
  objeto?: string
  titulo?: string
  estadoDocumentado?: string
  fuentePrincipal?: string
  temas?: string[]
}

export interface RegistroPublico {
  jurisdiccion: { id: string; nombre: string; ausencias: boolean }[]
  relaciones?: Record<string, RelacionEditorial>
  lote: { id: string; version: string; fechaCorte: string; prueba: boolean }
  brecha: { id: string; revision: number; entidad: string; titulo: string; resumen: string; fechaPublicacion: string; categorias: string[]; confirmacion: string; fuentes: string[]; guias?: string[]; seccionesGuias?: { guia: string; seccion: string }[]; fechaIncidente?: string; personas?: number; impacto?: string; consejo?: string; exposicion: string; nexo: string;
    datosPersonales?: 'desconocida' | 'descartada' | 'confirmada'; alcancePorConfirmar?: boolean;
    riesgo?: string; fundamentoRiesgo?: string; cifras?: Record<string, { precision: string; valor?: number }> }[]
  entidad: { id: string; nombre: string; clase: string; sector: string; descripcion?: string }[]
  sector: { id: string; nombre: string }[]
  categoria: { id: string; nombre: string }[]
  fuente: { id: string; titulo: string; url: string; emisor?: string; fechaPublicacion?: string; localizador?: string }[]
  guia: {
    id: string
    revision: number
    titulo: string
    introduccion?: string
    primeraAccion: string
    pasos: (string | { titulo: string; texto: string })[]
    evitar?: string[]
    recomendaciones?: string[]
    secciones?: {
      id: string
      titulo: string
      primeraAccion: string
      pasos: string[]
      continua?: string
      fundamento: {
        clase: 'obligacion' | 'derecho' | 'tramite' | 'institucional' | 'seguridad' | 'editorial'
        texto: string
        fuentes: string[]
      }[]
      plantillas?: { titulo: string; texto: string }[]
    }[]
    ayuda?: {
      nombre: string
      alcance: string
      limite: string
      canal: string
      fuente: string
      comprobacion: string
      telefono?: string
    }[]
    categorias?: string[]
    fuentes: string[]
    fechaVerificacion: string
  }[]
  respuesta: { brecha: string; resumen: string; fuentes?: string[] }[]
  rectificacion: { brecha: string; resumen: string; fuentes?: string[] }[]
  tema: { id: string; titulo: string; resumen: string; importancia?: string; orientacion?: string; situacion?: string; panorama?: string; pendiente?: string; notaEditorial?: string }[]
  instrumento: (Partial<RelacionEditorial> & { temasPresentacion?: string[]; id: string; temas: string[]; titulo: string; clase: string; numero?: string; fechaPrimeraIniciativa?: string; fuentes?: string[] })[]
  hito: { id: string; titulo: string; resumen: string; fecha?: string; certeza: string; etapa: string; actividadParlamentaria?: boolean; fechaPublicacion?: string; estado?: string; fechaVerificacion?: string; instrumentos: string[]; fuentes: string[] }[]
  componente: { id: string; instrumento: string; titulo: string; fase: string; resumen?: string; fuentes?: string[] }[]
  evaluacion: { id: string; instrumento: string; eje: 'juridico' | 'operativo'; componente?: string; certeza?: string; fechaVerificacion?: string; desde?: string; hasta?: string; estado: string; resumen: string; fuentes: string[] }[]
}
