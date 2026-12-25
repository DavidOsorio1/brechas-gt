declare module 'virtual:registro-gt' {
  interface Fila {
    id: string
    revision: number
    titulo?: string
    nombre?: string
    entidad?: string
    clase?: string
    sector?: string
    descripcion?: string
    resumen?: string
    exposicion?: string
    nexo?: string
    fechaPublicacion?: string | null
    fechaIncidente?: string | null
    fuentes?: string[]
    guias?: string[]
    categorias?: string[]
    confirmacion?: string
    url?: string
    emisor?: string
    primeraAccion?: string
    pasos?: string[]
    brecha?: string
    personas?: number | null
    impacto?: string | null
    consejo?: string | null
  }
  interface Registro {
    lote: { id: string; fechaCorte: string; version: string; prueba: boolean }
    brecha: Fila[]
    entidad: Fila[]
    fuente: Fila[]
    sector: Fila[]
    categoria: Fila[]
    guia: Fila[]
    respuesta: Fila[]
    rectificacion: Fila[]
    tema: Fila[]
    hito: Fila[]
  }
  const registro: Registro
  export default registro
}
