import assert from 'node:assert/strict'
import { Client } from '@modelcontextprotocol/sdk/client/index.js'
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js'

const base = process.argv[2] ?? 'http://127.0.0.1:4326'
const escenario = process.argv[3] ?? 'p05b'
const ver = async (ruta, status = 200, init) => {
  const r = await fetch(base + ruta, init)
  assert.equal(r.status,status,ruta)
  return r
}
const api = async (ruta, status=200, init) => (await ver('/api/v1/'+ruta,status,init)).json()
const web = await (await ver('/datos/registro.json')).json()
assert.equal((await ver('/')).status,200)
if (['sin-api','sin-mcp','apagados'].includes(escenario)) {
  await api('casos',escenario==='sin-mcp' ? 200 : 404)
  if (escenario === 'sin-api') {
    const cliente = new Client({ name:'revision-interruptores', version:'1.0.0' })
    try {
      await cliente.connect(new StreamableHTTPClientTransport(new URL('/mcp',base)))
      assert.equal((await cliente.listTools()).tools.length,8)
      const r = await cliente.callTool({name:'buscar_casos',arguments:{}})
      assert.equal(r.structuredContent.datos.paginacion.total,3)
    } finally { await cliente.close() }
  } else await ver('/mcp',404,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({jsonrpc:'2.0',id:1,method:'tools/list'})})
  await ver('/guias/prueba-guia/')
  console.log(JSON.stringify({escenario,lote:web.lote.id}))
  process.exit(0)
}
if (escenario === 'limite') {
  await api('casos')
  await api('casos',429)
  await ver('/brechas/')
  console.log('Límite comprobado con dos solicitudes; web disponible.')
  process.exit(0)
}
const cliente = new Client({ name:'revision-raged-local', version:'1.0.0' })
try {
  await cliente.connect(new StreamableHTTPClientTransport(new URL('/mcp', base)))
  const { tools } = await cliente.listTools()
  assert.equal(tools.length,8)
  assert(tools.every(t => t.annotations?.readOnlyHint))
  const descubrimiento = await ver('/mcp',200,{
    method:'POST',
    headers:{'Content-Type':'application/json','MCP-Protocol-Version':'2026-07-28','Mcp-Method':'server/discover'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'server/discover',params:{_meta:{
      'io.modelcontextprotocol/protocolVersion':'2026-07-28',
      'io.modelcontextprotocol/clientCapabilities':{},
    }}}),
  })
  assert.deepEqual((await descubrimiento.json()).result.supportedVersions,['2026-07-28'])
  await ver('/mcp',413,{method:'POST',headers:{'Content-Type':'application/json'},body:' '.repeat(16_385)})
  await ver('/mcp',403,{method:'POST',headers:{'Content-Type':'application/json',Origin:'https://example.invalid'},body:'{}'})
  await ver('/mcp',405)

  const consulta = async (ruta,nombre,args={}) => {
    const respuesta = await api(ruta)
    const mcp = await cliente.callTool({name:nombre,arguments:args})
    assert.equal(mcp.isError,undefined,nombre)
    assert.deepEqual(mcp.structuredContent,respuesta,nombre)
    assert.deepEqual(respuesta.lote,web.lote,nombre)
    assert.doesNotMatch(JSON.stringify(respuesta), /MARCADOR-BORRADOR-PRIVADO|hist-h-6103-segundo-debate|ausencias-borradores|[A-Z]:\\Users/)
    console.log(JSON.stringify({escenario,nombre,ruta,respuesta}))
    return respuesta.datos
  }
  const lista = await consulta('casos','buscar_casos')
  assert.deepEqual(lista.elementos.map(x=>x.id),web.brecha.map(x=>x.id))
  await api('casos?limite=21',400)
  await api('casos?departamento=guatemala',400)
  await api('casos?busqueda=1234567890123',400)
  await api('casos?desde=2026-02-30',400)
  await api('casos?anio=2026&anio=2026',400)
  await api('casos',405,{method:'POST'})
  await api('casos',403,{headers:{Origin:'https://example.invalid'}})
  await api('casos/prueba-borrador',404)
  await api('normativas/hist-6103/historial',404)
  await api('primeros-auxilios/inexistente',404)
  assert((await cliente.callTool({name:'buscar_casos',arguments:{limite:50}})).isError)
  assert((await cliente.callTool({name:'ver_historial_normativo',arguments:{id:'hist-6103'}})).isError)
  for (const id of ['codigo','pago','cuenta']) await consulta('primeros-auxilios/'+id,'consultar_primeros_auxilios',{id})
  if (escenario === 'vacio') assert.equal(lista.paginacion.total,0)
  else if (escenario === 'uno') assert.equal(lista.paginacion.total,1)
  else {
    const espera = escenario==='p05b-retirado' ? 2 : 3
    assert.equal(lista.paginacion.total,espera)
    const filtros = await consulta('casos?anio=2026&entidad=prueba-empresa&sector=prueba-comercio&categoria=prueba-identificacion&limite=1','buscar_casos',{
      anio:'2026',entidad:'prueba-empresa',sector:'prueba-comercio',categoria:'prueba-identificacion',limite:1,
    })
    assert.equal(filtros.elementos.length,1)
    if (escenario !== 'p05b-retirado') {
      const caso = await consulta('casos/prueba-caso-1','abrir_caso',{id:'prueba-caso-1'})
      assert.equal(caso.fuentes.length,2)
      assert.equal(caso.revision,escenario==='p05b-corregido' ? 2 : 1)
      assert.equal(caso.fechaPublicacion,escenario==='p05b-corregido' ? '2026-12-05':'2026-12-03')
      assert.match(await (await ver('/brecha/prueba-caso-1/')).text(),/Primera brecha ficticia/)
      const segunda = await consulta('casos?pagina=2&limite=1','buscar_casos',{pagina:2,limite:1})
      assert.notEqual(segunda.elementos[0].id,lista.elementos[0].id)
    } else {
      await api('casos/prueba-caso-1',404)
      assert((await cliente.callTool({name:'abrir_caso',arguments:{id:'prueba-caso-1'}})).isError)
      await ver('/brecha/prueba-caso-1/',404)
    }
    await consulta('entidades/prueba-institucion','ver_entidad',{id:'prueba-institucion'})
    await consulta('guias/prueba-guia','consultar_guia',{id:'prueba-guia'})
    await consulta('ausencias','consultar_ausencias')
    const tema = await consulta('ausencias?id=prueba-tema','consultar_ausencias',{id:'prueba-tema'})
    assert.equal(tema.instrumentos.elementos.filter(i=>i.clase==='iniciativa').length,2)
    await consulta('normativas/prueba-norma/historial?hito=prueba-hito-c','ver_historial_normativo',{id:'prueba-norma',hito:'prueba-hito-c'})
    const estados = await consulta('normativas/prueba-norma/implementacion','ver_avances_institucionales',{id:'prueba-norma'})
    assert.equal(estados.juridico[0].estado,'suspension-reportada')
    assert.equal(estados.mecanismos.elementos[0].operativo.estado,'sin-verificar')
  }
  const rss = await (await ver('/rss.xml')).text()
  assert.equal(rss.includes('/brecha/prueba-caso-1/'),!['p05b-retirado','vacio'].includes(escenario))
  const doc = await api('openapi.json')
  assert.equal(doc.openapi,'3.1.0')
  assert.equal(Object.keys(doc.paths).length,8)
  await ver('/conectar/')
  await ver('/desarrolladores/')
  console.log(JSON.stringify({escenario,cliente:cliente.getServerVersion(),herramientas:tools.map(t=>t.name),resultado:'correcto'}))
} finally {
  await cliente.close()
}
