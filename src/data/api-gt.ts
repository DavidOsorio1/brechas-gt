import registro from 'virtual:registro-gt'
import { consultarBrechas, consultarTema } from '../../gt/consultas.mjs'
import { fechasDocumentadas } from './ausencias'

export class ArgumentoInvalido extends Error {
  constructor(message: string, readonly status = 400) { super(message) }
}
const id = { type:'string',pattern:'^[a-z0-9][a-z0-9-]{0,79}$' }
const texto = { type:'string',minLength:1,maxLength:80 }
const fecha = { type:'string',format:'date' }
const anio = { type:'string',pattern:'^[0-9]{4}$' }
const limite = { type:'integer',minimum:1,maximum:20,default:5 }
const pagina = { type:'integer',minimum:1,maximum:500,default:1 }
const paginacion = { pagina, limite }
const filtros = {
  ...paginacion, anio, entidad:id, sector:id, categoria:id, desde:fecha, hasta:fecha,
  clase:{type:'string',enum:['empresa','institucion-publica','otra']},
  confirmacion:{type:'string',enum:['exposicion-confirmada','alcance-documentado']}, busqueda:texto,
}
export const operaciones = [
  { ruta:'casos', nombre:'buscar_casos', descripcion:'Busca casos documentados por texto, fecha y categorías públicas.', propiedades:filtros },
  { ruta:'casos/{id}', nombre:'abrir_caso', descripcion:'Consulta un caso por su identificador estable, con fuentes.', propiedades:{id} },
  { ruta:'entidades/{id}', nombre:'ver_entidad', descripcion:'Consulta el perfil y el historial paginado de una entidad.', propiedades:{id,...paginacion} },
  { ruta:'guias/{id}', nombre:'consultar_guia', descripcion:'Consulta una guía y sus fuentes.', propiedades:{id} },
  { ruta:'primeros-auxilios/{id}', nombre:'consultar_primeros_auxilios', descripcion:'Consulta una guía del contrato de Primeros Auxilios. En ensayo usa ejemplos ficticios.', propiedades:{id} },
  { ruta:'ausencias', nombre:'consultar_ausencias', descripcion:'Consulta temas, instrumentos y acontecimientos documentados de Ausencias.', propiedades:{id,...paginacion} },
  { ruta:'normativas/{id}/historial', nombre:'ver_historial_normativo', descripcion:'Consulta acontecimientos y fechas documentadas de un instrumento.', propiedades:{id,hito:id,...paginacion} },
  { ruta:'normativas/{id}/implementacion', nombre:'ver_avances_institucionales', descripcion:'Distingue el diseño, el estado jurídico y la operación documentada.', propiedades:{id,...paginacion} },
] as const
type Operacion = typeof operaciones[number]
type Campo = string | number
const falta = () => { throw new ArgumentoInvalido('No encontramos el recurso solicitado.',404) }
const validarFecha = (v: string) => /^\d{4}-\d{2}-\d{2}$/.test(v) &&
  Number.isFinite(Date.parse(v)) && new Date(v).toISOString().slice(0,10) === v

export function validar(op: Operacion, entrada: unknown, deUrl = false) {
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada)) throw new ArgumentoInvalido('Se esperaba un objeto de parámetros.')
  const salida: Record<string, Campo> = Object.create(null)
  const props: Record<string,{ type:string; pattern?:string; enum?:readonly string[]; format?:string; minimum?:number; maximum?:number }> = op.propiedades
  for (const [k,v] of Object.entries(entrada)) {
    if (!Object.hasOwn(props,k)) throw new ArgumentoInvalido('Hay un parámetro no admitido.')
    const p = props[k]
    if (p.type === 'integer') {
      const n = deUrl && typeof v === 'string' && /^\d{1,3}$/.test(v) ? Number(v) : v
      if (typeof n !== 'number' || !Number.isInteger(n) || n < p.minimum! || n > p.maximum!) throw new ArgumentoInvalido('Fuera del rango permitido: ' + k)
      salida[k] = n
    } else {
      if (typeof v !== 'string' || v.length > 80 || !v.trim() ||
          p.pattern && !new RegExp(p.pattern).test(v) ||
          p.enum && !p.enum.includes(v) ||
          p.format === 'date' && !validarFecha(v) ||
          k === 'busqueda' && (!/^[\p{L}\p{M}\p{N} ._-]+$/u.test(v) || /\d{5,}/.test(v) || v.replace(/\D/g,'').length >= 9)) {
        throw new ArgumentoInvalido('Valor no admitido: ' + k)
      }
      salida[k] = v
    }
  }
  if (op.ruta.includes('{id}') && !salida.id) throw new ArgumentoInvalido('Indica el identificador.')
  if (salida.desde && salida.hasta && salida.desde > salida.hasta) throw new ArgumentoInvalido('La fecha inicial supera la final.')
  return salida
}

