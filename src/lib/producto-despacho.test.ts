import { describe, it, expect } from 'vitest';
import {
    PRODUCCION_PROPIA, precioConGanancia, preciosProductoDespacho, problemasProductoDespacho,
    descuentoMayoristaPct, textoEmpaque, redondear50, type DatosProductoDespacho,
} from './producto-despacho';

const base: DatosProductoDespacho = {
    nombre: 'Mantequilla x7', proveedorId: PRODUCCION_PROPIA, categoria: 'Panes', unidadesPaquete: 7,
    costo: 2000, modoPrecio: 'manual', precioPublico: 3500, precioMayor: 2800,
    gananciaPublicoPct: 75, gananciaTiendaPct: 40, comisionVendedorPct: 20,
};
const cats = ['Panes', 'Galletas'];

describe('producto desde el despacho', () => {
    it('precio con % de ganancia sobre el costo, redondeado a $50', () => {
        expect(precioConGanancia(2000, 75)).toBe(3500);
        expect(precioConGanancia(1230, 40)).toBe(1700); // 1722 → 1700
        expect(precioConGanancia(0, 50)).toBe(0);
        expect(redondear50(1775)).toBe(1800);
    });
    it('modo porcentaje calcula los dos precios', () => {
        expect(preciosProductoDespacho({ ...base, modoPrecio: 'porcentaje' })).toEqual({ publico: 3500, mayor: 2800 });
    });
    it('sin problemas cuando todo está bien', () => {
        expect(problemasProductoDespacho(base, cats, ['Roscón'])).toEqual([]);
    });
    it('no deja categoría inventada, nombre repetido ni mayor > público', () => {
        const p = problemasProductoDespacho({ ...base, categoria: 'Nueva', precioMayor: 4000 }, cats, ['mantequilla x7']);
        expect(p.join(' ')).toMatch(/categoría/);
        expect(p.join(' ')).toMatch(/Ya existe/);
        expect(p.join(' ')).toMatch(/más alto/);
    });
    it('porcentaje sin costo pide el costo', () => {
        expect(problemasProductoDespacho({ ...base, modoPrecio: 'porcentaje', costo: 0 }, cats, []).join(' ')).toMatch(/costo/);
    });
    it('descuento y empaque', () => {
        expect(descuentoMayoristaPct(3500, 2800)).toBe(20);
        expect(textoEmpaque(7)).toBe('Paquete x7');
        expect(textoEmpaque(1)).toBe('Individual');
        expect(textoEmpaque(undefined)).toBe('Individual');
    });
});
