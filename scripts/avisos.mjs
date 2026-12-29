import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { agrupar, filtroAvisos, mostrarAvisos } from './leer-aviso.mjs'
import { createPublicKey } from 'node:crypto'
import { descifrarAviso } from './sobre-aviso.mjs'
import { existsSync, readFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { parseArgs } from 'node:util'

// La sesión de GT es la opción habitual. La configuración española solo se
// importa si se pide expresamente el lector original.
if (process.argv[2] !== '--espana') {
  const args = process.argv.slice(2)
  if (args.some(arg => arg !== '--sospechosos')) throw Error('Usa bun run avisos o bun run avisos --sospechosos.')
  const entrada = fileURLToPath(new URL('../gt/avisos-cli.mjs', import.meta.url))
  const hijo = spawnSync(process.execPath, [entrada, 'revision-integrada', 'leer', ...args], { stdio:'inherit' })
  if (hijo.error) throw hijo.error
  process.exit(hijo.status ?? 1)
}
const { cfAsincrono, lanzarCf } = await import('./cf.mjs')
const { config } = await import('./config.mjs')
const { default: publicKey } = await import('../src/clave.json', { with:{ type:'json' } })

const { values: opciones } = parseArgs({
  args: process.argv.slice(3),
  options: {
    desde: { type: 'string' },
    aviso: { type: 'string' },
    sospechosos: { type: 'boolean', default: false },
    texto: { type: 'boolean', default: false },
    json: { type: 'boolean', default: false },
  },
})
// Sin terminal, quien lee suele ser un programa o un agente: ha de pedir el texto a propósito.
if (!process.stdout.isTTY && !opciones.texto && !opciones.json)
  throw Error(
    'Los avisos son texto de desconocidos. Para mostrarlos fuera de un terminal, añade --texto',
  )
const desde = opciones.desde ? new Date(opciones.desde).getTime() : 0
if (Number.isNaN(desde)) throw Error('--desde necesita una fecha, como 2026-12-22T08:00Z')

const sospechas = await filtroAvisos()

const key = readFileSync(homedir() + '/.config/brechas.es/avisos.pem')
if (createPublicKey(key).export({ format: 'jwk' }).n !== publicKey.n)
  throw Error('La clave privada no corresponde al buzón')
const { namespace } = config
if (!namespace) throw Error('Configura el buzón en config.local.json')

const entries = []
let cursor
do {
  const args = ['kv', 'keys', 'list', '--prefix', 'aviso-', '--namespace-id', namespace]
  if (cursor) args.push('--cursor', cursor)
  const { stdout, stderr, status, error } = lanzarCf(args, { encoding: 'utf8' })
  if (error || status) throw error ?? Error(stderr)
  entries.push(...JSON.parse(stdout))
  cursor = JSON.parse(stderr.match(/^result_info: (.+)$/m)?.[1] ?? '{}').cursor
} while (cursor)

// Caducan a los 30 días: de ahí sale la hora de envío.
const cola = entries
  .map(({ name, expiration }) => ({ name, enviado: (expiration - 30 * 86400) * 1000 }))
  .filter(({ name, enviado }) => enviado >= desde && (!opciones.aviso || name === opciones.aviso))
const avisos = []
const errores = []
const pendientes = [...cola]
await Promise.all(
  Array.from({ length: 5 }, async () => {
    for (let aviso; (aviso = pendientes.shift());) {
      // Un fallo de red no es un aviso ilegible: detiene la lectura.
      const cifrado = await cfAsincrono([
        ...['kv', 'keys', 'get', aviso.name, '--text'],
        ...['--namespace-id', namespace],
      ])
      try {
        avisos.push({ ...aviso, texto: descifrarAviso(cifrado, key) })
      } catch {
        errores.push(aviso.name)
      }
    }
  }),
)
avisos.sort((a, b) => a.enviado - b.enviado)

const grupos = agrupar(avisos).map((aviso) => ({ ...aviso, motivos: sospechas(aviso.texto) }))
for (const name of errores) console.error(name + ': aviso ilegible')

if (opciones.json) process.stdout.write(JSON.stringify(grupos))
else {
  console.log(entries.length + ' avisos en el buzón, ' + avisos.length + ' leídos')
  mostrarAvisos(grupos, {
    sospechosos:opciones.sospechosos,
    comandoSospechosos:'bun run avisos --espana --sospechosos',
  })
}