const fuentes = new Map(registro.fuente.map(f => [f.id,f]))
const conFuentes = <T extends { fuentes?: string[] }>(r: T) => ({
  ...r,
  fuentes: (r.fuentes ?? []).flatMap(id => fuentes.get(id) ?? []),
})
const buscar = <T extends {id:string}>(filas:T[], id?:string) => filas.find(f => f.id === id) ?? falta()
const fechaHito = (a:{fecha?:string;id:string}, b:{fecha?:string;id:string}) =>
  (a.fecha ?? '9999').localeCompare(b.fecha ?? '9999') || a.id.localeCompare(b.id)

export function consultar(op: Operacion, entrada: Record<string,Campo>, base: URL) {
  const { id, hito, ...f } = entrada
  const numero = Number(f.pagina ?? 1)
  const tamano = Number(f.limite ?? 5)
  const paginar = <T, R = T>(filas:T[], convertir?: (fila: T) => R) => ({
    elementos: filas.slice((numero-1)*tamano,numero*tamano).map(f => convertir ? convertir(f) : f),
    paginacion:{pagina:numero,limite:tamano,total:filas.length, siguiente:numero*tamano < filas.length ? numero+1 : null},
  })
  const ficha = (r:typeof registro.brecha[number]) => ({
    ...conFuentes(r), fechaPublicacion:r.fechaPublicacion ?? null, personas:r.personas ?? null,
    url:new URL('/brecha/'+r.id+'/',base).href,
    respuestas:registro.respuesta.filter(x=>x.brecha===r.id).map(conFuentes),
    rectificaciones:registro.rectificacion.filter(x=>x.brecha===r.id).map(conFuentes),
  })
  const instrumentoPublico = (i:typeof registro.instrumento[number] & { ponentes?: string[] }) => {
    const { ponentes: _ponentes, ...publico } = i
    return conFuentes(publico)
  }
  const normativas = (id:string) => buscar(registro.instrumento,id)
  const hitoPublico = (h:typeof registro.hito[number]) => {
    const { estado, ...otros } = h
    return conFuentes(estado && estado !== 'registrado' ? {...otros,estado} : otros)
  }
  const etapas = (id:string) => registro.hito.filter(h=>h.instrumentos.includes(id)).sort(fechaHito)
  const envoltura = (datos:unknown) => ({ lote:registro.lote, datos })
  switch (op.nombre) {
    case 'buscar_casos': return envoltura(paginar(consultarBrechas(registro,f as Record<string,string>),ficha))
    case 'abrir_caso': return envoltura(ficha(buscar(registro.brecha,String(id))))
    case 'ver_entidad': {
      const entidad = buscar(registro.entidad,String(id))
      return envoltura({entidad,url:new URL('/empresa/'+entidad.id+'/',base).href,casos:paginar(consultarBrechas(registro,{entidad:entidad.id}),ficha)})
    }
    case 'consultar_guia':
    case 'consultar_primeros_auxilios': {
      const aux = op.nombre === 'consultar_primeros_auxilios'
      const guia = buscar(registro.guia.filter(g => (g.clase === 'primeros-auxilios') === aux),String(id))
      return envoltura({...conFuentes(guia),url:aux ? null : new URL('/guias/'+guia.id+'/',base).href})
    }
    case 'consultar_ausencias': {
      if (!id) return envoltura(paginar(registro.tema))
      const tema = consultarTema(registro,String(id)) ?? falta()
      return envoltura({
        tema:tema.tema, instrumentos:paginar(tema.instrumentos,instrumentoPublico),
        fechas:fechasDocumentadas(tema.hitos,registro.lote.fechaCorte),
        cronologia:paginar(tema.hitos,hitoPublico),
      })
    }
    case 'ver_historial_normativo': {
      const instrumento = normativas(String(id))
      const hitos = etapas(instrumento.id)
      return envoltura({instrumento:instrumentoPublico(instrumento),fechas:fechasDocumentadas(hitos,registro.lote.fechaCorte),
        historial:hito ? hitoPublico(buscar(hitos,String(hito))) : paginar(hitos,hitoPublico)})
    }
    case 'ver_avances_institucionales': {
      const instrumento = normativas(String(id))
      const at = registro.lote.fechaCorte
      const registros = registro.evaluacion.filter(e=>e.instrumento===instrumento.id && (!e.desde || e.desde <= at) && (!e.hasta || e.hasta >= at))
        .sort((a,b) => (b.fechaVerificacion ?? '').localeCompare(a.fechaVerificacion ?? '') || a.id.localeCompare(b.id))
      return envoltura({ instrumento:instrumentoPublico(instrumento),
        juridico: registros.filter(e=>e.eje==='juridico' && !e.componente).map(conFuentes),
        mecanismos:paginar(registro.componente.filter(c=>c.instrumento===instrumento.id),c=>({
          ...conFuentes(c), juridico:registros.find(e=>e.eje==='juridico' && e.componente===c.id) ? conFuentes(registros.find(e=>e.eje==='juridico' && e.componente===c.id)!) : null,
          operativo:registros.find(e=>e.eje==='operativo' && e.componente===c.id) ? conFuentes(registros.find(e=>e.eje==='operativo' && e.componente===c.id)!) : null,
        })),
        limitacion:'La creación prevista o jurídica no acredita que un mecanismo esté en operación.' })
    }
  }
}
