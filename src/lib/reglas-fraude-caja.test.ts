import { describe, it, expect } from 'vitest';
import {
    diferenciaDeCierre, faltantesRepetidos, retirosSospechosos, ventasEnCero,
    ventasFueraDeHorario, revisarCajaYVentas, OPCIONES_DEFAULT,
    type CajaMin, type VentaMin,
} from './reglas-fraude-caja';
import { CATALOGO_SITUACIONES, resumenCatalogo } from './catalogo-situaciones-caja';

// Fechas en hora LOCAL para que el test no dependa de la zona horaria de la máquina.
const iso = (d: number, h = 10) => new Date(2026, 11, d, h, 0, 0).toISOString();
const O = { ...OPCIONES_DEFAULT, hoy: '2026-12-20' };

const caja = (id: string, dia: number, montoCierre: number, extra: Partial<CajaMin> = {}): CajaMin => ({
    id, fechaApertura: iso(dia, 6), fechaCierre: iso(dia, 20), montoApertura: 50000, montoCierre,
    estado: 'cerrada', vendedoraNombre: 'Ana', movimientos: [], ...extra,
});
const venta = (id: string, cajaId: string, total: number, dia = 10, h = 10, extra: Partial<VentaMin> = {}): VentaMin => ({
    id, cajaId, total, items: [{}], metodoPago: 'efectivo', vendedoraNombre: 'Ana', fecha: iso(dia, h), ...extra,
});

describe('diferenciaDeCierre', () => {
    it('cuadra cuando lo contado es apertura + ventas en efectivo', () => {
        const c = caja('c1', 10, 150000);
        expect(diferenciaDeCierre(c, [venta('v1', 'c1', 100000)])).toBe(0);
    });
    it('Nequi no cuenta como plata en el cajón', () => {
        const c = caja('c1', 10, 150000);
        const vs = [venta('v1', 'c1', 100000), venta('v2', 'c1', 40000, 10, 11, { metodoPago: 'nequi' })];
        expect(diferenciaDeCierre(c, vs)).toBe(0);
    });
    it('descuenta retiros y suma entradas', () => {
        const c = caja('c1', 10, 130000, { movimientos: [{ tipo: 'salida', monto: 20000, motivo: 'Gas' }] });
        expect(diferenciaDeCierre(c, [venta('v1', 'c1', 100000)])).toBe(0);
    });
    it('devuelve el faltante en negativo', () => {
        expect(diferenciaDeCierre(caja('c1', 10, 140000), [venta('v1', 'c1', 100000)])).toBe(-10000);
    });
    it('una caja abierta no se puede cuadrar', () => {
        expect(diferenciaDeCierre(caja('c1', 10, 0, { estado: 'abierta', montoCierre: null }), [])).toBeNull();
    });
});

describe('faltantesRepetidos', () => {
    const cajas = [caja('a', 10, 140000), caja('b', 12, 140000), caja('c', 14, 140000)];
    const ventas = cajas.map((c, i) => venta(`v${i}`, c.id, 100000, 10 + i * 2));
    it('avisa con 3 faltantes de la misma persona en la ventana', () => {
        const h = faltantesRepetidos(cajas, ventas, O);
        expect(h).toHaveLength(1);
        expect(h[0].quien).toBe('Ana');
        expect(h[0].dias).toHaveLength(3);
    });
    it('no avisa con 2 faltantes', () => {
        expect(faltantesRepetidos(cajas.slice(0, 2), ventas.slice(0, 2), O)).toHaveLength(0);
    });
    it('perdona faltantes de monedas', () => {
        const casi = cajas.map(c => ({ ...c, montoCierre: 149500 }));
        expect(faltantesRepetidos(casi, ventas, O)).toHaveLength(0);
    });
    it('ignora faltantes fuera de la ventana de días', () => {
        expect(faltantesRepetidos(cajas, ventas, { ...O, hoy: '2027-02-01' })).toHaveLength(0);
    });
    it('no mezcla personas distintas', () => {
        const mezcla = [cajas[0], { ...cajas[1], vendedoraNombre: 'Luz' }, cajas[2]];
        expect(faltantesRepetidos(mezcla, ventas, O)).toHaveLength(0);
    });
});

