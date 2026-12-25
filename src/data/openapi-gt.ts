import { operaciones } from './api-gt'

export function especificacion(site: URL) {
  const contenido = (schema:object) => ({'application/json':{schema}})
  return {
    openapi:'3.1.0', info:{title:'Brechas Guatemala · API local de consulta',version:'1.0.0',
      description:'Ensayo de lectura. Las condiciones de reutilización están pendientes de aprobación.'},
    servers:[{url:new URL('/api/v1',site).href}],
    paths:Object.fromEntries(operaciones.map(op => ['/'+op.ruta,{get:{
      operationId:op.nombre,summary:op.descripcion,
      parameters:Object.entries(op.propiedades).map(([name,schema])=>{
        const path = name==='id' && op.ruta.includes('{id}')
        return {name,in:path?'path':'query',required:path,schema}
      }),
      responses:{
        '200':{description:'Proyección pública del lote.',content:contenido({type:'object',required:['lote','datos'],properties:{
          lote:{type:'object',required:['id','version','fechaCorte','prueba'],properties:{
            id:{type:'string'},version:{type:'string'},fechaCorte:{type:'string',format:'date'},prueba:{type:'boolean'},
          }},
          datos:{type:'object',description:'Ficha o colección paginada según la operación.'},
        }})},
        ...Object.fromEntries([[400,'Parámetros inválidos'],[403,'Origen no permitido'],[404,'Recurso no disponible'],[405,'Método no admitido'],[429,'Límite temporal superado'],[500,'Consulta no disponible']].map(([codigo,description])=>[codigo,{description}])),
      },
    }}])),
  }
}
