import { describe, expect, it } from 'vitest';
import { conSalidas, ventasEntre, ventasReales } from './utilidad';

const caja = (fecha: string, total: number) => ({ id: fecha, estado: 'cerrada', fechaApertura: `${fecha}T12:00:00`, totalVentas: total, totalCreditos: 0 });

describe('ventas reales', () => {
    it('cuenta los cierres de caja aunque no haya ventas en la registradora', () => {
        const m = ventasReales([caja('2026-11-30', 100000)] as never, [], []);
        expect(ventasEntre(m, '2026-11-01', '2026-11-31')).toBe(100000);
        expect(ventasEntre(m, '2026-12-01', '2026-12-31')).toBe(0);
    });

    it('las salidas de caja no se suman dos veces', () => {
        const diaria = { fecha: '2026-12-28', total: 900000, cajas: { 'Gastos/Salidas': 100000 } };
        const m = ventasReales([caja('2026-12-28', 1000000)] as never, conSalidas([diaria]) as never, []);
        expect(ventasEntre(m, '2026-12-28', '2026-12-28')).toBe(1000000);
    });

    it('no suma dos veces el mismo día y no cuenta fiados', () => {
        const m = ventasReales([caja('2026-12-28', 100000)] as never, [], [
            { fecha: '2026-12-28T13:00:00', total: 60000 },
            { fecha: '2026-12-29T13:00:00', total: 20000 },
            { fecha: '2026-12-29T14:00:00', total: 9000, metodoPago: 'credito' },
        ]);
        expect(ventasEntre(m, '2026-12-28', '2026-12-29')).toBe(120000);
    });
});
