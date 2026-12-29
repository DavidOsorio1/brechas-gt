import { cifrarAviso } from './data/cifrar-aviso'
import { coincidencias, type CasoAviso } from './data/coincidencias-aviso'
const clave = import.meta.env.GT_AVISOS_PUBLICA as JsonWebKey
import { claveDePrueba, esLocal, origenTurnstile } from './data/turnstile'

interface Turnstile {
  render(caja: HTMLElement, opciones: Record<string, unknown>): string
  remove(id: string): void
}
const claveTurnstile = esLocal(location.hostname) ? claveDePrueba : import.meta.env.PUBLIC_GT_TURNSTILE_SITEKEY
const turnstileDe = () => (window as unknown as { turnstile?: Turnstile }).turnstile
let guion: Promise<Turnstile> | undefined

// Se descarga al enviar: quien solo lee la página no se conecta a Turnstile.
const cargarTurnstile = () =>
  (guion ??= new Promise<Turnstile>((resolve, reject) => {
    const listo = () => {
      const turnstile = turnstileDe()
      if (turnstile) resolve(turnstile)
      else reject(Error('Turnstile no está disponible'))
    }
    if (turnstileDe()) return listo()
    const script = document.createElement('script')
    script.src = origenTurnstile + '/turnstile/v0/api.js?render=explicit'
    script.onload = listo
    script.onerror = () => reject(Error('No se ha podido cargar Turnstile'))
    document.head.append(script)
  }).catch((error: unknown) => {
    guion = undefined
    throw error
  }))

/** El código que demuestra al Worker que envía una persona. Solo sirve una vez y durante cinco minutos. */
async function comprobar(caja: HTMLElement, alPedirAyuda: () => void) {
  const turnstile = await cargarTurnstile()
  let id: string | undefined
  try {
    return await new Promise<string>((resolve, reject) => {
      const fallo = () => {
        reject(Error('Turnstile no ha dado el visto bueno'))
        return true
      }
      id = turnstile.render(caja, {
        sitekey: claveTurnstile,
        language: 'es',
        theme: document.documentElement.dataset.tema === 'oscuro' ? 'dark' : 'light',
        size: 'flexible',
        appearance: 'interaction-only',
        retry: 'never',
        callback: resolve,
        'before-interactive-callback': alPedirAyuda,
        'error-callback': fallo,
        'timeout-callback': fallo,
        'unsupported-callback': fallo,
      })
    })
  } finally {
    if (id) turnstile.remove(id)
  }
}

const formato = new Intl.NumberFormat('es-GT', { useGrouping: 'always' })
const cifradoDisponible = !!globalThis.crypto?.subtle
let clavePublica: Promise<CryptoKey> | undefined
const obtenerClave = () =>
  (clavePublica ??= crypto.subtle.importKey('jwk', clave, { name: 'RSA-OAEP', hash: 'SHA-256' }, false, [
    'wrapKey',
  ]))

const nodosPorForm = new WeakMap<
  HTMLFormElement,
  {
    button: HTMLButtonElement
    estado: HTMLElement
    ayuda: HTMLElement
    usados: HTMLElement
    sinScript: HTMLElement
  }
>()

function nodosDe(form: HTMLFormElement) {
  let nodos = nodosPorForm.get(form)
  if (!nodos) {
    nodos = {
      button: form.querySelector<HTMLButtonElement>('button[type="submit"]')!,
      estado: form.querySelector<HTMLElement>('#estado')!,
      ayuda: form.querySelector<HTMLElement>('#minimo')!,
      usados: form.querySelector<HTMLElement>('#usados')!,
      sinScript: form.querySelector<HTMLElement>('#sin-script')!,
    }
    nodosPorForm.set(form, nodos)
  }
  return nodos
}

function actualizar(texto: HTMLTextAreaElement) {
  const { button, estado, ayuda, usados, sinScript } = nodosDe(texto.form!)
  const mensaje = texto.value.trim()
  const faltan = texto.minLength - mensaje.length
  usados.textContent = formato.format(texto.value.length)
  if (!texto.value) ayuda.textContent = `Mínimo ${texto.minLength} caracteres`
  else if (faltan > 0)
    ayuda.textContent = faltan === 1 ? 'Falta 1 carácter' : `Faltan ${faltan} caracteres`
  else ayuda.textContent = 'Solo texto'

  button.disabled =
    !cifradoDisponible || texto.readOnly || faltan > 0 || texto.value.length > texto.maxLength
  if (!cifradoDisponible)
    estado.textContent =
      'Para cifrar el aviso, abre la web por HTTPS en un navegador compatible con Web Crypto.'
  sinScript.hidden = true
  return { button, estado, mensaje }
}

const seleccion = new WeakMap<HTMLFormElement, string>()
const descartadas = new WeakMap<HTMLFormElement, boolean>()

