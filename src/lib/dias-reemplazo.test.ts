import { describe, it, expect } from 'vitest';
import { reemplazosDeQuincena, diferenciaReemplazo, totalReemplazos, esReemplazoValido, type DiaReemplazo } from './dias-reemplazo';

const r = (fecha: string, valorDia: number, creado = '2026-11-01T10:00', trabajadorId = 'ayudante'): DiaReemplazo =>
  ({ id: fecha + valorDia, trabajadorId, fecha, valorDia, motivo: 'hizo de panadero', creado });

describe('día como panadero (2026-12-01)', () => {
  it('el valor del día de panadero REEMPLAZA el día normal: solo se suma la diferencia', () => {
    expect(diferenciaReemplazo(35000, 20000)).toBe(15000);
  });
  it('si el valor es menor o igual al normal no resta nada', () => {
    expect(diferenciaReemplazo(18000, 20000)).toBe(0);
  });
  it('solo cuentan los días de esa quincena y de esa persona', () => {
    const lista = [r('2026-11-10', 35000), r('2026-11-20', 35000), r('2026-11-12', 35000, undefined, 'otro')];
    expect(reemplazosDeQuincena(lista, 'ayudante', '2026-11-01', '2026-11-15').map(x => x.fecha)).toEqual(['2026-11-10']);
  });
  it('si el mismo día se anotó dos veces, manda el último (no se paga doble)', () => {
    const lista = [r('2026-11-10', 30000, '2026-11-10T08:00'), r('2026-11-10', 35000, '2026-11-10T18:00')];
    const q = reemplazosDeQuincena(lista, 'ayudante', '2026-11-01', '2026-11-15');
    expect(q).toHaveLength(1);
    expect(totalReemplazos(q, 20000)).toBe(15000);
  });
  it('dos días de panadero en la quincena suman sus dos diferencias', () => {
    const q = reemplazosDeQuincena([r('2026-11-03', 35000), r('2026-11-09', 35000)], 'ayudante', '2026-11-01', '2026-11-15');
    expect(totalReemplazos(q, 20000)).toBe(30000);
  });
  it('descarta registros dañados', () => {
    expect(esReemplazoValido({ id: 'x', trabajadorId: 'a', fecha: 'mañana', valorDia: 35000 })).toBe(false);
    expect(esReemplazoValido(r('2026-11-10', 35000))).toBe(true);
  });
});
