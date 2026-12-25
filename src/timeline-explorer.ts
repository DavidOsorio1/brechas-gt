import { scaleUtc } from 'd3-scale'
import { utcYear } from 'd3-time'
import { periodoTemporal, agruparPuntos, type PeriodoTemporal } from './data/eje-temporal'

type Punto = PeriodoTemporal & { fila: HTMLElement }

function dibujar<K extends keyof SVGElementTagNameMap>(padre: SVGElement, nombre: K, attrs: Record<string, string | number>) {
  const nodo = document.createElementNS('http://www.w3.org/2000/svg', nombre)
  for (const [clave, valor] of Object.entries(attrs)) nodo.setAttribute(clave, String(valor))
  padre.append(nodo)
  return nodo
}

export function activarExplorador(raiz: HTMLElement) {
  const obtener = <T extends HTMLElement>(s: string) => raiz.querySelector<T>(s)!
  const filas = [...raiz.querySelectorAll<HTMLElement>('.cronologia-ausencias > li')].reverse()
  if (!filas.length) return
  const grupos = [...raiz.querySelectorAll<HTMLElement>('.grupo-cronologia')]
  const form = obtener<HTMLFormElement>('form')
  const svg = raiz.querySelector<SVGSVGElement>('svg')!
  const resumen = obtener('.seleccion-temporal')
  const anterior = obtener<HTMLButtonElement>('[data-anterior]')
  const siguiente = obtener<HTMLButtonElement>('[data-siguiente]')
  const orden = obtener<HTMLSelectElement>('.orden-cronologia select')
  const puntos = filas.flatMap(fila => {
    const periodo = periodoTemporal(fila.dataset.fecha)
    return periodo ? [{ fila, ...periodo }] : []
  })
  let visibles = filas
  let seleccion: HTMLElement | undefined

  function grafico() {
    svg.replaceChildren()
    const width = Math.max(280, Math.round(svg.clientWidth))
    svg.setAttribute('viewBox', `0 0 ${width} 120`)
    const filtrados = puntos.filter(p => !p.fila.hidden)
    const rango = filtrados.length ? filtrados : puntos
    if (!rango.length) return
    const inicio = utcYear.floor(new Date(Math.min(...rango.map(p => +p.inicio))))
    const fin = utcYear.offset(utcYear.floor(new Date(Math.max(...rango.map(p => +p.fin)))), 1)
    const x = scaleUtc().domain([inicio,fin]).range([24,width-24])
    const pos = (p: Punto) => (x(p.inicio) + x(p.fin)) / 2
    dibujar(svg,'line',{x1:24,x2:width-24,y1:88,y2:88,class:'eje-temporal'})
    for (const t of x.ticks(Math.max(2, Math.floor(width/88)))) {
      dibujar(svg,'line',{x1:x(t),x2:x(t),y1:20,y2:91,class:'marca-temporal'})
      dibujar(svg,'text',{x:x(t),y:110,'text-anchor':'middle'}).textContent = String(t.getUTCFullYear())
    }
    const seleccionada = filtrados.find(p => p.fila === seleccion)
    if (seleccionada) dibujar(svg,'line',{x1:pos(seleccionada),x2:pos(seleccionada),y1:12,y2:88,class:'marca-seleccion'})
    const agrupados = agruparPuntos(filtrados,pos,23)
    for (const p of filtrados) {
      if (+p.inicio !== +p.fin) dibujar(svg,'line',{x1:x(p.inicio),x2:x(p.fin),y1:76,y2:76,class:'intervalo-temporal'})
    }
    for (const [indice,grupo] of agrupados.entries()) {
      const actual = grupo.findIndex(p => p.fila === seleccion)
      const p = grupo[actual >= 0 ? actual : 0]
      const y = 37 + (indice % 2) * 23
      const etiqueta = grupo.length === 1 ? p.fila.querySelector('strong')!.textContent! : grupo.length + ' acontecimientos cercanos. Activar para recorrer el grupo.'
      const g = dibujar(svg,'g',{tabindex:0,role:'button','aria-label':etiqueta,'aria-pressed':actual >= 0 ? 'true':'false',class:'punto-temporal evento-'+p.fila.dataset.categoria})
      dibujar(g,'title',{}).textContent = etiqueta
      dibujar(g,'circle',{cx:pos(grupo[0]),cy:y,r:12,class:'objetivo-temporal'})
      dibujar(g,'circle',{cx:pos(grupo[0]),cy:y,r:grupo.length > 1 ? 9 : 5,class:'nodo-temporal'})
      if (grupo.length > 1) dibujar(g,'text',{x:pos(grupo[0]),y:y+3,'text-anchor':'middle',class:'total-punto'}).textContent = String(grupo.length)
      function activar() {
        elegir(grupo[(actual+1)%grupo.length].fila,false)
        svg.querySelectorAll<SVGGElement>('g')[indice]?.focus()
      }
      g.addEventListener('click',activar)
      g.addEventListener('keydown',e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); activar() } })
    }
  }

  function elegir(fila: HTMLElement | undefined, expandir: boolean) {
    seleccion?.removeAttribute('data-seleccionado')
    seleccion = fila
    resumen.replaceChildren()
    if (fila) {
      fila.dataset.seleccionado = ''
      const titulo = document.createElement('h3')
      titulo.textContent = fila.querySelector('strong')!.textContent
      const detalle = fila.querySelector('.detalle-hito p')!.cloneNode(true)
      const enlace = document.createElement('a')
      enlace.href = '#' + fila.id
      enlace.textContent = 'Ver acontecimiento y fuentes'
      resumen.append(titulo,detalle,enlace)
      if (expandir) fila.querySelector('details')!.open = true
    }
    const i = fila ? visibles.indexOf(fila) : -1
    anterior.disabled = i <= 0
    siguiente.disabled = i < 0 || i >= visibles.length-1
    grafico()
  }

  function filtrar() {
    const datos = new FormData(form)
    const instrumento = String(datos.get('instrumento') || '')
    for (const f of filas) f.hidden = !['anio','etapa'].every(c => !datos.get(c) || datos.get(c) === f.dataset[c]) ||
      !!instrumento && !f.dataset.instrumentos?.split(' ').includes(instrumento)
    for (const grupo of grupos) grupo.hidden = !grupo.querySelector('li:not([hidden])')
    visibles = filas.filter(f => !f.hidden)
    obtener('.resultado-ausencias').textContent = visibles.length ? visibles.length + ' acontecimientos' : 'No hay acontecimientos con estos filtros.'
    elegir(seleccion && !seleccion.hidden ? seleccion : visibles.find(f => f.id === raiz.dataset.ultimo) ?? visibles.findLast(f => !!f.dataset.fecha) ?? visibles[0],false)
  }
  function irAlHito() {
    const elegido = filas.find(f => '#' + f.id === location.hash)
    if (!elegido) return
    if (elegido.hidden) { form.reset(); filtrar() }
    elegir(elegido,true)
    elegido.querySelector('summary')?.focus({preventScroll:true})
    elegido.scrollIntoView({block:'nearest',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant':'smooth'})
  }

  obtener('.explorador-temporal').hidden = false
  obtener('.orden-cronologia').hidden = false
  const instrumento = form.elements.namedItem('instrumento') as HTMLSelectElement
  const solicitado = new URLSearchParams(location.search).get('instrumento')
  if (solicitado && [...instrumento.options].some(o => o.value === solicitado)) instrumento.value = solicitado
  for (const enlace of document.querySelectorAll<HTMLAnchorElement>('[data-explorar-instrumento]')) {
    enlace.addEventListener('click', evento => {
      if (evento.ctrlKey || evento.metaKey || evento.shiftKey || evento.altKey) return
      const id = enlace.dataset.explorarInstrumento
      if (!id || ![...instrumento.options].some(o => o.value === id)) return
      evento.preventDefault()
      form.reset()
      instrumento.value = id
      filtrar()
      obtener('#cronologia-detallada').scrollIntoView({block:'start'})
    })
  }
  form.addEventListener('change',filtrar)
  form.addEventListener('reset',() => queueMicrotask(filtrar))
  obtener('[data-restablecer]').addEventListener('click',() => { elegir(undefined,false); form.reset() })
  anterior.addEventListener('click',() => elegir(visibles[visibles.indexOf(seleccion!)-1],false))
  siguiente.addEventListener('click',() => elegir(visibles[visibles.indexOf(seleccion!)+1],false))
  orden.addEventListener('change',() => {
    const padre = obtener('.grupos-cronologia')
    for (const grupo of orden.value === 'asc' ? grupos.toReversed() : grupos) {
      padre.append(grupo)
      const lista = grupo.querySelector('ol')!
      for (const fila of [...lista.children].reverse()) lista.append(fila)
    }
  })
  for (const fila of filas) fila.querySelector('details')?.addEventListener('toggle',e => {
    if ((e.currentTarget as HTMLDetailsElement).open && seleccion !== fila) elegir(fila,false)
  })
  window.addEventListener('hashchange',irAlHito)
  new ResizeObserver(grafico).observe(svg)
  filtrar()
  irAlHito()
}
