import { describe, expect, it } from 'vitest';
import { ymdLocal } from './fecha-local';

describe('día de una venta o gasto en el análisis', () => {
    it('lo de la noche queda en su día y una fecha sin hora no se mueve', () => {
        expect(ymdLocal(new Date(2026, 11, 29, 20, 30).toISOString())).toBe('2026-12-29');
        expect(ymdLocal('2026-12-29')).toBe('2026-12-29');
        expect(ymdLocal(undefined)).toBe('');
    });
});
