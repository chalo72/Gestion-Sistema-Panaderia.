import { beforeEach, describe, expect, it, vi } from 'vitest';

const gastos: any[] = [];
let fallaGasto = false;
vi.mock('@/lib/database', () => ({
    db: {
        getBackup: () => Promise.resolve(null),
        saveBackup: () => Promise.resolve(),
        addGasto: async (g: any) => {
            if (fallaGasto) throw new Error('sin espacio');
            gastos.push(g);
        },
    },
}));

import { getBovedas, getMovimientosBoveda } from './boveda-store';
import { syncCierreCajaABoveda } from './boveda-pos-sync';
import { cajasQuePrestan, pagarDesdeCaja } from './pagar-desde-caja';

const id = (nombre: string) => getBovedas().find((b) => b.nombre === nombre)!.id;
const saldo = (nombre: string) => getBovedas().find((b) => b.nombre === nombre)!.saldo;
const pago = (caja: string, monto: number, prestaId?: string) =>
    pagarDesdeCaja({
        bovedaId: id(caja), monto, concepto: 'Gaseosa', categoria: 'Materia Prima',
        prestaId, usuarioId: 'u1', usuarioNombre: 'Prueba',
    });

describe('pagar desde una caja', () => {
    beforeEach(() => {
        localStorage.clear();
        gastos.length = 0;
        fallaGasto = false;
        for (const [nombreCaja, monto] of [
            ['Caja Principal', 500000], ['Helados', 400000], ['Mecatos', 100000], ['Juegos', 80000],
        ] as const) syncCierreCajaABoveda({ nombreCaja, monto, motivo: 'cierre', usuario: 'Prueba' });
    });

    it('anota el gasto y descuenta solo de esa caja', async () => {
        await pago('Mecatos', 30000);
        expect(saldo('Mecatos')).toBe(70000);
        expect(saldo('Juegos')).toBe(80000);
        expect(gastos).toHaveLength(1);
        expect(gastos[0]).toMatchObject({ monto: 30000, bovedaId: id('Mecatos'), estado: 'pagado' });
    });

    it('si no alcanza, otra caja completa solo lo que falta', async () => {
        const r = await pago('Mecatos', 130000, id('Juegos'));
        expect(r.prestado).toBe(30000);
        expect(saldo('Mecatos')).toBe(0);
        expect(saldo('Juegos')).toBe(50000);
        expect(gastos[0].monto).toBe(130000);
    });

    it('Principal y Helados nunca prestan', async () => {
        expect(cajasQuePrestan(getBovedas(), id('Mecatos'), 1000).map((b) => b.nombre)).toEqual(['Juegos']);
        await expect(pago('Mecatos', 130000, id('Helados'))).rejects.toThrow('le falta plata');
        expect(gastos).toHaveLength(0);
        expect(saldo('Mecatos')).toBe(100000);
    });

    it('si el gasto no se guarda, no se mueve plata', async () => {
        fallaGasto = true;
        const antes = getMovimientosBoveda().length;
        await expect(pago('Mecatos', 130000, id('Juegos'))).rejects.toThrow('sin espacio');
        expect(getMovimientosBoveda()).toHaveLength(antes);
    });
});
