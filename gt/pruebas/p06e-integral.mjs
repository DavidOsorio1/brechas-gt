import { spawn, spawnSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, writeFile } from 'node:fs/promises'
import { setTimeout as wait } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const demo = 'integral-' + Date.now()
const app = new URL('../../', import.meta.url)
const cli = new URL('gt/avisos-cli.mjs', app)
const datos = new URL('.gt-local/p06e/' + demo + '/', app)
const puerto = process.argv[2] ?? '4341'
const evidencia = process.argv[3]
if (evidencia) await mkdir(evidencia, { recursive: true })
const recorrido = { demo }
const cliRun = (args, tty = false) => {
  const arranque = tty ? ['--import', 'data:text/javascript,process.stdin.isTTY=true;process.stdout.isTTY=true'] : []
  const r = spawnSync(process.execPath, [...arranque, fileURLToPath(cli), demo, ...args], {encoding:'utf8'})
  if (r.status) throw Error(r.stderr)
  return JSON.parse(r.stdout)
}
cliRun(['iniciar', puerto])
const config = JSON.parse(await readFile(new URL('config.json', datos), 'utf8'))
const site = config.origen
const perfil = new URL('perfil/', datos)
const profile = await mkdtemp(join(fileURLToPath(datos), 'edge-p06e-'))
const astro = spawn(process.execPath, ['node_modules/astro/bin/astro.mjs','dev','--ignore-lock'], {
  cwd: app, stdio: 'inherit', windowsHide: true,
  env: { ...Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(SystemRoot|windir|ComSpec|SystemDrive|PATH|TEMP|TMP|PATHEXT)$/i.test(k))),
    REGISTRO:'gt-prueba', GT_ESCENARIO:'varios', GT_ORIGEN_LOCAL:site, GT_AVISOS_DEMO:'1',
    GT_AVISOS_PUBLICA:JSON.stringify(config.publica), GT_AVISOS_OPERADOR:config.operador,
    ASTRO_TELEMETRY_DISABLED:'1', CLOUDFLARE_CF_FETCH_ENABLED:'false', WRANGLER_SEND_METRICS:'false',
    USERPROFILE:fileURLToPath(perfil), APPDATA:fileURLToPath(perfil), LOCALAPPDATA:fileURLToPath(perfil),
  },
})
const edge = spawn('C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', [
  '--headless', '--disable-gpu', '--no-first-run', '--disable-background-networking',
  '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
  '--remote-debugging-port=9431', '--user-data-dir=' + profile, 'about:blank'
], { windowsHide: true, stdio: ['ignore', 'ignore', 'inherit'] })
let ws
async function until(fn) {
  for (let i = 0; i < 120; i++) {
    try { const result = await fn(); if (result) return result } catch {}
    await wait(250)
  }
  throw new Error('Tiempo agotado: ' + fn)
}
try {
  const page = await until(async () => (await (await fetch('http://127.0.0.1:9431/json/list')).json()).find(p => p.type === 'page'))
  ws = new WebSocket(page.webSocketDebuggerUrl)
  await new Promise((resolve, reject) => {
    ws.addEventListener('open', resolve, { once: true })
    ws.addEventListener('error', reject, { once: true })
  })
  let id = 0
  const pending = new Map()
  ws.addEventListener('message', ({ data }) => {
    const response = JSON.parse(data)
    const complete = pending.get(response.id)
    if (complete) {
      pending.delete(response.id)
      complete(response)
    }
  })
  const call = (method, params = {}) => new Promise((resolve, reject) => {
    const solicitud = ++id
    const timeout = setTimeout(() => {
      pending.delete(solicitud)
      reject(new Error('Edge no respondió a ' + method))
    }, 10000)
    pending.set(solicitud, respuesta => {
      clearTimeout(timeout)
      resolve(respuesta)
    })
    ws.send(JSON.stringify({ id: solicitud, method, params }))
  })
  const evalInPage = async expression => {
    const {result, error} = await call('Runtime.evaluate', {expression, returnByValue: true, awaitPromise: true})
    if (error || result.exceptionDetails) throw new Error(JSON.stringify(error ?? result.exceptionDetails))
    return result.result.value
  }
  ws.addEventListener('message', ({ data }) => { const event = JSON.parse(data); if (event.method === 'Runtime.exceptionThrown') console.log(event.params.exceptionDetails.exception?.description); });
  const captura = async (nombre, destino) => {
    if (!evidencia) return
    if (destino) await evalInPage('document.querySelector(' + JSON.stringify(destino) + ").scrollIntoView({block:'center',behavior:'instant'})")
    const { result, error } = await call('Page.captureScreenshot', { format: 'png' })
    if (error) throw Error(error.message)
    await writeFile(join(evidencia, nombre + '.png'), Buffer.from(result.data, 'base64'))
  }
  if (evidencia) {
    await call('Emulation.setDeviceMetricsOverride', { width: 1360, height: 1000, deviceScaleFactor: 1, mobile: false })
  }
  await call('Page.enable')
  await call('Runtime.enable')
  await call('Network.enable')
  await call('Network.setBlockedURLs', {urls: [{urlPattern: {protocol: 'https'}, block: true}]})

  await until(async () => (await fetch(site + '/avisar/', { signal: AbortSignal.timeout(1000) })).ok)
  await call('Page.navigate', {url: site + '/avisar/'})
  await until(() => evalInPage("document.readyState === 'complete' && !!document.querySelector('#texto')"))
  await captura('01-formulario')
  const input = t => evalInPage(`(() => {
    const texto = document.querySelector('#texto')
    texto.value = ${JSON.stringify(t)}
    texto.dispatchEvent(new Event('input', { bubbles: true }))
    return document.querySelector('#coincidencias').textContent
  })()`)
  const corto = await input('No sé')
  assert.equal(corto, '')
  assert.equal(await evalInPage("document.querySelector('button[type=submit]').disabled"), true)
  const marzo = 'NDE notificó la exposición de facturas el 2026-03-12 en Guatemala.'
  const julio = 'Nube de Ensayo revisa un acceso a nóminas del 2026-07-08 en Guatemala.'
  const secreto = 'Archivo Reservado Ficticio, marcador ORIGINAL-FICTICIO-INVESTIGACION-PRIVADA'
  const items = [
    [marzo, /ya está publicado.*marzo/, 'diferente'],
    [julio, /seguimiento comunicado.*julio/, 'adicional'],
    [marzo, /marzo/], [marzo, /marzo/],
    ['NDE avisó sobre sus facturas en marzo, falta verificar la fecha.', /podría estar relacionado/],
    [secreto, /^$/],
    ['Oferta irrelevante de sillas y mesas ficticias para una feria local, ninguna exposición.', /^$/],
    ['Me dijeron que pasó algo, desconozco fecha, entidad o datos afectados.', /^$/],
    ['NDE informó un caso distinto el 2026-11-01 sobre sus facturas y nóminas.', /^$/],
    ...Array.from({length: 13}, (_, i) => [
      'Entidad Ficticia ' + i + ' publicó un aviso de acceso sin permiso en Guatemala.', /^$/,
    ]),
  ]
  assert.equal((await fetch(site + '/api/aviso')).status, 404)
  assert.equal(cliRun(['cantidad']).disponibles, 0)
  await evalInPage(`window.p06eEnvios = []; window.originalFetch = window.fetch;
    window.fetch = (url, opciones) => {
      if (url === '/api/aviso') window.p06eEnvios.push(opciones);
      return window.originalFetch(url, opciones)
    }`)
  await evalInPage(`window.fetch = () => Promise.resolve(new Response(null,{status:503}))`)
  await input('Un error simulado de almacenamiento conserva este mensaje ficticio.')
  await evalInPage(`document.querySelector('#aviso').requestSubmit()`)
  await until(() => evalInPage("document.querySelector('#estado').textContent.includes('No se pudo guardar')"))
  assert.equal(await evalInPage("document.querySelector('#recibo').hidden"), true)
  await captura('02-error-y-texto-conservado', '#estado')
  await evalInPage(`window.fetch = (url, opciones) => {
      if (url === '/api/aviso') window.p06eEnvios.push(opciones);
      return window.originalFetch(url, opciones)
    }`)
  for (const [texto, esperado, modo] of items) {
    const antes = await evalInPage('p06eEnvios.length')
    assert.match(await input(texto), esperado)
    assert.equal(await evalInPage('p06eEnvios.length'), antes)
    assert.ok(!((await evalInPage("document.querySelector('#coincidencias').textContent")).includes('ORIGINAL-FICTICIO')))
    if (texto === marzo) assert.doesNotMatch(await evalInPage("document.querySelector('#coincidencias').textContent"), /julio/)
    if (modo === 'diferente') await captura('03-coincidencia-publica', '#coincidencias')
    if (modo === 'adicional') await captura('05-seguimiento', '#coincidencias')
    if (modo) await evalInPage(modo === 'adicional'
      ? "document.querySelector('#coincidencias p button').click()"
      : "document.querySelector('#coincidencias > button').click()")
    await evalInPage("document.querySelector('#aviso').requestSubmit()")
    const final = await until(async () => {
      const estado = await evalInPage("({ok:!document.querySelector('#recibo').hidden, estado:document.querySelector('#estado').textContent})")
      return estado.ok || estado.estado ? estado : null
    })
    assert.equal(final.ok, true, final.estado)
    assert.equal(await evalInPage('p06eEnvios.length'), antes + 1)
    const recibo = await evalInPage("document.querySelector('#recibido').textContent")
    assert.equal(recibo, modo === 'adicional' ? 'Información adicional recibida' : 'Aviso nuevo recibido')
    if (modo === 'diferente') {
      recorrido.reciboNuevo = recibo
      await captura('04-recibo')
    }
    if (modo === 'adicional') {
      recorrido.reciboAdicional = recibo
      await captura('06-recibo-seguimiento')
    }
    await evalInPage("document.querySelector('#otro').click()")
  }
  assert.equal(await evalInPage("originalFetch('/api/aviso', {...p06eEnvios[0], headers:{'X-Turnstile':'invalido'}}).then(r=>r.status)"), 403)
  assert.equal(await evalInPage("originalFetch('/api/aviso', p06eEnvios[0]).then(r=>r.status)"), 409)
  assert.equal(await evalInPage(`Promise.all(p06eEnvios.map(x => x.body.text())).then(b => b.every(t => !t.includes('ORIGINAL-FICTICIO')))`), true)
  recorrido.kv = cliRun(['cantidad']).disponibles
  assert.equal(recorrido.kv, 22)
  recorrido.alerta = cliRun(['alertar'])
  assert.equal(recorrido.alerta.simulado, true)
  assert.equal(cliRun(['alertar']).simulado, false)
  assert.equal(cliRun(['notificar','2026-12-29T15:00Z']).simulado, false)
  recorrido.resumen = cliRun(['notificar','2026-12-28T15:00Z'])
  assert.equal(recorrido.resumen.simulado, true)
  assert.equal(cliRun(['notificar','2026-12-28T17:00Z']).simulado, false)
  recorrido.recuperados = cliRun(['recuperar']).recuperados
  recorrido.segundaRecuperacion = cliRun(['recuperar']).recuperados
  assert.equal(recorrido.recuperados, 22)
  assert.equal(recorrido.segundaRecuperacion, 0)
  assert.equal(cliRun(['recuperados'], true).recuperados.length, 22)
  const sinTerminal = spawnSync(process.execPath, [fileURLToPath(cli), demo, 'leer'], { encoding:'utf8' })
  assert.notEqual(sinTerminal.status,0)
  assert.match(sinTerminal.stderr,/terminal privada interactiva/)
  assert.equal(sinTerminal.stdout,'')
  // Terminal simulada exclusivamente para los 22 mensajes ficticios de esta prueba.
  const lector = spawnSync(process.execPath, [
    '--import', 'data:text/javascript,process.stdin.isTTY=true;process.stdout.isTTY=true',
    fileURLToPath(cli), demo, 'leer',
  ], { encoding:'utf8' })
  assert.equal(lector.status,0,lector.stderr)
  assert.match(lector.stdout,/22 avisos en el buzón · 0 por recuperar al inicio · 0 recuperados ahora · 20 grupos/)
  assert.match(lector.stdout,/repetido 3 veces · pendiente de revisión/)
  assert.ok(lector.stdout.includes('│ ' + marzo))
  assert.equal(cliRun(['recuperar']).recuperados,0)
  const pendiente = cliRun(['pendientes'])
  assert.equal(pendiente.grupos, 20)
  assert.ok(pendiente.pendientes.some(p => p.envios === 3))
  recorrido.grupos = pendiente.grupos
  recorrido.repeticiones = pendiente.pendientes.find(p => p.envios === 3).envios
  const seleccion = pendiente.pendientes.filter(p => p.coincidencias.length).slice(0, 3).map(p => String(p.numero))
  const { lote } = cliRun(['preparar-lote', ...seleccion], true)
  const editable = new URL(lote + '.editable.json', datos)
  const copias = JSON.parse(await readFile(editable, 'utf8'))
  copias[0].texto = 'Copia ficticia revisada. Hace falta verificar el comunicado público.'
  copias.at(-1).incluir = false
  await writeFile(editable, JSON.stringify(copias))
  const { huella } = cliRun(['huella-lote', lote], true)
  cliRun(['copiar-lote', lote, huella, 'Responsable ficticio'], true)
  const prompt = await readFile(new URL(lote + '.para-copiar.txt', datos), 'utf8')
  assert.ok(prompt.includes(copias[0].texto))
  assert.ok(!prompt.includes(secreto) && !prompt.includes('aviso-gt-') && !prompt.includes(copias.at(-1).texto))
  const resultados = copias.filter(c => c.incluir).map(({id}) => ({
    id, recomendacion:'Requiere investigación', justificacion:'Falta corroborar el contexto del aviso.',
    evidenciaPendiente:['Comunicado verificable'], relacionados:[], coincidencias:[],
  }))
  const respuesta = new URL('respuesta-ficticia.json', datos)
  const importar = async resultados => {
    await writeFile(respuesta, JSON.stringify({lote, version:1, resultados}))
    return cliRun(['importar-revision', lote, fileURLToPath(respuesta)])
  }
  recorrido.lote = { elegidos: copias.length, excluidos: copias.filter(c => !c.incluir).length, textoDepurado: copias[0].texto }
  const parcial = await importar(resultados.slice(0, 1))
  assert.equal(parcial.faltantes, 1)
  const completo = await importar(resultados)
  assert.equal(completo.faltantes, 0)
  recorrido.importacion = { parcial: parcial.cubiertos, completa: completo.cubiertos, faltantes: completo.faltantes }
  recorrido.recomendacion = {
    titulo: resultados[0].recomendacion, motivo: resultados[0].justificacion,
    evidenciaPendiente: resultados[0].evidenciaPendiente,
  }
  const editorial = fileURLToPath(new URL('gt/editorial-cli.mjs', app))
  const borrador = spawnSync(process.execPath, [editorial, demo, 'operar'], {
    encoding:'utf8',
    input: [
      'editar', 'prueba-caso-1', '', '',
      'El comunicado ficticio de referencia documenta exposición de datos en Guatemala.',
      '', '', '', '', '', '', '', '', '', 'n', '-', 'Contraste humano de recomendación del lote ' + lote,
      'guardar', 'DISTINTO', 'GUARDAR', '',
    ].join('\n'),
  })
  assert.equal(borrador.status, 0, borrador.stderr)
  assert.match(borrador.stdout, /Operación 1 guardada/)
  const revision = spawnSync(process.execPath, [editorial, demo, 'ver', 'prueba-caso-1', '2'], {encoding:'utf8'})
  assert.equal(revision.status, 0, revision.stderr)
  assert.match(revision.stdout, /borrador/)
  assert.ok(!revision.stdout.includes(secreto))
  cliRun(['resolver', lote, 'P06C: borrador prueba-caso-1@2 con evidencia pública simulada', resultados[0].id], true)
  cliRun(['cerrar-copia', lote], true)
  recorrido.borrador = revision.stdout
  recorrido.pendientesTrasResolver = cliRun(['pendientes']).pendientes.length
  assert.equal(recorrido.pendientesTrasResolver, 19)
  const correo = await readFile(new URL('correo-2026-12-28.json', datos), 'utf8')
  assert.match(correo, /Por recuperar: 22/)
  assert.doesNotMatch(correo, /ORIGINAL-FICTICIO|aviso-gt-/)
  for (const ruta of ['/avisar/', '/api/casos-aviso', '/datos/registro.json', '/avisar/ejemplos/']) {
    const publicado = await (await fetch(site + ruta)).text()
    assert.ok(!publicado.includes(secreto) && !publicado.includes('aviso-gt-'))
  }
  const publico = await (await fetch(site + '/datos/registro.json')).json()
  const casoVisible = publico.brecha.filter(caso => caso.id === 'prueba-caso-1')
  assert.deepEqual(casoVisible.map(caso => caso.revision), [1])
  assert.doesNotMatch(casoVisible[0].resumen, /El comunicado ficticio de referencia documenta/)
  recorrido.revisionPublica = casoVisible[0].revision
  if (evidencia) await writeFile(join(evidencia, 'recorrido.json'), JSON.stringify(recorrido, null, 2) + '\n')
  console.log('P06E: 22 avisos desde Edge, 20 grupos, 0 duplicados en segunda recuperación, correo simulado, lote parcial/completo y borrador P06C ficticio.')
} finally {
  ws?.close()
  edge.kill()
  astro.kill()
}
