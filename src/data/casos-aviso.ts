import registro from 'virtual:registro-gt'
import type { CasoAviso } from './coincidencias-aviso'

// Este índice se deriva exclusivamente de la proyección pública del registro.
const publicados = import.meta.env.GT_REVISION_INTEGRADA ? [] : registro.brecha
export const casosAviso: CasoAviso[] = publicados.map(brecha => {
  const entidad = registro.entidad.find(entidad => entidad.id === brecha.entidad)!
  return {
    id: brecha.id, titulo: brecha.titulo, entidad: entidad.nombre,
    alias: [entidad.id], fecha: brecha.fechaIncidente ?? brecha.fechaPublicacion,
    palabras: registro.categoria.filter(c => brecha.categorias.includes(c.id)).map(c => c.nombre),
    ruta: '/brecha/' + brecha.id + '/', estado: 'publicado',
  }
})

// Autorización explícita para el ensayo ficticio. Las investigaciones privadas no son una fuente.
if (import.meta.env.GT_AVISOS_DEMO && !import.meta.env.GT_REVISION_INTEGRADA) casosAviso.push(
  { id: 'ensayo-nube-marzo', titulo: 'Exposición de facturas en marzo', entidad: 'Nube de Ensayo', alias: ['NDE'],
    fecha: '2026-03-12', palabras: ['facturas'], ruta: '/avisar/ejemplos/#ensayo-nube-marzo', estado: 'publicado' },
  { id: 'ensayo-nube-julio', titulo: 'Seguimiento de acceso a nóminas en julio', entidad: 'Nube de Ensayo', alias: ['NDE'],
    fecha: '2026-07-08', palabras: ['nominas'], ruta: '/avisar/ejemplos/#ensayo-nube-julio', estado: 'seguimiento' },
)
