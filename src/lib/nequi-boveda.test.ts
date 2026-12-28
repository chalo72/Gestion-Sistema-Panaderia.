import { beforeEach, describe, expect, it, vi } from 'vitest';

const ventas = [
    { cajaId: 'turno-1', metodoPago: 'efectivo', total: 50000 },
    { cajaId: 'turno-1', metodoPago: 'nequi', total: 30000 },
    { cajaId: 'turno-1', metodoPago: 'tarjeta', total: 15000 },
    { cajaId: 'turno-1', metodoPago: 'credito', total: 5000 },
];
vi.mock('@/lib/database', () => ({
    db: {
        getAllVentas: () => Promise.resolve(ventas),
        getBackup: () => Promise.resolve(null),
        saveBackup: () => Promise.resolve(),
    },
}));

import { getBovedas } from './boveda-store';
import { syncArqueoCajasABoveda, syncCierreCajaABoveda } from './boveda-pos-sync';
import { guardarNequiEnBoveda } from './nequi-boveda';

const cuentas = () => getBovedas().filter((b) => b.nombre === 'Nequi');
const turno = { id: 'turno-1', fechaApertura: '2026-12-27T15:00:00.000Z' } as never;
const anotarEnVentasDelDia = (nequi: number) =>
    syncArqueoCajasABoveda({ cajas: {}, nequi, transferencia: 0, turno: 'Mañana', fecha: '2026-12-27', usuario: 'Prueba' });

describe('Nequi al cerrar la caja', () => {
    beforeEach(() => localStorage.clear());

    it('guarda Nequi y tarjeta en la cuenta Nequi, una sola vez por turno', async () => {
        const caja = { id: 'turno-1', cajaNombre: 'Helados' } as never;
        expect(await guardarNequiEnBoveda(caja, 'Prueba')).toBe(45000);
        expect(await guardarNequiEnBoveda(caja, 'Prueba')).toBe(0);
        expect(cuentas().map((b) => [b.tipo, b.saldo])).toEqual([['Banco', 45000]]);
    });

    it('no anota dos veces lo mismo entre el cierre y Ventas del día, en cualquier orden', async () => {
        await guardarNequiEnBoveda(turno, 'Prueba');
        anotarEnVentasDelDia(50000);
        expect(cuentas()[0].saldo).toBe(50000);
        localStorage.clear();
        anotarEnVentasDelDia(45000);
        await guardarNequiEnBoveda(turno, 'Prueba');
        expect(cuentas()[0].saldo).toBe(45000);
    });

    it('varios turnos intercalados con Ventas del día suman exacto', async () => {
        const otro = { id: 'turno-9', fechaApertura: '2026-12-27T21:00:00.000Z' } as never;
        ventas.push({ cajaId: 'turno-9', metodoPago: 'nequi', total: 70000 });
        await guardarNequiEnBoveda(turno, 'Prueba');
        anotarEnVentasDelDia(115000);
        await guardarNequiEnBoveda(otro, 'Prueba');
        expect(cuentas()[0].saldo).toBe(115000);
        localStorage.clear();
        anotarEnVentasDelDia(45000);
        await guardarNequiEnBoveda(turno, 'Prueba');
        await guardarNequiEnBoveda(otro, 'Prueba');
        expect(cuentas()[0].saldo).toBe(115000);
        ventas.pop();
    });

    it('el efectivo de una caja no entra dos veces entre el cierre y Ventas del día', () => {
        const cerrar = () => syncCierreCajaABoveda({ nombreCaja: 'Helados', monto: 60000, motivo: 'Cierre', usuario: 'Prueba', fecha: '2026-12-27' });
        const anotar = () => syncArqueoCajasABoveda({ cajas: { helados: 50000 }, nequi: 0, transferencia: 0, turno: 'Mañana', fecha: '2026-12-27', usuario: 'Prueba' });
        const saldo = () => getBovedas().filter((b) => /helados/i.test(b.nombre)).reduce((s, b) => s + b.saldo, 0);
        cerrar();
        anotar();
        expect(saldo()).toBe(60000);
        localStorage.clear();
        anotar();
        cerrar();
        expect(saldo()).toBe(60000);
    });

    it('sin ventas de ese tipo no crea nada', async () => {
        expect(await guardarNequiEnBoveda({ id: 'turno-2' } as never, 'Prueba')).toBe(0);
        expect(cuentas()).toHaveLength(0);
    });
});
