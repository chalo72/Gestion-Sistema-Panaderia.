import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/database', () => ({ db: {} }));

import { cajaQuePaga, calcularCapital, fijosQuincena, nominaQuincena, fijosDeGastos, pagadoPorProveedor, pagoParecido, pagosDeProveedores, porQuincena,
    repiteNomina,
} from './capital-funcionar';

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

    it('reconoce un pago que ya está anotado', () => {
        const g = [{ proveedorId: 'a', monto: 50000, fecha: '2026-12-27', estado: 'pagado' }];
        expect(pagoParecido(g, 'a', 48000, '2026-12-28')).toBeDefined();
        expect(pagoParecido(g, 'b', 50000, '2026-12-28')).toBeUndefined();
        expect(pagoParecido(g, 'a', 50000, '2026-12-20')).toBeUndefined();
        expect(pagoParecido(g, '', 50000, '2026-12-27')).toBeDefined();
    });

    it('junta gastos y facturas sin contar dos veces, y saca arriendo de lo pagado', () => {
        const g = [{ id: 'g', proveedorId: 'a', monto: 90000, fecha: '2026-12-20', estado: 'pagado', descripcion: 'Compra Mercancía: Factura #7' }];
        const r = pagosDeProveedores(g, [
            { id: 'r1', proveedorId: 'a', totalFactura: 80000, fechaFactura: '2026-12-20', numeroFactura: '7' },
            { id: 'r2', proveedorId: 'a', totalFactura: 50000, fechaFactura: '2026-12-10', numeroFactura: '6' },
            { id: 'r3', proveedorId: 'a', totalFactura: 70000, fechaFactura: '2026-12-11', metodoPago: 'credito' },
        ]);
        expect(r.map((x) => x.id)).toEqual(['g', 'r2']);
        expect(fijosDeGastos([{ categoria: 'Arriendo', monto: 800000, fecha: '2026-12-01', estado: 'pagado' }], '2026-12-28')).toBe(400000);
    });

    it('no cuenta la luz dos veces ni se cae sin fecha', () => {
        const g = [{ id: 'l', proveedorId: 'luz', monto: 200000, fecha: '2026-12-02', estado: 'pagado', categoria: 'Servicios' }];
        expect(pagosDeProveedores(g, [])).toEqual([]);
        expect(pagoParecido([{ proveedorId: 'a', monto: 1, fecha: undefined as never, estado: 'pagado' }], 'a', 1, '2026-12-28')).toBeUndefined();
    });

    it('usa el promedio de cada proveedor salvo que se escriba a mano', () => {
        const base = { nominaAuto: 1, fijosAuto: 1, bovedas: [] };
        const promedios = [{ nombre: 'Coca-Cola', porSemana: 100000 }, { nombre: 'Postobón', porSemana: null }];
        const r = calcularCapital({ ...base, datos: { filas: [] }, promedios });
        expect(r.necesito).toBe(200002);
        expect(r.faltan).toEqual(['cuánto pagas de 1 proveedor']);
        const manual = calcularCapital({ ...base, datos: { filas: [{ id: '1', concepto: 'coca-cola', monto: 50000, caja: 'Principal' }] }, promedios });
        expect(manual.necesito).toBe(50002);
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

describe('repiteNomina', () => {
    const gente = [{ nombre: 'Samir Pérez' }, { nombre: 'Ángela' }];
    const c = (nombre: string) => ({ nombre, categoria: 'Servicios' as const });

    it('aparta los sueldos anotados como gasto fijo y deja arriendo y servicios', () => {
        ['Vendedor semana 3', 'Vendedora 5', 'Ayudante panadero', 'Fin de semana', 'Angela'].forEach((n) => expect(repiteNomina(c(n), gente)).toBe(true));
        ['Arriendo panadería', 'Luz', 'Agua'].forEach((n) => expect(repiteNomina(c(n), gente)).toBe(false));
        expect(repiteNomina(c('Vendedor semana 3'), [])).toBe(false);
    });

    it('no borra gastos de verdad que se parecen a un nombre u oficio', () => {
        const otros = [{ nombre: 'Luz Marina' }, { nombre: 'Andrea' }, { nombre: '' }];
        ['Luz', 'Préstamo Andrea', 'Arriendo horno panadero', 'Vigilancia fin de semana', 'Seguridad social ayudantes', 'Agua']
            .forEach((n) => expect(repiteNomina(c(n), otros)).toBe(false));
        expect(repiteNomina(c('Andrea semana 2'), otros)).toBe(true);
        expect(repiteNomina({ nombre: 'Vendedor local', categoria: 'Arriendo' }, otros)).toBe(false);
    });
});
