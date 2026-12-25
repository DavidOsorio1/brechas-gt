import registro from 'virtual:registro-gt'
import { indicePublico } from '../../../salidas.mjs'

export const GET = () => Response.json(indicePublico(registro))
