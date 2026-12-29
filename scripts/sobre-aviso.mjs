import { createDecipheriv, privateDecrypt } from 'node:crypto'

/** Lee el sobre de 3072 bits compatible con el buzón original. */
export function descifrarAviso(base64, key) {
  const payload = Buffer.from(base64, 'base64')
  const aes = privateDecrypt({ key, oaepHash: 'sha256' }, payload.subarray(0, 384))
  const decipher = createDecipheriv('aes-256-gcm', aes, payload.subarray(384, 396))
  decipher.setAuthTag(payload.subarray(-16))
  return Buffer.concat([decipher.update(payload.subarray(396, -16)), decipher.final()]).toString('utf8')
}
