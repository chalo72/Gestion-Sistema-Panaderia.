import { describe, it, expect } from 'vitest';
import { ventaDesdeCuadre } from './finanzas-personales';

describe('ventaDesdeCuadre', () => {
    it('cierre − apertura', () => {
        expect(ventaDesdeCuadre({ montoApertura: 50000, montoCierre: 180000 })).toBe(130000);
    });
    it('descuenta lo que entró por movimientos y suma lo que salió', () => {
        expect(ventaDesdeCuadre({
            montoApertura: 50000, montoCierre: 180000,
            movimientos: [{ tipo: 'entrada', monto: 20000 }, { tipo: 'salida', monto: 5000 }],
        })).toBe(115000);
    });
    it('caja sin plata o con pérdida da 0, no negativo', () => {
        expect(ventaDesdeCuadre({ montoApertura: 50000, montoCierre: 0 })).toBe(0);
        expect(ventaDesdeCuadre({})).toBe(0);
    });
});
