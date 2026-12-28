import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/database', () => ({ db: {} }));

import { cajaQuePaga, calcularCapital, fijosQuincena, nominaQuincena, pagadoPorProveedor, porQuincena } from './capital-funcionar';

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

    it('cada caja paga lo suyo y lo demás la Principal', () => {
        const bovedas = [{ nombre: 'Caja Fuerte Principal' }, { nombre: 'Mecatos' }];
        expect(cajaQuePaga('Mecato', bovedas)).toBe('Mecatos');
        expect(cajaQuePaga('Coca-Cola', bovedas)).toBe('Caja Fuerte Principal');
    });

    it('lleva cada pago a la quincena', () => {
        expect([porQuincena({ monto: 100000, cada: 'semana' }), porQuincena({ monto: 100000 }), porQuincena({ monto: 100000, cada: 'mes' })])
            .toEqual([200000, 100000, 50000]);
    });

    it('saca el promedio semanal de lo pagado de verdad', () => {
        const g = (monto: number, fecha: string, estado = 'pagado') => ({ proveedorId: 'a', monto, fecha, estado });
        const r = pagadoPorProveedor(
            [g(1000000, '2026-12-28'), g(1000000, '2026-12-14'), g(999, '2026-10-01'), g(999, '2026-12-20', 'anulado')],
            [{ id: 'a', nombre: 'Coca-Cola' }],
            '2026-12-28',
        );
        expect(r).toEqual([{ id: 'a', nombre: 'Coca-Cola', pagos: 2, total: 2000000, porSemana: 500000 }]);
        expect(pagadoPorProveedor([g(1000000, '2026-12-28')], [], '2026-12-28')[0].porSemana).toBeNull();
        expect(pagadoPorProveedor([g(100000, '2026-12-28'), g(100000, '2026-12-27')], [], '2026-12-28')[0].porSemana).toBeNull();
    });

    it('avisa lo que falta anotar', () => {
        const r = calcularCapital({ datos: { filas: [] }, nominaAuto: 0, fijosAuto: 100000, bovedas: [] });
        expect(r.faltan).toEqual(['la nómina', 'insumos y mercancía']);
    });

    it('una fila sin valor no deja hablar de ganancia', () => {
        const fila = (id: string, monto: number) => ({ id, concepto: id, monto, caja: 'Principal' });
        const r = calcularCapital({ datos: { filas: [fila('Coca-Cola', 100000), fila('Mecato', 0)] }, nominaAuto: 1, fijosAuto: 1, bovedas: [] });
        expect(r.faltan).toEqual(['cuánto pagas de Mecato']);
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
