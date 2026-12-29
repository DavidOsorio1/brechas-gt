import { createHash, createPublicKey, generateKeyPairSync, randomUUID, randomBytes } from 'node:crypto'
import { spawnSync } from 'node:child_process'
import { mkdirSync, readFileSync, writeFileSync, existsSync, readdirSync, renameSync, unlinkSync } from 'node:fs'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { agrupar, filtroAvisos, limpiar, mostrarAvisos } from '../scripts/leer-aviso.mjs'
import { descifrarAviso } from '../scripts/sobre-aviso.mjs'
import { coincidencias } from '../src/data/coincidencias-aviso.ts'
import { promptLote, validarResultados } from '../src/editorial/lote-avisos.ts'

const [demo, comando, ...args] = process.argv.slice(2)
if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(demo ?? '') || demo === 'privado') throw Error('Indica un nombre de ensayo.')
const raiz = fileURLToPath(new URL('../.gt-local/p06e/', import.meta.url))
const carpeta = join(raiz, demo)
const archivo = nombre => join(carpeta, nombre)
const leer = nombre => JSON.parse(readFileSync(archivo(nombre), 'utf8'))
const escribir = (nombre, datos, flags = 'wx') =>
  writeFileSync(archivo(nombre), JSON.stringify(datos, null, 2) + '\n', { flag: flags, mode: 0o600 })
const huella = datos => createHash('sha256').update(JSON.stringify(datos)).digest('hex')
const contar = datos => console.log(JSON.stringify(datos))

