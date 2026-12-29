import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/database', () => ({ db: {} }));
import { estadoPresupuesto, proximosPagos, quincenaDe, type Presupuesto } from './presupuesto';
import { calcularCapital, dia, type Pago } from './capital-funcionar';
import { porPagar } from './cierre-mes';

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

    it('dos renglones del mismo proveedor no usan el mismo pago', () => {
        const dos = [{ ...base, diaPago: 'Viernes' }, { ...base, id: 'b', monto: 600000, diaPago: 'Viernes' }];
        const pagos = [pago('2026-12-07', 700000)];
        expect(dos.map((p) => estadoPresupuesto(p, pagos, provs, HOY, false, dos).estado)).toEqual(['pagado', 'pendiente']);
        expect(proximosPagos(dos, pagos, provs, HOY, false, dia(HOY) + 2).map((x) => x.monto)).toEqual([600000]);
    });

    it('un abono o un semanal no esconden lo que falta del mensual', () => {
        const mes: Presupuesto = { ...base, id: 'm', monto: 1000000, frecuencia: 'Mensual', diaPago: 'Viernes' };
        const montos = (presupuestos: Presupuesto[], pagos: Pago[], hoy: string) => porPagar({
            gastos: [], pagos, proveedores: provs, compromisos: [], trabajadores: [], hoy, presupuestos,
        }).filter((x) => dia(x.fecha) <= dia(hoy) + 7).map((x) => x.monto);
        const abono = [pago('2026-12-08', 200000)];
        for (const hoy of ['2026-12-09', '2026-12-17', '2026-12-31']) expect(montos([mes], abono, hoy)).toEqual([800000]);
        expect(montos([{ ...base, diaPago: 'Viernes' }, mes], [pago('2026-12-07', 700000)], HOY)).toEqual([1000000]);
    });

    it('semanal y mensual del mismo proveedor no usan el mismo pago', () => {
        const dos = [{ ...base, id: 'm', monto: 1000000, frecuencia: 'Mensual' }, base];
        const pagos = [pago('2026-12-01', 700000), pago('2026-12-07', 700000)];
        expect(dos.map((p) => estadoPresupuesto(p, pagos, provs, HOY, false, dos).pagado)).toEqual([0, 700000]);
    });

    it('una deuda no borra lo presupuestado', () => {
        const lista = (gastos: never[], pagos: Pago[]) => porPagar({
            gastos, pagos, proveedores: provs, compromisos: [], trabajadores: [], hoy: HOY,
            presupuestos: [{ ...base, diaPago: 'Viernes' }],
        }).filter((x) => !x.pagadaEl).map((x) => [x.tipo, x.monto]);
        const debe = (monto: number, fecha = '2026-12-07') => [{ id: 'g', monto, fecha, estado: 'pendiente', categoria: 'Materia Prima', proveedorId: 'p1' }] as never[];
        expect(lista(debe(20000), [])).toEqual([['deuda', 20000], ['presupuesto', 680000], ['presupuesto', 700000]]);
        // Deudas de otra semana no le quitan nada a lo que viene.
        expect(lista(debe(700000, '2026-12-04'), [])).toEqual([['deuda', 700000], ['presupuesto', 700000], ['presupuesto', 700000]]);
        expect(lista(debe(300000, '2026-11-02'), [pago('2026-11-20', 300000)])).toEqual([['presupuesto', 700000], ['presupuesto', 700000]]);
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
