import { describe, it, expect } from 'vitest';
import type { CreditoCliente, CreditoTrabajador } from '@/types';
import { montoCobrable, pagoCliente, pagoTrabajador, ultimosPagosCliente, dividirPorPago, pagoVarios, saldoTrasEditar } from './cobro-consumo';

const ahora = new Date('2026-12-12T15:00:00Z');

const trab = (p: Partial<CreditoTrabajador> = {}): CreditoTrabajador => ({
  id: 't1', trabajadorId: 'w1', trabajadorNombre: 'Sorcela', monto: 50000, saldo: 50000,
  descripcion: 'Préstamo', fecha: '2026-12-01', estado: 'activo', items: [], pagos: [],
  descontarDeSalario: true, usuarioId: 'u', createdAt: '2026-12-01', ...p,
} as CreditoTrabajador);

const cli = (id: string, saldo: number, fecha: string, p: Partial<CreditoCliente> = {}): CreditoCliente => ({
  id, clienteId: 'jairo', clienteNombre: 'Jairo', monto: saldo, saldo, descripcion: 'Consumo',
  fecha, estado: 'activo', items: [], pagos: [], usuarioId: 'u', createdAt: fecha, ...p,
});

describe('montoCobrable', () => {
  it('no deja cobrar 0, negativo ni más de lo que debe', () => {
    expect(montoCobrable(0, 100)).toBeNull();
    expect(montoCobrable(-5, 100)).toBeNull();
    expect(montoCobrable(50, 0)).toBeNull();
    expect(montoCobrable(500, 100)).toBe(100);
  });
});

describe('pago de trabajadora (Sorcela)', () => {
  it('pagó todo: saldo 0, queda pagado, con pago y evento en el historial', () => {
    const r = pagoTrabajador(trab(), 50000, 'efectivo', ahora)!;
    expect(r.saldo).toBe(0);
    expect(r.estado).toBe('pagado');
    expect(r.pagos).toHaveLength(1);
    expect(r.pagos![0]).toMatchObject({ monto: 50000, metodoPago: 'efectivo', nota: 'Pagó todo $50.000 en efectivo' });
    expect(r.historial!.at(-1)).toMatchObject({ accion: 'cobrado' });
    expect(r.historial!.at(-1)!.detalle).toContain('queda debiendo $0');
  });
  it('abono: baja el saldo y sigue pendiente (Nómina cobra solo lo que falta)', () => {
    const r = pagoTrabajador(trab(), 20000, 'nequi', ahora)!;
    expect(r.saldo).toBe(30000);
    expect(r.estado).toBe('activo');
    expect(r.pagos![0].nota).toBe('Abono $20.000 en nequi');
  });
  it('conserva pagos e historial anteriores', () => {
    const antes = trab({ saldo: 30000, pagos: [{ id: 'x', creditoId: 't1', monto: 20000, fecha: '2026-12-05', metodoPago: 'efectivo' }],
      historial: [{ id: 'h1', fecha: '2026-12-01T10:00:00Z', accion: 'creado', usuario: 'Ana', aparato: 'PC', detalle: 'x' }] });
    const r = pagoTrabajador(antes, 30000, 'efectivo', ahora)!;
    expect(r.pagos).toHaveLength(2);
    expect(r.historial).toHaveLength(2);
    expect(r.estado).toBe('pagado');
  });
  it('si ya no debe nada no hace nada', () => {
    expect(pagoTrabajador(trab({ saldo: 0, estado: 'pagado' }), 1000, 'efectivo', ahora)).toBeNull();
  });
});

describe('pago de cliente de confianza (Jairo)', () => {
  const creditos = [cli('nuevo', 30000, '2026-12-10'), cli('viejo', 20000, '2026-12-01'), cli('otro', 99, '2026-12-01', { clienteId: 'otro' })];

  it('pagó todo: deja en cero todos sus créditos activos', () => {
    const r = pagoCliente(creditos, 'jairo', 50000, 'efectivo', ahora);
    expect(r.map(x => x.id)).toEqual(['viejo', 'nuevo']);
    expect(r.every(x => x.cambios.saldo === 0 && x.cambios.estado === 'pagado')).toBe(true);
    expect(r[0].cambios.pagos![0].nota).toContain('Pagó todo');
  });
  it('abono: se aplica primero a lo más viejo', () => {
    const r = pagoCliente(creditos, 'jairo', 25000, 'efectivo', ahora);
    expect(r).toHaveLength(2);
    expect(r[0]).toMatchObject({ id: 'viejo', cambios: { saldo: 0, estado: 'pagado' } });
    expect(r[1]).toMatchObject({ id: 'nuevo', cambios: { saldo: 25000, estado: 'activo' } });
    expect(r[1].cambios.pagos![0]).toMatchObject({ monto: 5000, nota: 'Abono $5.000 en efectivo' });
  });
  it('no toca créditos de otros clientes', () => {
    expect(pagoCliente(creditos, 'jairo', 999999, 'efectivo', ahora).some(x => x.id === 'otro')).toBe(false);
  });
  it('los pagos quedan para mostrarse, aunque el crédito ya esté pagado', () => {
    const pagado = cli('p', 0, '2026-12-01', { estado: 'pagado', pagos: [{ id: 'a', creditoId: 'p', monto: 20000, fecha: '2026-12-11T10:00:00Z', metodoPago: 'efectivo' }] });
    expect(ultimosPagosCliente([pagado], 'jairo')).toHaveLength(1);
  });
});

describe('pagado y sin pagar', () => {
  const c = (id: string, monto: number, saldo: number, fecha: string, estado = 'activo') =>
    ({ id, monto, saldo, fecha, estado, trabajadorId: 't', trabajadorNombre: 'Ana', descripcion: 'x' }) as never;

  it('divide y totaliza contando los abonos como pagado', () => {
    const d = dividirPorPago([c('a', 10000, 4000, '2026-12-01'), c('b', 5000, 0, '2026-12-02', 'pagado')]);
    expect([d.sinPagar.length, d.pagados.length, d.totalSinPagar, d.totalPagado, d.total]).toEqual([1, 1, 4000, 11000, 15000]);
  });

  it('pagar todo deja cada registro en cero; un abono va al más viejo', () => {
    const lista = [c('b', 5000, 5000, '2026-12-02'), c('a', 10000, 4000, '2026-12-01')];
    expect(pagoVarios(lista, 9000, 'efectivo').map(x => x.cambios.saldo)).toEqual([0, 0]);
    expect(pagoVarios(lista, 6000, 'nequi').map(x => x.cambios.saldo)).toEqual([0, 3000]);
  });
});

describe('editar un consumo con abonos', () => {
  const c = (monto: number, saldo: number, estado = 'activo') => ({ monto, saldo, estado }) as never;

  it('lo abonado sigue descontado', () => {
    expect(saldoTrasEditar(c(10000, 4000), 12000)).toEqual({ monto: 12000, saldo: 6000, estado: 'activo' });
    expect(saldoTrasEditar(c(10000, 4000), 10000).saldo).toBe(4000);
    expect(saldoTrasEditar(c(10000, 10000), 8000).saldo).toBe(8000);
  });

  it('si el valor nuevo ya estaba cubierto queda pagado, y lo pagado sigue pagado', () => {
    expect(saldoTrasEditar(c(10000, 4000), 5000)).toEqual({ monto: 5000, saldo: 0, estado: 'pagado' });
    expect(saldoTrasEditar(c(10000, 0, 'descontado'), 20000)).toEqual({ monto: 20000, saldo: 0, estado: 'descontado' });
  });
});
