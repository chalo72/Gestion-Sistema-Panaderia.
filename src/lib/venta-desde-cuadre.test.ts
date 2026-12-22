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

describe('ajustarCajaEnVentaDiaria', () => {
    const FECHA = '2026-12-20';
    const guardar = () => {
        const store: Record<string, string> = {};
        (globalThis as any).localStorage = {
            getItem: (k: string) => (k in store ? store[k] : null),
            setItem: (k: string, v: string) => { store[k] = v; },
            removeItem: (k: string) => { delete store[k]; },
        };
    };
    it('suma sobre otro turno de la misma caja sin pisarlo, y una segunda corrección ajusta la diferencia', async () => {
        guardar();
        const { upsertCajaEnVentaDiaria, ajustarCajaEnVentaDiaria, getVentasDiarias } = await import('./finanzas-personales');
        upsertCajaEnVentaDiaria(FECHA, 'Caja Principal', 300000);          // turno mañana ya anotado
        ajustarCajaEnVentaDiaria(FECHA, 'Caja Principal', 80000);          // turno tarde corregido a 80.000
        expect(getVentasDiarias().find(v => v.fecha === FECHA)?.cajas?.['Caja Principal']).toBe(380000);
        ajustarCajaEnVentaDiaria(FECHA, 'Caja Principal', 180000 - 80000); // se corrige a 180.000
        expect(getVentasDiarias().find(v => v.fecha === FECHA)?.cajas?.['Caja Principal']).toBe(480000);
        ajustarCajaEnVentaDiaria(FECHA, 'Caja Principal', -999999);        // nunca queda negativo
        expect(getVentasDiarias().find(v => v.fecha === FECHA)?.cajas?.['Caja Principal']).toBe(0);
    });
});
