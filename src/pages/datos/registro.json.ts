import registro from 'virtual:registro-gt'
import { indicePublico } from '../../../gt/salidas.mjs'
export const GET = () => Response.json(indicePublico(registro))
