import { describe, expect, it, vi } from 'vitest';
import { cierreDelMes, porPagar } from './cierre-mes';
import { dia, type Pago } from './capital-funcionar';
import type { CompromisoFijo } from '@/types';

vi.mock('@/lib/database', () => ({ db: {} }));

const pago = (id: string, fecha: string, monto: number): Pago =>
    ({ id, origen: 'gasto', proveedorId: 'p1', monto, fecha, estado: 'pagado', editable: false });
const arriendo = { id: 'a', nombre: 'Arriendo', monto: 800000, categoria: 'Arriendo', diaDeCobro: 5, activo: true } as CompromisoFijo;
const base = { gastos: [], pagos: [], proveedores: [{ id: 'p1', nombre: 'Postobón' }], compromisos: [], trabajadores: [], hoy: '2026-12-10' };

describe('porPagar', () => {
    it('muestra la compra pendiente y el arriendo vencido', () => {
        const lista = porPagar({
            ...base, compromisos: [arriendo],
            gastos: [{ id: 'g', monto: 50000, fecha: '2026-12-02', estado: 'pendiente', categoria: 'Materia Prima', proveedorId: 'p1' }],
        });
        expect(lista.map((x) => [x.tipo, x.nombre, x.fecha])).toEqual([['deuda', 'Postobón', '2026-12-02'], ['fijo', 'Arriendo', '2026-12-05']]);
    });

    it('no cobra lo que ya está pagado o marcado', () => {
        expect(porPagar({ ...base, compromisos: [{ ...arriendo, ciclosPagados: ['2026-12'] }] })).toEqual([]);
        const conGasto = porPagar({ ...base, compromisos: [arriendo], gastos: [{ id: 'g', monto: 800000, fecha: '2026-12-06', categoria: 'Arriendo' }] });
        expect(conGasto).toEqual([]);
    });

    it('calcula cuándo suele cobrar un proveedor con 3 pagos o más', () => {
        const pagos = [pago('1', '2026-11-23', 100000), pago('2', '2026-11-30', 200000), pago('3', '2026-12-07', 300000)];
        expect(porPagar({ ...base, pagos })).toEqual([{ id: 'p1', tipo: 'costumbre', nombre: 'Postobón', monto: 200000, fecha: '2026-12-14' }]);
        expect(porPagar({ ...base, pagos: pagos.slice(1) })).toEqual([]);
    });
});

describe('cierreDelMes', () => {
    it('separa el mes en partes sin contar dos veces', () => {
        const r = cierreDelMes({
            mes: '2026-12',
            ventas: new Map([[dia('2026-12-01'), 1000000], [dia('2026-12-20'), 500000], [dia('2026-11-30'), 9]]),
            gastos: [
                { id: 'n', monto: 200000, fecha: '2026-12-03', categoria: 'nomina' },
                { id: 'a', monto: 300000, fecha: '2026-12-05', categoria: 'Arriendo', estado: 'pagado' },
                { id: 'f', monto: 40000, fecha: '2026-12-05', categoria: 'Familia', estado: 'pagado' },
                { id: 'o', monto: 10000, fecha: '2026-12-06', categoria: 'Otros', estado: 'pagado' },
                { id: 'x', monto: 999, fecha: '2026-12-06', categoria: 'Otros', estado: 'pendiente' },
            ],
            pagos: [pago('1', '2026-12-07', 100000)],
            hastaDia: 15,
        });
        expect(r).toEqual({ ventas: 1000000, diasConVenta: 1, nomina: 200000, fijos: 300000, proveedores: 100000, otros: 10000, gastado: 610000, resultado: 390000, casa: 40000 });
    });
});
