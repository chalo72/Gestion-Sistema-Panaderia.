import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/database', () => ({ db: {} }));
vi.mock('@/lib/cierre-mes', () => ({
    porPagar: () => [
        { id: '1', nombre: 'Helados', monto: 100 },
        { id: '2', nombre: 'Arriendo', monto: 500 },
        { id: '3', nombre: 'Helados', monto: 900, pagadaEl: '2026-12-30' },
    ],
}));

import { pendientePorCaja } from './pendiente-por-caja';

describe('falta por pagar por caja', () => {
    it('cada caja paga lo suyo, lo demás la Principal, y lo ya pagado no suma', () => {
        const r = pendientePorCaja({} as never, [{ id: 'p', nombre: 'Caja Principal' }, { id: 'h', nombre: 'Helados' }]);
        expect(r.get('h')).toBe(100);
        expect(r.get('p')).toBe(500);
    });
});
