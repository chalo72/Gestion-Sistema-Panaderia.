import { describe, it, expect } from 'vitest';
import { rangoPeriodo, pagoVendedor, type Despacho } from './rutas-reparto';

// Cada ruta: 10 panes dejados a $1.000 → venta $10.000 → vendedor 20% = $2.000
const ruta = (id: string, fecha: string, extra: Partial<Despacho> = {}): Despacho => ({
  id, fecha, vendedor: 'Ana', rutaNombre: 'Limón', estado: 'liquidado',
  carga: [{ productoId: 'p', nombre: 'Pan', cantidad: 10, precioUnit: 1000, costoUnit: 500 }],
  paradas: [{ clienteId: 't', clienteNombre: 'T', visitada: true, cobrado: 10000, metodoCobro: 'efectivo',
    lineas: [{ productoId: 'p', nombre: 'Pan', dejado: 10, recogido: 0, motivo: 'sobrante', precioUnit: 1000, costoUnit: 500 }] }],
  regreso: [], actualizadoEn: 1, ...extra,
});

describe('períodos de pago (2026-12-12)', () => {
  it('semana de lunes a domingo', () => {
    expect(rangoPeriodo('semana', '2026-12-12')).toEqual({ desde: '2026-12-07', hasta: '2026-12-13' }); // sábado 12
  });
  it('quincena 1–15 y 16–fin de mes', () => {
    expect(rangoPeriodo('quincena', '2026-12-12')).toEqual({ desde: '2026-12-01', hasta: '2026-12-15' });
    expect(rangoPeriodo('quincena', '2026-02-20')).toEqual({ desde: '2026-02-16', hasta: '2026-02-28' });
  });
});

describe('pago del vendedor (2026-12-12)', () => {
  const despachos = [
    ruta('a', '2026-12-08'),
    ruta('b', '2026-12-12'),
    ruta('c', '2026-11-28'),
    ruta('d', '2026-12-10', { estado: 'en_ruta' }), // no liquidada: no se paga todavía
    ruta('e', '2026-12-09', { vendedor: 'Luis' }),
  ];
  it('suma el 20% de cada ruta liquidada de la semana', () => {
    const p = pagoVendedor(despachos, 'Ana', 'semana', '2026-12-12');
    expect(p.rutas.map(r => r.id)).toEqual(['a', 'b']);
    expect(p.porPagar).toBe(4000);
  });
  it('lo ya pagado no se vuelve a cobrar', () => {
    const conPago = despachos.map(d => d.id === 'a' ? { ...d, comisionPagadaEn: '2026-12-09', comisionPagadaMonto: 2000 } : d);
    const p = pagoVendedor(conPago, 'Ana', 'semana', '2026-12-12');
    expect(p.porPagar).toBe(2000);
    expect(p.yaPagado).toBe(2000);
    expect(p.idsPorPagar).toEqual(['b']);
  });
  it('«todo lo pendiente» trae lo no pagado de cualquier fecha', () => {
    expect(pagoVendedor(despachos, 'Ana', 'pendiente', '2026-12-12').idsPorPagar).toEqual(['c', 'a', 'b']);
  });
  it('respeta el % propio de una ruta', () => {
    const p = pagoVendedor([ruta('x', '2026-12-12', { comisionVendedorPct: 10 })], 'Ana', 'dia', '2026-12-12');
    expect(p.porPagar).toBe(1000);
  });
});

describe('comisión dentro de la quincena de Nómina (2026-12-12)', () => {
  it('suma lo ganado, descuenta los anticipos y deja cerrar lo no pagado', async () => {
    const { comisionEnRango } = await import('./rutas-reparto');
    const lista = [
      ruta('a', '2026-12-03', { comisionPagadaEn: '2026-12-04', comisionPagadaMonto: 2000 }),
      ruta('b', '2026-12-10'),
      ruta('c', '2026-12-20'), // otra quincena
      ruta('d', '2026-12-11', { estado: 'en_ruta' }),
    ];
    const c = comisionEnRango(lista, 'Ana', '2026-12-01', '2026-12-15');
    expect(c).toEqual({ rutas: 2, ganado: 4000, anticipos: 2000, porPagar: 2000, idsPorCerrar: ['b'] });
  });
});
