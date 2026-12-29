import { origenProduccion } from '../src/data/territorio.ts'

export function publicacionCloudflare(env = process.env) {
  if (!env.GT_CLOUDFLARE) return undefined
  if (!['workers-dev', 'dominio'].includes(env.GT_CLOUDFLARE) || env.REGISTRO !== 'gt-publicable' ||
      !env.GT_LOTE || env.GT_AVISOS_DEMO || env.GT_VISTA_EDITORIAL || env.GT_ESCENARIO) {
    throw new Error('Cloudflare requiere un lote aprobado y un destino GT explícito.')
  }
  const { GT_CF_CUENTA: cuenta, GT_CF_D1: d1, GT_CF_KV: kv } = env
  if (!/^[a-f0-9]{32}$/i.test(cuenta ?? '') ||
      !/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(d1 ?? '') ||
      kv && !/^[a-f0-9]{32}$/i.test(kv)) {
    throw new Error('Indica la cuenta y la base D1 propias de Guatemala. El buzón KV es opcional.')
  }
  const workersDev = env.GT_CLOUDFLARE === 'workers-dev'
  const origen = new URL(workersDev ? env.GT_ORIGEN_WORKERS ?? '' : origenProduccion)
  if (workersDev && (origen.protocol !== 'https:' ||
      !/^brechas-gt\.[a-z0-9-]+\.workers\.dev$/.test(origen.hostname) ||
      origen.href !== origen.origin + '/')) {
    throw new Error('Indica la URL workers.dev asignada al Worker brechas-gt.')
  }
  return { cuenta: cuenta!, d1: d1!, kv, workersDev, origen }
}