describe('retirosSospechosos', () => {
    const mov = (monto: number, motivo = '') => ({ tipo: 'salida', monto, motivo, fecha: iso(10, 12) });
    it('avisa con 2 retiros sin motivo en un día', () => {
        const h = retirosSospechosos([caja('a', 10, 0, { movimientos: [mov(5000), mov(7000)] })], O);
        expect(h[0].titulo).toContain('sin motivo');
    });
    it('un retiro sin motivo solo no avisa', () => {
        expect(retirosSospechosos([caja('a', 10, 0, { movimientos: [mov(5000)] })], O)).toHaveLength(0);
    });
    it('detecta retiros chicos que suman mucho (fraccionados)', () => {
        const movs = [mov(20000, 'Gas'), mov(20000, 'Harina'), mov(15000, 'Varios')];
        const h = retirosSospechosos([caja('a', 10, 0, { movimientos: movs })], O);
        expect(h[0].gravedad).toBe('alta');
        expect(h[0].titulo).toContain('$55.000');
    });
    it('retiros normales con motivo no avisan', () => {
        const movs = [mov(20000, 'Gas'), mov(10000, 'Hielo')];
        expect(retirosSospechosos([caja('a', 10, 0, { movimientos: movs })], O)).toHaveLength(0);
    });
});

describe('ventasEnCero y ventasFueraDeHorario', () => {
    it('avisa con 2 ventas en cero del mismo día y persona', () => {
        const vs = [venta('1', 'c', 0), venta('2', 'c', 5000, 10, 11, { items: [] }), venta('3', 'c', 4000)];
        expect(ventasEnCero(vs)).toHaveLength(1);
    });
    it('una sola venta vacía no avisa', () => {
        expect(ventasEnCero([venta('1', 'c', 0)])).toHaveLength(0);
    });
    it('avisa de ventas a la 1 de la madrugada', () => {
        const h = ventasFueraDeHorario([venta('1', 'c', 8000, 10, 1), venta('2', 'c', 3000, 10, 12)], O);
        expect(h).toHaveLength(1);
        expect(h[0].titulo).toContain('1 venta');
    });
    it('en horario normal no avisa', () => {
        expect(ventasFueraDeHorario([venta('1', 'c', 8000, 10, 5), venta('2', 'c', 3000, 10, 21)], O)).toHaveLength(0);
    });
});

describe('revisarCajaYVentas', () => {
    it('no se cae con datos vacíos o malos', () => {
        expect(revisarCajaYVentas(null, undefined)).toEqual([]);
        expect(revisarCajaYVentas([], [])).toEqual([]);
    });
    it('pone lo grave primero', () => {
        const movs = [
            { tipo: 'salida', monto: 20000, motivo: 'Gas', fecha: iso(10, 12) },
            { tipo: 'salida', monto: 20000, motivo: 'Harina', fecha: iso(10, 13) },
            { tipo: 'salida', monto: 15000, motivo: 'Varios', fecha: iso(10, 14) },
        ];
        const h = revisarCajaYVentas([caja('a', 10, 0, { movimientos: movs })], [venta('1', 'a', 5000, 10, 2)], { hoy: '2026-12-20' });
        expect(h[0].gravedad).toBe('alta');
        expect(h.length).toBeGreaterThan(1);
    });
});

describe('catálogo de situaciones', () => {
    it('cada situación "lista" apunta a una regla que existe', () => {
        const reglas = new Set(['faltantes_repetidos', 'retiros_sospechosos', 'ventas_en_cero', 'ventas_fuera_de_horario']);
        for (const s of CATALOGO_SITUACIONES.filter(x => x.estado === 'lista')) {
            expect(s.regla && reglas.has(s.regla)).toBe(true);
        }
    });
    it('los ids no se repiten y el resumen suma', () => {
        const ids = CATALOGO_SITUACIONES.map(s => s.id);
        expect(new Set(ids).size).toBe(ids.length);
        const r = resumenCatalogo();
        expect(r.listas + r.pendientes).toBe(r.total);
    });
    it('incluye lo que enseñó Gonzalo del bolsillo', () => {
        expect(CATALOGO_SITUACIONES.some(s => s.id === 'mano-a-cintura' && s.fuente === 'gonzalo')).toBe(true);
    });
});
