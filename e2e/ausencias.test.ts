import { expect, test } from 'bun:test'
import { agruparPuntos, periodoTemporal } from '../src/data/eje-temporal'
import { fechasDocumentadas, fechaCiudadana } from '../src/data/ausencias'
import type { RegistroPublico } from '../gt/proyeccion'

test('conserva la precisión de fechas y agrupa puntos simultáneos', () => {
  expect(periodoTemporal()).toBeUndefined()
  expect(periodoTemporal('2026-07')!.fin.toISOString().slice(0,10)).toBe('2026-08-01')
  expect(periodoTemporal('2026')!.fin.toISOString().slice(0,10)).toBe('2027-01-01')
  expect(periodoTemporal('2026-07-16')!.inicio).toEqual(periodoTemporal('2026-07-16')!.fin)
  expect(fechaCiudadana('2026-07')).toBe('julio de 2026')
  expect(agruparPuntos([], Number, 23)).toEqual([])
  expect(agruparPuntos([5], Number, 23)).toEqual([[5]])
  expect(agruparPuntos([55,5,5,12], Number, 23)).toEqual([[5,5,12],[55]])
})

test('separa los trámites, la actividad parlamentaria y las publicaciones', () => {
  const hito: RegistroPublico['hito'][number] = { id:'a', titulo:'Hito', resumen:'', certeza:'alta', etapa:'remision', instrumentos:[], fuentes:[] }
  const fechas = fechasDocumentadas([
    {...hito, fecha:'2025-08-05'},
    {...hito, fecha:'2026-07-16', fechaPublicacion:'2026-07-16', etapa:'consulta', actividadParlamentaria:true},
    {...hito, fecha:'2026-12-16', etapa:'suspension'},
    {...hito, fecha:'2027-01-01'},
    {...hito, fecha:'2026-12-24', certeza:'sin-verificar'},
  ], '2026-12-24')
  expect(fechas).toEqual({formal:'2025-08-05', actividad:'2026-07-16', publicacion:'2026-07-16', diasFormal:506, diasActividad:161})
})
