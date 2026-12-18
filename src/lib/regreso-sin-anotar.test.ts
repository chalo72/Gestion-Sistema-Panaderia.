import { describe, it, expect } from 'vitest';
import { resumenDespacho, utilidadRuta, type Despacho } from './rutas-reparto';

// Escenario de Gonzalo (2026-12-18): 5 panes de cada uno, vendió 3 de cada uno, regresan 2 buenos de cada uno.
const carga = ['Pan A', 'Pan B', 'Pan C'].map((nombre, i) => ({ productoId: 'p' + i, nombre, cantidad: 5, precioUnit: 1000, costoUnit: 600, precioPublico: 1250 }));
const base = (extra: Partial<Despacho> = {}): Despacho => ({
  id: 'd', fecha: '2026-12-18', vendedor: 'Leyder', rutaNombre: 'Limón', estado: 'en_ruta', carga,
  paradas: [{ clienteId: 't', clienteNombre: 'Tienda', visitada: false, cobrado: 0, metodoCobro: 'efectivo', lineas: [] }],
  ventasCasa: [], regreso: carga.map((_, i) => ({ productoId: 'p' + i, buenos: 2, danados: 0 })), actualizadoEn: 1, ...extra,
});
const conVentas = () => base({
  paradas: [{ clienteId: 't', clienteNombre: 'Tienda', visitada: true, cobrado: 6000, metodoCobro: 'efectivo',
    lineas: carga.map((c, i) => ({ productoId: 'p' + i, nombre: c.nombre, dejado: 2, recogido: 0, motivo: 'sobrante' as const, precioUnit: 1000, costoUnit: 600 })) }],
  ventasCasa: carga.map((c, i) => ({ id: 'v' + i, hora: '10:00', productoId: 'p' + i, nombre: c.nombre, cantidad: 1, precioUnit: 1250, costoUnit: 600, metodo: 'efectivo' as const })),
});

describe('pan que no volvió y no se anotó (2026-12-18)', () => {
  it('sin nada anotado, lo que no volvió es «sin anotar», NO faltante', () => {
    const r = resumenDespacho(base());
    expect(r.faltanteUnidades).toBe(0);
    expect(r.sinAnotarUnidades).toBe(9);
    expect(r.sinAnotarValor).toBe(9000);
  });
  it('con ventas anotadas (2 en tienda + 1 casa por pan) todo cuadra y se calcula la utilidad', () => {
    const r = resumenDespacho(conVentas());
    expect(r.faltanteUnidades).toBe(0);
    expect(r.sinAnotarUnidades).toBe(0);
    const u = utilidadRuta(r);
    expect(u.venta).toBe(9750);          // 6.000 tiendas + 3.750 casa
    expect(u.costoPan).toBe(5400);       // 9 panes × 600
    expect(u.comisionVendedor).toBe(1950);
    expect(u.utilidad).toBe(2400);
  });
  it('si hay algo anotado y aun así falta pan, sí es faltante', () => {
    const d = conVentas();
    d.regreso = d.regreso.map(x => ({ ...x, buenos: 1 })); // volvió 1 en vez de 2 por pan
    const r = resumenDespacho(d);
    expect(r.faltanteUnidades).toBe(3);
    expect(r.sinAnotarUnidades).toBe(0);
  });
});
