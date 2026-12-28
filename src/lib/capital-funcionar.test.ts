import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/database', () => ({ db: {} }));

import { calcularCapital, fijosQuincena, nominaQuincena } from './capital-funcionar';

describe('capital para funcionar', () => {
    it('toma media nómina y medio mes de fijos, sin inactivos ni repetidos', () => {
        expect(nominaQuincena([
            { estado: 'activo', salarioBase: 1000000 },
            { estado: 'inactivo', salarioBase: 900000 },
        ] as never)).toBe(500000);
        expect(fijosQuincena([
            { nombre: 'Arriendo', monto: 800000, frecuencia: 'mensual', activo: true },
            { nombre: 'Internet', monto: 50000, frecuencia: 'quincenal', activo: true },
            { nombre: 'Ayudante', monto: 300000, frecuencia: 'quincenal', activo: true, esDeNomina: true },
        ] as never)).toBe(450000);
    });

    it('avisa lo que falta anotar', () => {
        const r = calcularCapital({ datos: { filas: [] }, nominaAuto: 0, fijosAuto: 100000, bovedas: [] });
        expect(r.faltan).toEqual(['la nómina', 'insumos y mercancía']);
    });

    it('compara por caja y en total; lo escrito a mano manda', () => {
        const r = calcularCapital({
            datos: { nomina: 600000, filas: [{ id: '1', concepto: 'Helados', monto: 200000, caja: 'Helados' }] },
            nominaAuto: 500000,
            fijosAuto: 100000,
            bovedas: [
                { nombre: 'Caja Fuerte Principal', saldo: 400000 },
                { nombre: 'Helados', saldo: 350000 },
                { nombre: 'Nequi', saldo: 50000 },
            ],
        });
        expect([r.necesito, r.tengo, r.diferencia]).toEqual([900000, 800000, -100000]);
        expect(r.cajas.map((c) => [c.caja, c.necesita, c.tiene])).toEqual([
            ['Principal', 700000, 400000],
            ['Helados', 200000, 350000],
        ]);
    });
});
