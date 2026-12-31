import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/database', () => ({ db: {} }));
import { inicioDe, pagadoPorCaja, reportePeriodo, ritmo, salidas, salidasDeCaja, detalleDe, gastoDeFactura, porVerificar } from './reporte-periodo';
import { dia } from './capital-funcionar';
import { conSalidas, ventasReales } from './utilidad';

const gasto = (id: string, fecha: string, monto: number, extra: object = {}) =>
    ({ id, fecha, monto, estado: 'pagado', categoria: 'Otros', ...extra });

describe('reporte por periodo', () => {
    it('arranca cada periodo donde toca', () => {
        expect(inicioDe('semana', '2026-12-30')).toBe('2026-12-28');
        expect(inicioDe('quincena', '2026-12-30')).toBe('2026-12-16');
        expect(inicioDe('tres', '2026-12-30')).toBe('2026-12-10');
        expect(inicioDe('mes', '2026-12-30')).toBe('2026-12-01');
    });

    it('separa los pagos por grupo, ignora anulados y pendientes, y no cuenta dos veces una factura', () => {
        const pagos = salidas([
            gasto('1', '2026-12-28', 100, { proveedorId: 'p' }),
            gasto('2', '2026-12-28', 50, { categoria: 'Nómina' }),
            gasto('3', '2026-12-29', 20, { categoria: 'Arriendo', proveedorId: 'p' }),
            gasto('4', '2026-12-29', 999, { estado: 'anulado' }),
            gasto('5', '2026-12-29', 999, { estado: 'pendiente' }),
        ], [{ id: 'r', proveedorId: 'p', totalFactura: 100, fechaFactura: '2026-12-28' }]);
        const r = reportePeriodo(new Map([[dia('2026-12-28'), 1000]]), pagos, '2026-12-28', '2026-12-29');
        expect(r).toMatchObject({ vendido: 1000, pagado: 170, queda: 830, diasConVenta: 1, faltan: ['2026-12-29'] });
        expect(r.grupos.map((g) => g.total)).toEqual([100, 50, 20, 0, 0]);
    });

    it('no resta dos veces una salida de caja que también está como gasto', () => {
        const diarias = [{ fecha: '2026-12-28', total: 800000, cajas: { Principal: 1000000, 'Gastos/Salidas': 200000 } }];
        const r = reportePeriodo(ventasReales([], conSalidas(diarias), []), salidas([gasto('1', '2026-12-28', 200000)], []), '2026-12-28', '2026-12-28');
        expect(r).toMatchObject({ vendido: 1000000, pagado: 200000, queda: 800000 });
        expect(salidasDeCaja(diarias, '2026-12-28', '2026-12-28')).toBe(200000);
    });

    it('dice de qué caja salió cada pago', () => {
        const pagos = salidas([gasto('1', '2026-12-28', 100, { bovedaId: 'h' }), gasto('2', '2026-12-29', 300), gasto('3', '2026-12-29', 50, { bovedaId: 'h' })], []);
        expect(pagadoPorCaja(pagos, '2026-12-28', '2026-12-29')).toEqual([['', 300], ['h', 150]]);
    });

    it('no proyecta con pocos días anotados', () => {
        expect(ritmo(new Map([[dia('2026-12-28'), 1000]]), [], '2026-12-29')).toBeNull();
        const siete = new Map(Array.from({ length: 7 }, (_, i) => [dia('2026-12-29') - i, 100] as [number, number]));
        expect(ritmo(siete, [], '2026-12-29')).toMatchObject({ quincena: 1500, mes: 3000 });
    });
});

describe('detalle de lo pagado', () => {
    const gasto = { id: 'g1', proveedorId: 'p1', monto: 50000, fecha: '2026-12-30', estado: 'pagado', categoria: 'Materia Prima', descripcion: 'Pan' };
    const factura = (totalFactura: number) => ({ id: 'r1', proveedorId: 'p2', totalFactura, numeroFactura: '7', fechaFactura: '2026-12-30T00:00:00.000Z' });

    it('la factura sin gasto queda señalada y en su día', () => {
        const d = detalleDe(salidas([gasto], [factura(80000)]), 'Proveedores', '2026-12-30', '2026-12-30');
        expect(d.map((p) => [p.id, p.soloFactura, p.fecha])).toEqual([['r1', true, '2026-12-30'], ['g1', false, '2026-12-30']]);
    });

    it('marca dos pagos iguales al mismo proveedor', () => {
        const d = detalleDe(salidas([gasto, { ...gasto, id: 'g2', fecha: '2026-12-29' }], []), 'Proveedores', '2026-12-30', '2026-12-30');
        expect(d[0].repetido).toBe(true);
    });
});

describe('mercancía por verificar', () => {
    const rec = { id: 'r1', proveedorId: 'p2', totalFactura: 80000, numeroFactura: '7', fechaFactura: '2026-12-30T00:00:00.000Z' };

    it('al anotarla en Gastos deja de estar por verificar y no se cuenta dos veces', () => {
        const [p] = porVerificar(salidas([], [rec]), '2026-12-30', '2026-12-30');
        for (const pagada of [true, false]) {
            const gasto = gastoDeFactura(p, rec.numeroFactura, pagada, 'g9');
            const despues = salidas([gasto], [pagada ? rec : { ...rec, metodoPago: 'credito' }]);
            expect(porVerificar(despues, '2026-12-30', '2026-12-30')).toEqual([]);
            expect(despues.reduce((s, x) => s + x.monto, 0)).toBe(pagada ? 80000 : 0);
        }
    });
});
