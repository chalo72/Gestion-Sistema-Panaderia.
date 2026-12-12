import { describe, it, expect } from 'vitest';
import { gananciaDespacho, resumenDespacho, type Despacho } from './rutas-reparto';

const fila = (dejado: number, recogido: number, vendidoCasa: number, costoUnit: number) => ({
  productoId: 'p', nombre: 'Pan', cargado: 50, dejado, recogido, vendidoCasa,
  esperadoRegreso: 0, reportado: 0, diferencia: 0, precioUnit: 1000, costoUnit,
});

describe('ganancia del despacho (2026-12-12)', () => {
  it('cuenta lo dejado menos lo devuelto, más lo vendido casa en casa', () => {
    const g = gananciaDespacho({ filas: [fila(20, 5, 3, 600)], ventaTotal: 18000 });
    expect(g.unidadesVendidas).toBe(18);
    expect(g.costoVendido).toBe(10800);
    expect(g.ganancia).toBe(7200);
    expect(g.margenPct).toBe(40);
  });
  it('si devolvieron más de lo dejado, no cuenta unidades negativas', () => {
    expect(gananciaDespacho({ filas: [fila(2, 5, 0, 600)], ventaTotal: 0 }).unidadesVendidas).toBe(0);
  });
  it('sin ventas el margen es 0 (no divide por cero)', () => {
    expect(gananciaDespacho({ filas: [], ventaTotal: 0 }).margenPct).toBe(0);
  });
  it('funciona con el resumen real de un despacho', () => {
    const d: Despacho = {
      id: 'd', fecha: '2026-12-12', vendedor: 'V', rutaNombre: 'Limón', estado: 'en_ruta',
      carga: [{ productoId: 'p', nombre: 'Pan', cantidad: 30, precioUnit: 1000, costoUnit: 600 }],
      paradas: [{ clienteId: 't', clienteNombre: 'Tienda', visitada: true, cobrado: 10000, metodoCobro: 'efectivo',
        lineas: [{ productoId: 'p', nombre: 'Pan', dejado: 10, recogido: 0, motivo: 'sobrante', precioUnit: 1000, costoUnit: 600 }] }],
      regreso: [], actualizadoEn: 1,
    };
    const g = gananciaDespacho(resumenDespacho(d));
    expect(g.unidadesVendidas).toBe(10);
    expect(g.ganancia).toBe(4000);
  });
});
