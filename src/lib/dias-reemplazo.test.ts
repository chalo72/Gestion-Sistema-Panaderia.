import { describe, it, expect } from 'vitest';
import { reemplazosDeQuincena, montoQueSeSuma, totalReemplazos, esReemplazoValido, type DiaReemplazo } from './dias-reemplazo';

const r = (fecha: string, valorDia: number, creado = '2026-11-01T10:00', trabajadorId = 'ayudante'): DiaReemplazo =>
  ({ id: fecha + valorDia, trabajadorId, fecha, valorDia, motivo: 'hizo de panadero', creado });

describe('día con otro cargo (2026-12-01)', () => {
  it('el monto anotado se suma COMPLETO, aparte de su día normal', () => {
    expect(montoQueSeSuma(35000)).toBe(35000);
    expect(totalReemplazos([r('2026-11-10', 35000)])).toBe(35000);
  });
  it('un monto vacío o negativo no suma ni resta', () => {
    expect(montoQueSeSuma(0)).toBe(0);
    expect(montoQueSeSuma(-5000)).toBe(0);
  });
  it('solo cuentan los días de esa quincena y de esa persona', () => {
    const lista = [r('2026-11-10', 35000), r('2026-11-20', 35000), r('2026-11-12', 35000, undefined, 'otro')];
    expect(reemplazosDeQuincena(lista, 'ayudante', '2026-11-01', '2026-11-15').map(x => x.fecha)).toEqual(['2026-11-10']);
  });
  it('si el mismo día se anotó dos veces, manda el último (no se paga doble)', () => {
    const lista = [r('2026-11-10', 30000, '2026-11-10T08:00'), r('2026-11-10', 35000, '2026-11-10T18:00')];
    const q = reemplazosDeQuincena(lista, 'ayudante', '2026-11-01', '2026-11-15');
    expect(q).toHaveLength(1);
    expect(totalReemplazos(q)).toBe(35000);
  });
  it('dos días de panadero en la quincena suman los dos montos', () => {
    const q = reemplazosDeQuincena([r('2026-11-03', 35000), r('2026-11-09', 35000)], 'ayudante', '2026-11-01', '2026-11-15');
    expect(totalReemplazos(q)).toBe(70000);
  });
  it('descarta registros dañados', () => {
    expect(esReemplazoValido({ id: 'x', trabajadorId: 'a', fecha: 'mañana', valorDia: 35000 })).toBe(false);
    expect(esReemplazoValido(r('2026-11-10', 35000))).toBe(true);
  });
});
