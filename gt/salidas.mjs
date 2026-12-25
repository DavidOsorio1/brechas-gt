import { consultarBrechas } from './consultas.mjs'

const escapar = (valor) => String(valor).replace(/[&<>"']/g, (c) =>
  ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&apos;' })[c],
)

export function indicePublico(registro) {
  const { lote, entidad, sector, categoria } = registro
  const brecha = consultarBrechas(registro).map(({ id, revision, titulo, resumen, entidad, categorias, confirmacion, fechaPublicacion }) =>
    ({ id, revision, titulo, resumen, entidad, categorias, confirmacion, fechaPublicacion }),
  )
  return { lote, entidad, sector, categoria, brecha }
}

export function tarjetaSocial(registro, id) {
  const caso = registro.brecha.find((caso) => caso.id === id)
  if (!caso) return undefined
  const letras = Array.from(caso.titulo)
  const titulo = letras.length > 60 ? letras.slice(0, 59).join('') + '…' : caso.titulo
  return '<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">' +
    '<rect width="1200" height="630" fill="#f4f7fd"/><g fill="#18243d" font-family="system-ui,sans-serif">' +
    '<text x="64" y="120" font-size="42">Brechas Guatemala</text><text x="64" y="300" font-size="30">' +
    escapar(titulo) + '</text><text x="64" y="550" font-size="23">' +
    escapar(registro.lote.id + ' · revisión ' + caso.revision) + '</text></g></svg>'
}

// Contrato local para la futura ruta RSS. El dominio lo aporta el consumidor.
export function serializarRss(registro, origen) {
  const items = consultarBrechas(registro).slice(0,20).map((caso) => {
    const url = new URL('/brecha/' + caso.id + '/', origen).href
    return '<item><title>' + escapar(caso.titulo) + '</title><link>' + escapar(url) +
      '</link><guid>' + escapar(url) + '</guid><description>' + escapar(caso.resumen) + '</description></item>'
  })
  return '<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>Brechas Guatemala</title><link>' +
    escapar(new URL('/', origen).href) + '</link><description>Lote ' + escapar(registro.lote.id) + '</description>' +
    items.join('') + '</channel></rss>'
}
