import { describe, expect, it, vi } from 'vitest';

const { updateGasto, mover, movs } = vi.hoisted(() => ({ updateGasto: vi.fn(), mover: vi.fn(), movs: vi.fn() }));
vi.mock('@/lib/database', () => ({ db: { updateGasto } }));
vi.mock('@/lib/boveda-store', () => ({ addMovimientoBoveda: mover, getMovimientosBoveda: movs }));

import { corregirPago } from './corregir-pago';

describe('corregirPago', () => {
    it('cambia el gasto y deja la bóveda con el valor correcto', async () => {
        movs.mockReturnValue([{ tipo: 'Egreso', motivo: 'Gasto: Pago a X', bovedaOrigenId: 'b', monto: 20000 }]);
        await corregirPago({ id: '1', descripcion: 'Pago a X', monto: 20000, bovedaId: 'b' } as never, 25000, 'Gonzalo');
        expect(updateGasto).toHaveBeenCalledWith(expect.objectContaining({ monto: 25000 }));
        expect(mover.mock.calls.map(([m]) => [m.tipo, m.monto])).toEqual([['Ingreso', 20000], ['Egreso', 25000]]);
    });

    it('sin salida registrada no mueve la bóveda', async () => {
        mover.mockClear();
        movs.mockReturnValue([]);
        expect(await corregirPago({ id: '2', descripcion: 'Viejo', monto: 100000, bovedaId: 'b' } as never, 20000, 'Gonzalo')).toBe(false);
        expect(mover).not.toHaveBeenCalled();
    });
});
