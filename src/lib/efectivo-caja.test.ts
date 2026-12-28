import { describe, expect, it } from 'vitest';
import { efectivoDeCaja, otrosMediosDeCaja } from './efectivo-caja';

const venta = (metodoPago: string, total: number, cajaId = 'c1') => ({ cajaId, metodoPago, total }) as never;
const caja = (extra: object) => ({ id: 'c1', totalVentas: 100000, ...extra }) as never;
const ventas = [venta('efectivo', 50000), venta('nequi', 30000), venta('tarjeta', 15000), venta('credito', 5000), venta('nequi', 9000, 'otra')];

describe('efectivo de la caja', () => {
    it('no cuenta Nequi, tarjeta ni crédito', () => {
        expect(efectivoDeCaja(caja({ totalVentasEfectivo: 50000 }), ventas)).toBe(50000);
    });
    it('corrige una caja que traía Nequi sumado o que llegó de la nube sin el dato', () => {
        expect(efectivoDeCaja(caja({ totalVentasEfectivo: 95000 }), ventas)).toBe(50000);
        expect(efectivoDeCaja(caja({}), ventas)).toBe(50000);
    });
    it('respeta el total escrito a mano y las cajas sin detalle', () => {
        expect(efectivoDeCaja(caja({ totalVentasEfectivo: 80000, ventasManualIngresadas: true }), ventas)).toBe(80000);
        expect(efectivoDeCaja(caja({ totalVentasEfectivo: 70000 }), [])).toBe(70000);
    });
    it('suma aparte lo que entró por otros medios', () => {
        expect(otrosMediosDeCaja(caja({}), ventas)).toBe(45000);
    });
});
