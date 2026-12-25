import { beforeAll, expect, test } from 'bun:test'
import { $, abrir, delServidor, escribir, hasta } from './navegador'

const filas = (raiz: ParentNode = document) =>
  [...raiz.querySelectorAll('#resultados a.row')].map((a) => a.getAttribute('href'))
const pestania = (vista: string) => $<HTMLAnchorElement>(`#vistas a[href^="/${vista}/"]`)

beforeAll(() => abrir('/empresas/'))

test('las empresas y las instituciones salen en listas distintas', async () => {
  const empresas = filas()
  const instituciones = filas(await delServidor('/instituciones/'))
  expect(empresas).toContain('/empresa/prueba-empresa/')
  expect(instituciones).toContain('/empresa/prueba-institucion/')
  expect(empresas.filter((href) => instituciones.includes(href))).toEqual([])
  expect($('span', pestania('empresas')).textContent).toBe(String(empresas.length))
  expect($('span', pestania('instituciones')).textContent).toBe(String(instituciones.length))
})

test('una institución buscada entre las empresas enlaza a su lista', async () => {
  escribir($<HTMLInputElement>('#buscar'), 'institucion')
  const enlace = await hasta(() => document.querySelector('#empty .sugerencia a'))
  expect(enlace.getAttribute('href')).toBe('/instituciones/?q=institucion')
  const servidor = await delServidor('/empresas/?q=institucion')
  expect($('#empty').textContent).toBe($('#empty', servidor).textContent)

  pestania('instituciones').click()
  await hasta(() => location.pathname === '/instituciones/')
  expect(filas()).toEqual(['/empresa/prueba-institucion/'])
  expect(pestania('instituciones').getAttribute('aria-current')).toBe('true')
})
