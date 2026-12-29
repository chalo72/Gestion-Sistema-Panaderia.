import { describe, expect, it, vi } from 'vitest';
import { cuadrar, cuentaFicha, salidoDeMas, salidoEnQuincena, unaVez, ventaPorDia } from './ficha-negocio';

vi.mock('@/lib/database', () => ({ db: {} }));

describe('ficha del negocio', () => {
    it('un arriendo mensual recién pagado no parece gasto de más', () => {
        const gastos = [{ id: 'a', monto: 2000000, fecha: '2026-12-16', categoria: 'Arriendo', estado: 'pagado', descripcion: 'Arriendo' }] as never[];
        expect(salidoEnQuincena({ nomina: 1000000, otros: 2000000 }, 1000000, gastos, '2026-12-29')).toBe(4000000);
    });

    it('dice cuánto hay que vender por día y cuánto queda', () => {
        expect(cuentaFicha({ costo: 3000000, promedioDia: 300000, pct: 20, confiable: true }))
            .toEqual({ necesitaDia: 200000, ventaQuincena: 4500000, queda: 1500000, ahorro: 300000, libre: 1200000, diferenciaDia: 100000 });
    });

    it('no propone ahorrar con datos incompletos ni con pérdida', () => {
        expect(cuentaFicha({ costo: 3000000, promedioDia: 300000, pct: 20, confiable: false }).ahorro).toBe(0);
        expect(cuentaFicha({ costo: 6000000, promedioDia: 300000, pct: 20, confiable: true }).ahorro).toBe(0);
    });

    it('cuenta los días sin venta, lo que salió de más y cada nombre una vez', () => {
        expect(ventaPorDia([{ venta: 300000 }, { venta: null }, { venta: 300000 }])).toBe(200000);
        expect([salidoDeMas(4500000, 4000000), salidoDeMas(4000000, 4000000)]).toEqual([500000, 0]);
        const p = [{ nombre: 'Postobón', compartido: true }, { nombre: 'postobon', compartido: true }, { nombre: 'Pan', compartido: false }, { nombre: 'Pan', compartido: false }];
        expect(unaVez(p).map((x) => x.nombre)).toEqual(['Postobón', 'Pan', 'Pan']);
    });

    it('muestra la diferencia para que la lista sume el total', () => {
        expect(cuadrar([{ nombre: 'Luz', monto: 100000 }], 250000, 'Otros')).toEqual([{ nombre: 'Luz', monto: 100000 }, { nombre: 'Otros', monto: 150000 }]);
        expect(cuadrar([], 0, 'Otros')).toEqual([]);
    });
});
