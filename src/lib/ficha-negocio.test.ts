import { describe, expect, it } from 'vitest';
import { cuadrar, cuentaFicha } from './ficha-negocio';

describe('ficha del negocio', () => {
    it('dice cuánto hay que vender por día y cuánto queda', () => {
        expect(cuentaFicha({ costo: 3000000, promedioDia: 300000, pct: 20, confiable: true }))
            .toEqual({ necesitaDia: 200000, ventaQuincena: 4500000, queda: 1500000, ahorro: 300000, libre: 1200000, diferenciaDia: 100000 });
    });

    it('no propone ahorrar con datos incompletos ni con pérdida', () => {
        expect(cuentaFicha({ costo: 3000000, promedioDia: 300000, pct: 20, confiable: false }).ahorro).toBe(0);
        expect(cuentaFicha({ costo: 6000000, promedioDia: 300000, pct: 20, confiable: true }).ahorro).toBe(0);
    });

    it('muestra la diferencia para que la lista sume el total', () => {
        expect(cuadrar([{ nombre: 'Luz', monto: 100000 }], 250000, 'Otros')).toEqual([{ nombre: 'Luz', monto: 100000 }, { nombre: 'Otros', monto: 150000 }]);
        expect(cuadrar([], 0, 'Otros')).toEqual([]);
    });
});
