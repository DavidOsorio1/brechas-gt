import { beforeAll, expect, spyOn, test } from 'bun:test'
import { $, abrir, escribir, hasta, delServidor } from './navegador'

beforeAll(() => abrir('/'))

test('el buscador abre el listado con los filtros en la URL canónica', () => {
  const ir = spyOn(location, 'assign').mockImplementation(() => {})
  const anio = $<HTMLSelectElement>('#year').options[1].value
  $<HTMLInputElement>('#buscar').value = '  institucion '
  $<HTMLSelectElement>('#year').value = anio
  $<HTMLSelectElement>('#risk').value = 'sin-evaluar'
  $<HTMLFormElement>('#buscador').requestSubmit()
  expect(ir).toHaveBeenCalledWith(`/brechas/${anio}/riesgo-sin-evaluar/?q=institucion`)
  ir.mockRestore()
})

const filas = () =>
  [...document.querySelectorAll('#resultados a.row')].map((a) => a.getAttribute('href'))

test('al escribir filtra la lista y cambia la URL; al borrar o volver repone la portada', async () => {
  const buscar = $<HTMLInputElement>('#buscar')
  const ultimas = filas()
  const vistas = $('#vistas').textContent
  const titulo = document.title
  const comoAlPrincipio = () => {
    expect(filas()).toEqual(ultimas)
    expect($('#vistas').textContent).toBe(vistas)
    expect(document.title).toBe(titulo)
    expect($('.todas').hidden).toBe(false)
  }
  buscar.value = ''
  $<HTMLSelectElement>('#year').value = ''
  $<HTMLSelectElement>('#risk').value = ''

  escribir(buscar, 'institucion')
  await hasta(() => location.pathname + location.search === '/brechas/?q=institucion')
  expect(filas().length).toBeGreaterThan(0)
  expect(filas().every((href) => href === '/brecha/prueba-caso-3/')).toBe(true)
  expect($('.todas').hidden).toBe(true)

  $('#borrar').click()
  await hasta(() => location.pathname + location.search === '/')
  comoAlPrincipio()

  escribir(buscar, 'institucion')
  await hasta(() => location.search === '?q=institucion')
  history.back()
  await hasta(() => location.pathname === '/' && !buscar.value)
  comoAlPrincipio()
})

test('las estadísticas usan el mismo lote que el registro local', async () => {
  const estadisticas = await delServidor('/estadisticas/')
  expect(estadisticas.querySelector('.barras li b')?.textContent).toBe('3')
  expect(estadisticas.querySelector('a[download]')?.getAttribute('href')).toBe('/datos/registro.json')
})
