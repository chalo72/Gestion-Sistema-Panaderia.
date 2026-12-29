import { describe, expect, it, vi } from 'vitest';
import { cierreDelMes, porPagar, fijosDeQuincena, quincenaAnterior, rangoQuincena } from './cierre-mes';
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

describe('casos que encontró la revisión', () => {
    const gas = { ...arriendo, id: 'gas', nombre: 'Gas', monto: 90000, categoria: 'Servicios', diaDeCobro: 10 } as CompromisoFijo;
    const nombres = (gastos: never[]) => porPagar({ ...base, compromisos: [gas], gastos }).map((x) => x.nombre);

    it('no da por pagado un fijo por un pedazo de palabra ni por un valor igual de otra cosa', () => {
        expect(nombres([{ id: 'g', monto: 35000, fecha: '2026-12-09', categoria: 'Materia Prima', descripcion: 'Gaseosa Postobon' }] as never[])).toEqual(['Gas']);
        expect(nombres([{ id: 'h', monto: 90000, fecha: '2026-12-09', categoria: 'Materia Prima', proveedorId: 'p1', descripcion: 'Harina' }] as never[])).toEqual(['Gas']);
        expect(nombres([{ id: 'i', monto: 90000, fecha: '2026-12-09', categoria: 'Servicios', descripcion: 'Pipeta' }] as never[])).toEqual([]);
    });

    it('una compra de agua embotellada no es el recibo del agua', () => {
        const agua = { ...gas, id: 'agua', nombre: 'Agua' };
        const gastos = [{ id: 'b', monto: 18000, fecha: '2026-12-09', categoria: 'Otros', proveedorId: 'p1', descripcion: 'Agua cristal 300*24' }];
        expect(porPagar({ ...base, compromisos: [agua], gastos })).toHaveLength(1);
        expect(porPagar({ ...base, compromisos: [agua], gastos: [{ id: 'r', monto: 85000, fecha: '2026-12-09', categoria: 'Servicios', descripcion: 'Recibo agua' }] })).toEqual([]);
    });

    it('aguanta fechas mal escritas', () => {
        const malos = [{ id: 'm', monto: 5, fecha: '2026/12/5x', categoria: 'Otros', estado: 'pendiente' }, { id: 'n', monto: 5, fecha: '', categoria: 'Otros' }];
        expect(porPagar({ ...base, gastos: malos })).toHaveLength(1);
        const r = cierreDelMes({ mes: '2026-12', ventas: new Map([[NaN, 9]]), gastos: malos, pagos: [pago('1', '', 10)] });
        expect([r.gastado, r.ventas, r.sinFecha]).toEqual([0, 0, 2]);
    });

    it('marca como parecida a pagada la deuda con un pago posterior igual', () => {
        const gastos = [{ id: 'g', monto: 50000, fecha: '2026-12-02', estado: 'pendiente', categoria: 'Materia Prima', proveedorId: 'p1' }];
        expect(porPagar({ ...base, gastos, pagos: [pago('1', '2026-12-08', 50000)] })[0].pagadaEl).toBe('2026-12-08');
        expect(porPagar({ ...base, gastos, pagos: [pago('1', '2026-12-01', 50000)] })[0].pagadaEl).toBeUndefined();
    });
});

describe('quincenas', () => {
    it('parte el mes en 1–15 y 16–fin, y sabe cuál fue la anterior', () => {
        expect([rangoQuincena('2026-12', 2), rangoQuincena('2027-02', 2).hasta]).toEqual([{ desde: 16, hasta: 31 }, 28]);
        expect([quincenaAnterior('2027-01', 1), quincenaAnterior('2027-01', 2)]).toEqual([{ mes: '2026-12', q: 2 }, { mes: '2027-01', q: 1 }]);
    });

    it('cada pago cae en la quincena de su fecha', () => {
        const gastos = [
            { id: 'a', monto: 800000, fecha: '2026-12-05', categoria: 'Arriendo' },
            { id: 'b', monto: 90000, fecha: '2026-12-20', categoria: 'Servicios' },
        ];
        const de = (q: 1 | 2) => cierreDelMes({ mes: '2026-12', ventas: new Map(), gastos, pagos: [], desdeDia: rangoQuincena('2026-12', q).desde, hastaDia: rangoQuincena('2026-12', q).hasta }).fijos;
        expect([de(1), de(2)]).toEqual([800000, 90000]);
    });

    it('avisa lo que vence en la segunda quincena aunque falten más de 15 días', () => {
        const lista = porPagar({ ...base, hoy: '2026-12-01', dias: 31, compromisos: [{ ...arriendo, diaDeCobro: 28 }] });
        expect(lista.map((x) => x.fecha)).toContain('2026-12-28');
    });
});

describe('fijosDeQuincena', () => {
    const de = (gastos: never[], desde: number, hasta: number, dia = 28) =>
        fijosDeQuincena({ ...base, gastos, compromisos: [{ ...arriendo, diaDeCobro: dia }], hoy: '2027-01-02', mes: '2026-12', desde, hasta });
    const gasto = (fecha: string) => [{ id: 'g', monto: 800000, fecha, categoria: 'Arriendo' }] as never[];

    it('sigue avisando lo que quedó sin pagar cuando ya cambió el mes', () => {
        expect(de([], 16, 31).falta.map((x) => x.fecha)).toEqual(['2026-12-28']);
    });

    it('no cuenta dos veces un pago tardío de la misma quincena', () => {
        expect(de(gasto('2026-12-14'), 1, 15, 5)).toEqual({ falta: [], enOtra: [] });
        const marcado = fijosDeQuincena({ ...base, gastos: gasto('2026-12-14'), compromisos: [{ ...arriendo, ciclosPagados: ['2026-12'] }], mes: '2026-12', desde: 1, hasta: 15 });
        expect(marcado).toEqual({ falta: [], enOtra: [] });
    });

    it('detecta el pago hecho en la quincena siguiente', () => {
        const r = de(gasto('2026-12-16'), 1, 15, 15);
        expect([r.falta.length, r.enOtra.map((x) => x.monto)]).toEqual([0, [800000]]);
        expect(de(gasto('2026-12-15'), 1, 15, 15)).toEqual({ falta: [], enOtra: [] });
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
        expect(r).toEqual({ ventas: 1000000, diasConVenta: 1, nomina: 200000, fijos: 300000, proveedores: 100000, mejoras: 0, otros: 10000, gastado: 610000, resultado: 390000, casa: 40000, sinFecha: 0 });
    });
});
