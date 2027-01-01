import { describe, it, expect } from 'vitest';
import { repartirSueldo, notaFaltante, faltanteAnterior } from './nomina-sobregiro';

describe('sobregiro de nómina', () => {
  it('cobra hasta el sueldo y deja el resto pendiente, sin perder nada', () => {
    const r = repartirSueldo(303333, [
      { creditoId: 'a', monto: 200000 }, { creditoId: 'b', monto: 80000 },
      { creditoId: 'c', monto: 100000 }, { creditoId: 'd', monto: 15000 },
    ]);
    expect(r.map(x => x.monto)).toEqual([200000, 80000, 23333, 0]);
    expect(r.map(x => x.faltante)).toEqual([0, 0, 76667, 15000]);
  });

  it('si alcanza, no cambia nada', () => {
    expect(repartirSueldo(500000, [{ creditoId: 'a', monto: 200000 }])[0]).toMatchObject({ monto: 200000, faltante: 0 });
  });

  it('el cobro adicional se descuenta primero', () => {
    const r = repartirSueldo(100, [{ creditoId: 'a', monto: 80 }, { monto: 50 }]);
    expect(r.map(x => x.monto)).toEqual([50, 50]);
  });

  it('recuerda de qué quincena viene, hasta que se cobre', () => {
    const corto = { monto: 20, nota: notaFaltante(80, '1ra quincena Enero 2027') };
    expect(faltanteAnterior([corto, { monto: 0, nota: 'cuota:50' }])).toEqual({ monto: 80, quincena: '1ra quincena Enero 2027' });
    expect(faltanteAnterior([corto, { monto: 80, nota: 'Cuota cobrada' }]).monto).toBe(0);
  });
});
