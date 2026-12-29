import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/database', () => ({ db: {} }));
import { estadoPresupuesto, proximosPagos, quincenaDe, type Presupuesto } from './presupuesto';
import { calcularCapital, dia, type Pago } from './capital-funcionar';

const provs = [{ id: 'p1', nombre: 'Postobón' }];
const base: Presupuesto = { id: 'a', proveedor: 'postobon', monto: 700000, frecuencia: 'Semanal' };
const pago = (fecha: string, monto: number): Pago => ({ id: fecha + monto, origen: 'gasto', proveedorId: 'p1', monto, fecha, estado: 'pagado', editable: true });
const HOY = '2026-12-09'; // miércoles
const estado = (p: Presupuesto, pagos: Pago[]) => estadoPresupuesto(p, pagos, provs, HOY, false).estado;

describe('presupuesto', () => {
    it('solo cuenta lo pagado en su periodo y vuelve a empezar', () => {
        expect(estado(base, [pago('2026-12-06', 700000)])).toBe('pendiente'); // domingo: semana anterior
        expect(estado(base, [pago('2026-12-07', 200000)])).toBe('parcial');
        expect(estado(base, [pago('2026-12-07', 700000)])).toBe('pagado');
        expect(estado(base, [pago('2026-12-07', 900000)])).toBe('pasado');
        expect(estado({ ...base, compradoEn: 'Semanal:2026-12-07' }, [])).toBe('pagado');
        expect(estado({ ...base, compradoEn: 'Semanal:2026-11-30' }, [])).toBe('pendiente');
    });

    it('usa el día de llegada para decir cuándo toca', () => {
        const p = { ...base, diaPago: 'Viernes' };
        const fechas = (pagos: Pago[]) => proximosPagos([p], pagos, provs, HOY, false, dia(HOY) + 15).map((x) => [x.fecha, x.monto]);
        expect(fechas([])).toEqual([['2026-12-11', 700000], ['2026-12-18', 700000]]);
        expect(fechas([pago('2026-12-07', 700000)])).toEqual([['2026-12-18', 700000]]);
    });

    it('manda sobre el promedio y sobre lo escrito en capital, sin sumar doble', () => {
        const r = calcularCapital({
            datos: { filas: [{ id: 'f', concepto: 'Postobón', monto: 100, caja: 'Helados' }] },
            nominaAuto: 0, fijosAuto: 0, bovedas: [],
            promedios: [{ nombre: 'Postobón', porSemana: 999 }],
            topes: [{ nombre: 'Postobón', quincena: quincenaDe(base, false) }],
        });
        expect(r.necesito).toBe(1400000);
        expect(r.cajas[0].caja).toBe('Helados');
    });
});
