import type { RegistroPublico } from './proyeccion'
export function indicePublico(registro: RegistroPublico): object
export function tarjetaSocial(registro: RegistroPublico, id: string): string | undefined
export function serializarRss(registro: RegistroPublico, origen: string): string
