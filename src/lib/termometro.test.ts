import { describe, expect, it, vi } from 'vitest';
import { mesesAtras, temporadaDe, termometro, veredicto } from './termometro';
import { dia } from './capital-funcionar';

vi.mock('@/lib/database', () => ({ db: {} }));

describe('termómetro', () => {
    it('sabe cuál es la temporada alta', () => {
        expect(['2026-12-01', '2027-01-15', '2027-01-16', '2026-11-30'].map(temporadaDe)).toEqual(['alta', 'alta', 'normal', 'normal']);
    });

    it('compara cada día con lo que se necesita y no inventa días sin anotar', () => {
        const ventas = new Map([[dia('2026-12-08'), 200000], [dia('2026-12-07'), 50000], [dia('2026-12-09'), 999999]]);
        const t = termometro(ventas, 1500000, '2026-12-09');
        expect([t.porDia, t.promedio, t.grados, t.conVenta, t.bajos]).toEqual([100000, 125000, 125, 2, 1]);
        expect(t.dias[0]).toEqual({ fecha: '2026-12-08', venta: 200000, diferencia: 100000 });
        expect(t.dias[2].venta).toBeNull();
    });

    it('no dice «vas bien» sin datos completos o sin utilidad', () => {
        const base = { grados: 167, conVenta: 14, minimos: 12, utilidad: 2500000, ventas: 7000000, incompleto: false };
        expect(veredicto(base)).toBe('caliente');
        expect(veredicto({ ...base, incompleto: true })).toBe('faltan-gastos');
        expect(veredicto({ ...base, grados: 115, utilidad: -600000 })).toBe('frio');
        expect(veredicto({ ...base, utilidad: 100000 })).toBe('tibio');
        expect(veredicto({ ...base, conVenta: 11 })).toBe('faltan-dias');
    });

    it('cuenta los meses hacia atrás cruzando el año', () => {
        expect(mesesAtras('2027-01-20', 3)).toEqual(['2027-01', '2026-12', '2026-11']);
    });
});
