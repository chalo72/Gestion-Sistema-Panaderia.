import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/database', () => ({
    db: { getBackup: () => Promise.resolve(null), saveBackup: () => Promise.resolve() },
}));

import { getBovedas, getMovimientosBoveda } from './boveda-store';
import { resolverBovedaPorNombre, syncCierreCajaABoveda } from './boveda-pos-sync';

const cerrar = (caja: string | undefined, monto: number) =>
    syncCierreCajaABoveda({ nombreCaja: caja, monto, motivo: `Entrega de Turno: ${caja}`, usuario: 'Prueba' });

const saldos = () => Object.fromEntries(getBovedas().map(b => [b.nombre, b.saldo]));

describe('cada caja cae en su propia bóveda', () => {
    beforeEach(() => localStorage.clear());

    it('no junta las cajas en la Principal', () => {
        cerrar('Caja Principal', 100000);
        cerrar('Helados', 50000);
        cerrar('Mecatos', 20000);
        expect(saldos()).toEqual({ 'Caja Fuerte Principal': 100000, Helados: 50000, Mecatos: 20000 });
    });

    it('Tortas y Tortas Especiales son cuentas distintas, en cualquier orden', () => {
        cerrar('Tortas Especiales', 80000);
        cerrar('Tortas', 30000);
        resolverBovedaPorNombre('Tortas');
        expect(saldos()).toMatchObject({ 'Tortas Especiales': 80000, Tortas: 30000 });
    });

    it('singular, plural y mayúsculas son la misma caja (arqueo y cierre)', () => {
        cerrar('Mecatos', 10000);
        cerrar('MECATO', 5000);
        expect(resolverBovedaPorNombre('Mecato').nombre).toBe('Mecatos');
        expect(saldos()).toMatchObject({ Mecatos: 15000 });
        expect(getMovimientosBoveda()).toHaveLength(2);
    });

    it('sin nombre cae en la Principal y en cero no mueve nada', () => {
        cerrar(undefined, 7000);
        cerrar('Helados', 0);
        expect(saldos()).toEqual({ 'Caja Fuerte Principal': 7000 });
    });
});
