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
import { guardarNequiEnBoveda } from './nequi-boveda';

const cuentas = () => getBovedas().filter((b) => b.nombre === 'Nequi');

describe('Nequi al cerrar la caja', () => {
    beforeEach(() => localStorage.clear());

    it('guarda Nequi y tarjeta en la cuenta Nequi, una sola vez por turno', async () => {
        const caja = { id: 'turno-1', cajaNombre: 'Helados' } as never;
        expect(await guardarNequiEnBoveda(caja, 'Prueba')).toBe(45000);
        expect(await guardarNequiEnBoveda(caja, 'Prueba')).toBe(0);
        expect(cuentas().map((b) => [b.tipo, b.saldo])).toEqual([['Banco', 45000]]);
    });

    it('sin ventas de ese tipo no crea nada', async () => {
        expect(await guardarNequiEnBoveda({ id: 'turno-2' } as never, 'Prueba')).toBe(0);
        expect(cuentas()).toHaveLength(0);
    });
});