function mostrarCoincidencias(texto: HTMLTextAreaElement) {
  const form = texto.form!
  const espacio = form.querySelector<HTMLElement>('#coincidencias')!
  const casos = JSON.parse(form.dataset.casos ?? '[]') as CasoAviso[]
  const resultados = coincidencias(texto.value, casos)
  espacio.replaceChildren()
  espacio.hidden = resultados.length === 0
  for (const { caso, probable } of resultados) {
    const ficha = document.createElement('p')
    ficha.textContent = probable
      ? caso.estado === 'publicado' ? 'Este incidente ya está publicado. ' : 'Este caso tiene seguimiento comunicado públicamente. '
      : 'Tu aviso podría estar relacionado con este caso. '
    const enlace = document.createElement('a')
    enlace.href = caso.ruta
    enlace.target = '_blank'
    enlace.rel = 'noopener noreferrer'
    enlace.textContent = 'Consultar: ' + caso.titulo + (caso.fecha ? ' (' + caso.fecha + ')' : '')
    ficha.append(enlace, ' ')
    const aportar = document.createElement('button')
    aportar.type = 'button'
    aportar.textContent = 'Aportar información adicional'
    aportar.onclick = () => {
      seleccion.set(form, caso.id)
      descartadas.delete(form)
      form.querySelector<HTMLElement>('#estado')!.textContent = 'Tu mensaje se enviará como información adicional a ' + caso.titulo + '.'
    }
    ficha.append(aportar)
    espacio.append(ficha)
  }
  if (resultados.length) {
    const diferente = document.createElement('button')
    diferente.type = 'button'
    diferente.textContent = 'Reportar un incidente diferente'
    diferente.onclick = () => {
      seleccion.delete(form)
      descartadas.set(form, true)
      form.querySelector<HTMLElement>('#estado')!.textContent = 'Tu mensaje se enviará como un aviso nuevo.'
    }
    espacio.append(diferente)
  }
}

function iniciar() {
  const texto = document.querySelector<HTMLTextAreaElement>('#aviso textarea#texto')
  if (texto) { actualizar(texto); mostrarCoincidencias(texto) }
}

function mostrarRecibo(form: HTMLFormElement, recibido: boolean) {
  const recibo = form.querySelector<HTMLElement>('#recibo')!
  const texto = form.querySelector<HTMLTextAreaElement>('#texto')!
  form.querySelector<HTMLElement>('#redaccion')!.hidden = recibido
  recibo.hidden = !recibido
  const destino = recibido ? recibo : texto
  destino.focus({ preventScroll: true })
  destino.scrollIntoView({ block: 'nearest' })
}

document.addEventListener('click', (event) => {
  if (!(event.target instanceof Element)) return
  const otro = event.target.closest<HTMLButtonElement>('#aviso #otro')
  if (otro?.form) mostrarRecibo(otro.form, false)
})

document.addEventListener('input', (event) => {
  const texto = event.target
  if (!(texto instanceof HTMLTextAreaElement) || !texto.matches('#aviso #texto')) return
  seleccion.delete(texto.form!)
  descartadas.delete(texto.form!)
  mostrarCoincidencias(texto)
  const { estado } = actualizar(texto)
  if (cifradoDisponible) estado.textContent = ''
})

document.addEventListener('submit', async (event) => {
  const form = event.target
  if (!(form instanceof HTMLFormElement) || form.id !== 'aviso') return
  event.preventDefault()
  const texto = form.querySelector<HTMLTextAreaElement>('#texto')!
  const { button, estado, mensaje } = actualizar(texto)
  if (button.disabled) return

  const caso = seleccion.get(form)
  const tipo = caso ? 'adicional' : descartadas.get(form) ? 'diferente' : 'nuevo'
  button.disabled = texto.readOnly = true
  form.querySelectorAll<HTMLButtonElement>('#coincidencias button').forEach(opcion => { opcion.disabled = true })
  form.querySelectorAll<HTMLButtonElement>('#coincidencias button').forEach(opcion => { opcion.disabled = true })
  button.setAttribute('aria-busy', 'true')
  estado.textContent = ''
  const sinComprobar =
    'No hemos podido comprobar que no eres un programa. Inténtalo de nuevo, desactiva los bloqueadores en esta página o vuelve a cargar la página.'
  try {
    const codigo = import.meta.env.GT_AVISOS_DEMO ? 'p06e-local' : await comprobar(form.querySelector<HTMLElement>('#comprobacion')!, () => {
      estado.textContent = 'Marca la casilla para terminar de enviar el aviso.'
    }).catch(() => undefined)
    if (!codigo) {
      estado.textContent = sinComprobar
      return
    }
    estado.textContent = ''
    const res = await fetch('/api/aviso', {
      method: 'POST',
      credentials: 'omit',
      redirect: 'error',
      headers: { 'X-Turnstile': codigo },
      body: await cifrarAviso(JSON.stringify({ texto: mensaje, tipo, caso }), obtenerClave()),
    })
    // 409: el navegador ha repetido el envío y ya estaba guardado.
    if (res.status === 201 || res.status === 409) {
      form.querySelector<HTMLElement>('#recibido')!.textContent =
        caso ? 'Información adicional recibida' : 'Aviso nuevo recibido'
      form.querySelector<HTMLElement>('#gracias')!.textContent =
        caso ? 'Este incidente ya se encuentra documentado en Brechas Guatemala. Puedes consultar la información disponible y sus actualizaciones.'
          : 'Hemos recibido tu reporte. Analizaremos la información proporcionada para determinar si cumple los criterios de incorporación al registro.'
      texto.value = ''
      seleccion.delete(form)
      descartadas.delete(form)
      mostrarCoincidencias(texto)
      mostrarRecibo(form, true)
    } else {
      estado.textContent =
        res.status === 429
          ? 'Demasiados intentos. Espera un minuto y vuelve a intentarlo.'
          : res.status === 403
            ? sinComprobar
            : 'No se pudo guardar el aviso. Vuelve a intentarlo más tarde.'
    }
  } catch {
    estado.textContent =
      'No hemos podido confirmar el envío. Comprueba tu conexión e inténtalo de nuevo.'
  } finally {
    button.removeAttribute('aria-busy')
    texto.readOnly = false
    form.querySelectorAll<HTMLButtonElement>('#coincidencias button').forEach(opcion => { opcion.disabled = false })
    actualizar(texto)
  }
})

iniciar()
window.addEventListener('pageshow', iniciar)
