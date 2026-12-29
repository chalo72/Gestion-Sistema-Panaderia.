import { describe, expect, it, vi } from 'vitest';
import { sinCajasRepetidas } from './atrasado';

vi.mock('@/lib/database', () => ({ db: {} }));
const { claveCaja } = await import('./boveda-pos-sync');

describe('cajas que faltaban de un día', () => {
    it('reconoce la misma caja aunque se llame distinto', () => {
        expect(sinCajasRepetidas(['Principal'], [{ 'Caja Principal': 300000 }], claveCaja)).toBe(false);
        expect(sinCajasRepetidas(['Tinto'], [{ Tintos: 5000 }], claveCaja)).toBe(false);
        expect(sinCajasRepetidas(['Helados'], [{ 'Caja Principal': 300000 }], claveCaja)).toBe(true);
    });
});
