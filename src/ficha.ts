// Botones de las fichas, los historiales y las guías: copiar la solicitud y marcar una empresa como propia.
import { guardarMias, leerMias } from './data/mias'

for (const boton of document.querySelectorAll<HTMLButtonElement>('[data-copiar]')) {
  if (!navigator.clipboard) continue
  const inicial = boton.textContent
  let espera: ReturnType<typeof setTimeout>
  boton.hidden = false
  boton.addEventListener('click', async () => {
    const texto = document.getElementById(boton.dataset.copiar!)!
    clearTimeout(espera)
    try {
      await navigator.clipboard.writeText(texto.textContent!)
      boton.textContent = 'Texto copiado'
    } catch {
      const detalle = texto.closest('details')
      if (detalle) detalle.open = true
      boton.textContent = 'Cópialo a mano'
    }
    espera = setTimeout(() => (boton.textContent = inicial), 2500)
  })
}

const marcar = document.querySelector<HTMLButtonElement>('[data-mia]')
if (marcar) {
  const id = marcar.dataset.mia!
  const enlace = document.getElementById('ver-mias')!
  const pintar = () => {
    const mia = leerMias().includes(id)
    marcar.setAttribute('aria-pressed', String(mia))
    marcar.textContent = mia ? 'En mis entidades' : 'Añadir a mis entidades'
    enlace.hidden = !mia
  }
  marcar.addEventListener('click', () => {
    const ids = leerMias()
    guardarMias(ids.includes(id) ? ids.filter((i) => i !== id) : [...ids, id])
    pintar()
  })
  pintar()
  marcar.hidden = false
  marcar.parentElement!.querySelector('small')!.hidden = false
  // Si se marca en otra pestaña o se vuelve atrás, el botón se pone al día.
  addEventListener('storage', pintar)
  addEventListener('pageshow', pintar)
}

const imprimirGuia = document.querySelector<HTMLButtonElement>('[data-imprimir-guia]')
if (imprimirGuia) {
  imprimirGuia.hidden = false
  imprimirGuia.addEventListener('click', () => window.print())
  let plegados: HTMLDetailsElement[] = []
  window.addEventListener('beforeprint', () => {
    if (plegados.length) return
    plegados = [...document.querySelectorAll<HTMLDetailsElement>('.guia-articulo details:not([open])')]
    for (const detalle of plegados) detalle.open = true
  })
  window.addEventListener('afterprint', () => {
    for (const detalle of plegados) detalle.open = false
    plegados = []
  })
}
