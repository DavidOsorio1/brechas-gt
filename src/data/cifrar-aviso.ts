// Sobre de Brechas.es: clave envuelta, vector de inicialización y mensaje autenticado.
export async function cifrarAviso(mensaje: string, publica: Promise<CryptoKey> | CryptoKey) {
  const [pub, key] = await Promise.all([
    publica,
    crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, ['encrypt']),
  ])
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const [wrapped, data] = await Promise.all([
    crypto.subtle.wrapKey('raw', key, pub, 'RSA-OAEP'),
    crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(mensaje)),
  ])
  return new Blob([wrapped, iv, data], { type: 'application/octet-stream' })
}
