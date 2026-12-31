import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/database', () => ({ db: {} }));

import { dia } from './capital-funcionar';
import { ventasPorDia, calcularUtilidad, salidasSinAnotar } from './utilidad';

const fecha = (n: number) => new Date(Date.UTC(2026, 11, 28 - n)).toISOString().slice(0, 10);
const debe = { nomina: 300000, fijos: 100000, otros: 400000 };
const base = { gastos: [], pagos: [], proveedores: [], debe, hoy: '2026-12-28' };

describe('utilidad', () => {
    it('no cuenta dos veces la venta que está en la caja y en «Ventas del día»', () => {
        const caja = { estado: 'cerrada', fechaApertura: `${fecha(1)}T12:00:00`, montoApertura: 50000, montoCierre: 150000 };
        const r = ventasPorDia([caja, { ...caja, estado: 'abierta' }], [{ fecha: fecha(1), total: 90000 }]);
        expect(r.get(dia(fecha(1)))).toBe(100000);
    });

    it('da el veredicto solo con días suficientes, sin contar hoy', () => {
        const ventas = (cuantos: number, cada: number) => new Map(Array.from({ length: cuantos }, (_, i) => [dia(fecha(i + 1)), cada]));
        expect(calcularUtilidad({ ...base, ventas: ventas(5, 100000) }).color).toBe('sin-datos');
        expect(calcularUtilidad({ ...base, ventas: ventas(14, 50000) }).color).toBe('rojo');
        expect(calcularUtilidad({ ...base, ventas: ventas(14, 60000) }).color).toBe('amarillo');
        const bien = calcularUtilidad({ ...base, ventas: ventas(14, 100000).set(dia(fecha(0)), 999999) });
        expect([bien.color, bien.utilidad]).toEqual(['verde', 600000]);
    });

    it('avisa de lo que salió de caja sin anotar, sin contar gastos ni préstamos', () => {
        const movimientos = [
            { id: 'a', tipo: 'salida', monto: 80000, motivo: 'Gas' },
            { id: 'gasto-1', tipo: 'salida', monto: 5000 },
            { id: 'b', tipo: 'salida', monto: 7000, motivo: 'Préstamo a Helados' },
            { id: 'c', tipo: 'entrada', monto: 9000 },
        ];
        expect(salidasSinAnotar([{ fechaApertura: `${fecha(2)}T12:00:00`, movimientos }], '2026-12-28')).toBe(80000);
    });

    it('toma lo anotado cuando es más que lo previsto', () => {
        const gastos = [{ monto: 500000, fecha: fecha(3), estado: 'pagado', categoria: 'Nómina' }];
        expect(calcularUtilidad({ ...base, gastos, ventas: new Map() }).costos).toEqual({ nomina: 500000, fijos: 100000, otros: 400000 });
    });
});

describe('utilidad: pagos de Nómina y datos incompletos', () => {
    const ventas = new Map(Array.from({ length: 14 }, (_, i) => [dia(fecha(i + 1)), 100000]));

    it('cuenta la nómina pagada aunque el gasto venga sin estado', () => {
        const gastos = [{ monto: 450000, fecha: fecha(2), categoria: 'nomina' }] as never;
        expect(calcularUtilidad({ ...base, gastos, ventas }).costos.nomina).toBe(450000);
    });

    it('no dice «Vas bien» si faltan datos', () => {
        expect(calcularUtilidad({ ...base, ventas, incompleto: true }).color).toBe('amarillo');
    });

    it('un arriendo mensual recién pagado cuenta la mitad, no completo', () => {
        const gastos = [{ monto: 2000000, fecha: '2026-12-16', estado: 'pagado', categoria: 'Arriendo' }];
        const u = calcularUtilidad({ ventas: new Map(), gastos, pagos: [], proveedores: [], debe: { nomina: 0, fijos: 1000000, otros: 0 }, hoy: '2026-12-29' });
        expect(u.costos.fijos).toBe(1000000);
    });

    it('dos registros a mano del mismo día se suman', () => {
        const m = ventasPorDia([], [{ fecha: '2026-12-20', total: 100000 }, { fecha: '2026-12-20', total: 50000 }]);
        expect([...m.values()]).toEqual([150000]);
    });
});

describe('utilidad: categoría Productos', () => {
    it('resta un gasto de Productos sin proveedor', () => {
        const otros = (categoria: string) => calcularUtilidad({
            ...base, ventas: new Map(), gastos: [{ monto: 900000, fecha: fecha(2), estado: 'pagado', categoria }],
        }).costos.otros;
        expect(otros('Productos')).toBe(otros('Materia Prima'));
    });
});