if (comando === 'iniciar') {
  const puerto = Number(args[0] ?? 4330)
  if (!Number.isInteger(puerto) || puerto < 1024 || puerto > 65535) throw Error('Puerto inválido.')
  mkdirSync(raiz, { recursive: true })
  mkdirSync(carpeta, { mode: 0o700 })
  const { publicKey, privateKey } = generateKeyPairSync('rsa', { modulusLength: 3072 })
  escribir('config.json', {
    origen: 'http://127.0.0.1:' + puerto,
    publica: publicKey.export({ format: 'jwk' }),
    operador: randomBytes(32).toString('hex'),
  })
  writeFileSync(archivo('prueba.pem'), privateKey.export({ format: 'pem', type: 'pkcs8' }), { flag: 'wx', mode: 0o600 })
  escribir('correo.json', { destinatario: 'editorial@brechas-gt.invalid', dias: ['Mon', 'Thu'], zona: 'America/Guatemala' })
  contar({ sesion: demo, puerto })
} else if (comando === 'servidor' || comando === 'servidor-integrado') {
  const integrada = comando === 'servidor-integrado'
  const { origen, publica, operador } = leer('config.json')
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origen)) throw Error('Se requiere un origen local.')
  const entorno = Object.fromEntries(Object.entries(process.env).filter(([k]) =>
    /^(SystemRoot|windir|ComSpec|SystemDrive|PATH|PATHEXT|TEMP|TMP|NUMBER_OF_PROCESSORS|PROCESSOR_ARCHITECTURE|OS)$/i.test(k)))
  const perfil = archivo('perfil')
  mkdirSync(perfil, { recursive: true })
  const app = fileURLToPath(new URL('../', import.meta.url))
  const proceso = spawnSync(process.execPath, ['node_modules/astro/bin/astro.mjs', 'dev', '--ignore-lock', '--host', '127.0.0.1'], {
    cwd: app, stdio: 'inherit', env: { ...entorno, USERPROFILE: perfil, APPDATA: perfil, LOCALAPPDATA: perfil,
      ...(integrada
        ? { REGISTRO:'gt-revision', GT_API_LOCAL:'1', GT_MCP_LOCAL:'1' }
        : { REGISTRO:'gt-prueba', GT_ESCENARIO:'varios' }),
      GT_ORIGEN_LOCAL: origen,
      GT_AVISOS_DEMO: '1', GT_AVISOS_PUBLICA: JSON.stringify(publica), GT_AVISOS_OPERADOR: operador,
      ASTRO_TELEMETRY_DISABLED: '1', CLOUDFLARE_CF_FETCH_ENABLED: 'false', WRANGLER_SEND_METRICS: 'false',
    },
  })
  if (proceso.error) throw proceso.error
  process.exitCode = proceso.status ?? 1
} else {
  const pedirTerminal = () => {
    if (!process.stdin.isTTY || !process.stdout.isTTY) throw Error('Usa una terminal privada interactiva.')
  }
  if (comando === 'leer') pedirTerminal()
  const { origen, operador, publica } = leer('config.json')
  if (!/^http:\/\/127\.0\.0\.1:\d+$/.test(origen)) throw Error('Se requiere un origen local.')
  async function api(parametros = {}) {
    const url = new URL('/api/aviso', origen)
    url.search = new URLSearchParams(parametros).toString()
    const res = await fetch(url, { headers: { authorization: 'Bearer ' + operador }, redirect: 'error' })
    if (!res.ok) throw Error('Buzón local no disponible: HTTP ' + res.status)
    return res.json()
  }
  async function remotos() {
    const claves = []
    let cursor
    do {
      const pagina = await api(cursor ? { cursor } : {})
      claves.push(...pagina.keys)
      cursor = pagina.list_complete ? undefined : pagina.cursor
      if (!pagina.list_complete && !cursor) throw Error('La lista del buzón quedó incompleta.')
    } while (cursor)
    return claves
  }
  const ids = existsSync(archivo('recuperados')) ? readdirSync(archivo('recuperados')) : []
  const guardados = new Set(ids)
  const originales = (nombres = ids, avisarError) => {
    const key = readFileSync(archivo('prueba.pem'))
    const comprobada = createPublicKey(key).export({ format:'jwk' })
    if (comprobada.n !== publica.n || comprobada.e !== publica.e) throw Error('La clave privada no corresponde al buzón')
    return nombres.flatMap(name => {
      try {
        const { cifrado } = leer('recuperados/' + name)
        const aviso = JSON.parse(descifrarAviso(cifrado, key))
        if (typeof aviso.texto !== 'string') throw Error()
        return [{ name, texto:limpiar(aviso.texto), tipo:aviso.tipo, caso:aviso.caso }]
      } catch {
        if (!avisarError) throw Error('Hay un sobre ilegible en la copia local.')
        avisarError(name)
        return []
      }
    })
  }
  async function casosPublicos() {
    const respuesta = await fetch(origen + '/api/casos-aviso', { redirect: 'error' })
    if (!respuesta.ok) throw Error('Catálogo público del ensayo no disponible.')
    return respuesta.json()
  }
  function loteId(id) {
    if (!/^lote-[a-f0-9-]{36}$/.test(id ?? '')) throw Error('Identificador de lote inválido.')
    return id
  }
  async function recuperar(nuevos) {
    if (nuevos.length) mkdirSync(archivo('recuperados'), { recursive:true })
    let copias = 0
    for (const id of nuevos) {
      if (!/^aviso-gt-[A-Za-z0-9_-]{32}-[a-f0-9]{64}$/.test(id)) throw Error('Identificador del buzón inválido.')
      const sobre = await api({ id })
      const temporal = 'recuperados.tmp-' + randomUUID()
      escribir(temporal, sobre)
      try {
        const destino = archivo('recuperados/' + id)
        if (!existsSync(destino)) {
          renameSync(archivo(temporal), destino)
          copias++
        }
      } finally { if (existsSync(archivo(temporal))) unlinkSync(archivo(temporal)) }
    }
    return copias
  }
  const gruposRevisados = () => new Set(existsSync(archivo('revisados.json')) ? leer('revisados.json') : [])

  if (comando === 'recuperados') {
    pedirTerminal()
    contar({ recuperados: ids })
  } else if (['cantidad','recuperar','leer'].includes(comando)) {
    const entradas = await remotos()
    const nuevos = entradas.map(({ name }) => name).filter(id => !guardados.has(id))
    const recuperados = comando === 'cantidad' ? 0 : await recuperar(nuevos)
    const resumen = { disponibles:entradas.length, previamenteRecuperados:entradas.length - nuevos.length,
      nuevos:nuevos.length, recuperados }
    if (comando !== 'leer') contar(resumen)
    else {
      const caducidades = new Map(entradas.map(({ name, expiration }) => [name, expiration]))
      const avisos = originales([...ids, ...nuevos], name => console.error(name + ': aviso ilegible')).map(aviso => ({
        ...aviso, enviado:(caducidades.get(aviso.name) - 30 * 86400) * 1000,
      })).sort((a,b) => (a.enviado || 0) - (b.enviado || 0))
      const revisados = gruposRevisados()
      const sospechas = await filtroAvisos()
      const grupos = agrupar(avisos).map(aviso => ({
        ...aviso, motivos:sospechas(aviso.texto), revisado:revisados.has(huella(aviso.texto.trim())),
      }))
      console.log(resumen.disponibles + ' avisos en el buzón · ' + resumen.nuevos + ' por recuperar al inicio · ' +
        recuperados + ' recuperados ahora · ' + grupos.filter(g => !g.revisado).length + ' grupos pendientes de revisión')
      mostrarAvisos(grupos, {
        sospechosos:args.includes('--sospechosos'),
        comandoSospechosos:'bun run avisos --sospechosos',
      })
    }
  } else if (comando === 'pendientes' || comando === 'preparar-lote') {
    const casos = await casosPublicos()
    const grupos = agrupar(originales())
    const revisados = gruposRevisados()
    const pendientes = grupos.filter(grupo => !revisados.has(huella(grupo.texto.trim())))
    const filas = pendientes.map((grupo, i) => ({
      numero: i + 1, envios: grupo.repetidos.length + 1,
      coincidencias: coincidencias(grupo.texto, casos).map(({ caso }) => caso.id),
    }))
    if (comando === 'pendientes') contar({ avisos: ids.length, grupos: grupos.length, pendientes: filas })
    else {
      pedirTerminal()
      const elegidos = args.map(Number)
      if (!elegidos.length || elegidos.length > 20 || new Set(elegidos).size !== elegidos.length ||
          elegidos.some(i => !Number.isInteger(i) || !pendientes[i - 1])) throw Error('Selecciona entre 1 y 20 números de pendientes.')
      const id = 'lote-' + randomUUID()
      escribir(id + '.editable.json', elegidos.map(i => ({ id: randomUUID(), incluir: true, texto: pendientes[i - 1].texto })))
      const copias = leer(id + '.editable.json')
      escribir(id + '.privado.json', Object.fromEntries(copias.map(({ id }, i) => [id, huella(pendientes[elegidos[i] - 1].texto.trim())])))
      contar({ lote: id, editable: archivo(id + '.editable.json'), seleccionados: elegidos.length })
    }
  } else if (comando === 'huella-lote' || comando === 'copiar-lote') {
    pedirTerminal()
    const id = loteId(args[0])
    const casos = await casosPublicos()
    const mapa = leer(id + '.privado.json')
    const copia = leer(id + '.editable.json')
    if (!Array.isArray(copia) || new Set(copia.map(c => c.id)).size !== copia.length ||
      copia.some(c => !Object.hasOwn(mapa, c.id) || typeof c.incluir !== 'boolean' || typeof c.texto !== 'string'))
      throw Error('La copia editable tiene filas inválidas.')
    const copias = copia.filter(c => c.incluir).map(({ id, texto }) => ({ id, texto: limpiar(texto).trim() }))
    if (!copias.length || copias.some(c => !c.texto || c.texto.length > 3000)) throw Error('Revisa los textos seleccionados.')
    const lote = { id, version: 1, copias, casos: casos.map(c => ({ id: c.id, titulo: c.titulo, entidad: c.entidad, fecha: c.fecha })) }
    const resumen = huella(lote)
    if (comando === 'huella-lote') contar({ lote: id, incluidos: copias.length, huella: resumen })
    else {
      const responsable = args[2]?.trim()
      if (args[1] !== resumen || !responsable || responsable.length > 100) throw Error('Indica la huella revisada y el responsable.')
      escribir(id + '.sellado.json', { lote, huella: resumen, fecha: new Date().toISOString(), responsable })
      writeFileSync(archivo(id + '.para-copiar.txt'), promptLote(lote), { flag: 'wx', mode: 0o600 })
      contar({ promptYLote: archivo(id + '.para-copiar.txt') })
    }
  } else if (comando === 'cerrar-copia') {
    pedirTerminal()
    const id = loteId(args[0])
    const temporal = archivo(id + '.editable.json')
    if (existsSync(temporal)) unlinkSync(temporal)
    contar({ lote: id, copiaTemporalEliminada: true })
  } else if (comando === 'importar-revision' || comando === 'resolver') {
    const id = loteId(args[0])
    const { lote, huella: aprobada } = leer(id + '.sellado.json')
    if (huella(lote) !== aprobada) throw Error('La huella del lote cambió.')
    if (comando === 'importar-revision') {
      const resultados = validarResultados(readFileSync(args[1], 'utf8').replace(/^\uFEFF/, ''), lote)
      const previo = existsSync(archivo(id + '.revision.json')) ? leer(id + '.revision.json') : []
      const acumulados = new Map([...previo, ...resultados].map(r => [r.id, r]))
      escribir(id + '.revision.json', [...acumulados.values()], 'w')
      contar({ importados: resultados.length, cubiertos: acumulados.size, faltantes: lote.copias.length - acumulados.size,
        revision: archivo(id + '.revision.json') })
    } else {
      pedirTerminal()
      const [razon, ...seleccion] = args.slice(1)
      const mapa = leer(id + '.privado.json')
      if (!razon?.trim() || !seleccion.length || seleccion.some(s => !lote.copias.some(c => c.id === s)))
        throw Error('Indica la decisión humana y los IDs efímeros revisados.')
      escribir(id + '.acta-' + randomUUID() + '.json', { huella: aprobada, fecha: new Date().toISOString(), razon, seleccion })
      const previos = existsSync(archivo('revisados.json')) ? leer('revisados.json') : []
      escribir('revisados.json', [...new Set([...previos, ...seleccion.map(s => mapa[s])])], 'w')
      contar({ revisados: seleccion.length })
    }
  } else if (comando === 'notificar' || comando === 'alertar') {
    const correo = leer('correo.json')
    if (!/^[a-z0-9._+-]+@[a-z0-9.-]+\.invalid$/i.test(correo.destinatario)) throw Error('Usa un destinatario ficticio .invalid.')
    if (!Array.isArray(correo.dias) || !correo.dias.every(d => ['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].includes(d)))
      throw Error('Calendario de correo inválido.')
    const ahora = new Date(args[0] ?? Date.now())
    const dia = new Intl.DateTimeFormat('sv-SE', { dateStyle: 'short', timeZone: correo.zona }).format(ahora)
    const semana = new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: correo.zona }).format(ahora)
    const porRecuperar = (await remotos()).map(({ name }) => name).filter(id => !guardados.has(id))
    const nuevos = porRecuperar.length
    const revisados = gruposRevisados()
    const pendientes = agrupar(originales()).filter(grupo => !revisados.has(huella(grupo.texto.trim()))).length
    const alerta = comando === 'alertar'
    const marcador = 'correo-alertas-acta.json'
    const avisados = new Set(existsSync(archivo(marcador)) ? leer(marcador) : [])
    const sinAlerta = porRecuperar.filter(id => !avisados.has(id))
    const salida = alerta ? 'correo-alerta-' + huella([...sinAlerta].sort()) + '.json' : 'correo-' + dia + '.json'
    const corresponde = alerta ? sinAlerta.length > 0 : correo.dias.includes(semana) && nuevos + pendientes > 0
    const simulado = corresponde && !existsSync(archivo(salida))
    if (simulado) escribir(salida, {
      para: correo.destinatario,
      asunto: alerta ? 'Brechas Guatemala · Nuevos avisos pendientes' : 'Brechas Guatemala · Resumen editorial',
      cuerpo: 'Por recuperar: ' + nuevos + '. Grupos por revisar: ' + pendientes + '.',
    })
    if (alerta && corresponde) escribir(marcador, [...new Set([...avisados, ...sinAlerta])], 'w')
    contar({ simulado, nuevos, pendientes })
  } else throw Error('Comando de avisos desconocido.')
}
