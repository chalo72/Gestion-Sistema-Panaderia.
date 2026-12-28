import { describe, expect, it, vi } from 'vitest';

const { updateGasto, mover } = vi.hoisted(() => ({ updateGasto: vi.fn(), mover: vi.fn() }));
vi.mock('@/lib/database', () => ({ db: { updateGasto } }));
vi.mock('@/lib/boveda-store', () => ({ addMovimientoBoveda: mover }));

import { corregirPago } from './corregir-pago';

describe('corregirPago', () => {
    it('cambia el gasto y deja la bóveda con el valor correcto', async () => {
        await corregirPago({ id: '1', descripcion: 'Pago a X', monto: 20000, bovedaId: 'b' } as never, 25000, 'Gonzalo');
        expect(updateGasto).toHaveBeenCalledWith(expect.objectContaining({ monto: 25000 }));
        expect(mover.mock.calls.map(([m]) => [m.tipo, m.monto])).toEqual([['Ingreso', 20000], ['Egreso', 25000]]);
    });
});
