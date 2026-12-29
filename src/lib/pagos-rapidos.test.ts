import { beforeEach, describe, expect, it, vi } from 'vitest';

const gastos: any[] = [];
vi.mock('@/lib/database', () => ({ db: {
    addGasto: async (g: any) => { gastos.push(g); },
    updateGasto: async (g: any) => { gastos[gastos.findIndex((x) => x.id === g.id)] = g; },
    getAllGastos: async () => gastos,
} }));

const guardado: Record<string, string> = {};
vi.stubGlobal('localStorage', { getItem: (k: string) => guardado[k] ?? null, setItem: (k: string, v: string) => { guardado[k] = v; }, removeItem: (k: string) => { delete guardado[k]; } });

const { addBoveda, addMovimientoBoveda, getBovedas } = await import('./boveda-store');
const { anularPago, guardarPago, lunesDe, planPagos } = await import('./pagos-rapidos');

const caja = (nombre: string, saldo: number) => {
    const b = addBoveda({ nombre, tipo: 'Caja Fuerte' });
    addMovimientoBoveda({ bovedaDestinoId: b.id, monto: saldo, motivo: 'x', tipo: 'Ingreso', usuarioResponsable: 'x', metodoPago: 'Efectivo' });
    return b.id;
};
const saldo = (id: string) => getBovedas().find((b) => b.id === id)!.saldo;
const yo = { id: 'u', nombre: 'Gonzalo' };

describe('pagos rápidos', () => {
    beforeEach(() => { gastos.length = 0; Object.keys(guardado).forEach((k) => delete guardado[k]); });

    it('el plan descuenta en orden y avisa cuando falta', () => {
        const a = caja('Helados', 50000);
        const fila = (clave: string) => ({ clave, concepto: 'x', monto: 40000, categoria: 'Otros' as const, bovedaId: a });
        expect(planPagos([fila('1'), fila('2')], getBovedas()).map((x) => [x.faltante, x.listo])).toEqual([[0, true], [30000, false]]);
    });

    it('paga de la caja, y al quitarlo la plata vuelve a donde estaba', async () => {
        const a = caja('Fritos', 10000);
        const b = caja('Mecato', 90000);
        await guardarPago({ clave: '1', concepto: 'Pago a Limón', monto: 30000, categoria: 'Materia Prima', bovedaId: a, prestaId: b }, '2026-12-29', yo);
        expect([saldo(a), saldo(b)]).toEqual([0, 70000]);
        expect(await anularPago(gastos[0].id, 'Gonzalo')).toBe(true);
        expect([saldo(a), saldo(b)]).toEqual([10000, 90000]);
        expect(await anularPago(gastos[0].id, 'Gonzalo')).toBe(false);
    });

    it('«ya la había sacado» anota sin descontar, con quién de la familia', async () => {
        const a = caja('Principal', 10000);
        await guardarPago({ clave: '1', concepto: 'Mercado', monto: 100000, categoria: 'Familia', bovedaId: '', personaFamilia: 'Ana' }, '2026-12-29', yo);
        expect([saldo(a), gastos[0].personaFamilia, gastos[0].monto]).toEqual([10000, 'Ana', 100000]);
    });

    it('la semana empieza el lunes', () => {
        expect(lunesDe('2026-12-29')).toBe('2026-12-28');
        expect(lunesDe('2026-12-27')).toBe('2026-12-21');
    });
});
