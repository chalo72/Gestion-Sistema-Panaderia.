import { describe, expect, it, vi } from 'vitest';
import { conChulo, fechaDelChulo, leerChulos, sinChulo } from './chulo';
import type { CompromisoFijo } from '@/types';

vi.mock('@/lib/database', () => ({ db: {} }));
const { fijosDeQuincena, cierreDelMes, porPagar } = await import('./cierre-mes');

const banco = { id: 'b', nombre: 'Banco Agrario', monto: 500000, categoria: 'Otros', diaDeCobro: 20, frecuencia: 'mensual', activo: true } as unknown as CompromisoFijo;
const base = { pagos: [], proveedores: [], trabajadores: [], hoy: '2026-12-29', mes: '2026-12', desde: 16, hasta: 31 };

describe('chulito', () => {
    it('marcado: deja de faltar y se resta una sola vez', () => {
        const antes = fijosDeQuincena({ ...base, gastos: [], compromisos: [banco] });
        const x = antes.falta[0];
        const fecha = fechaDelChulo(x.fecha, base.hoy);
        const marcado = { ...banco, ...conChulo(banco, { ciclo: x.ciclo!, vence: x.fecha, gastoId: 'g1', hoy: base.hoy }) };
        const gastos = [{ id: 'g1', descripcion: 'Banco Agrario', monto: 500000, fecha, categoria: 'Servicios', estado: 'pagado' }];
        const r = fijosDeQuincena({ ...base, gastos, compromisos: [marcado] });
        expect([r.falta.length, r.enOtra.length]).toEqual([0, 0]);
        expect(cierreDelMes({ mes: '2026-12', ventas: new Map(), gastos, pagos: [], desdeDia: 16, hastaDia: 31 }).fijos).toBe(500000);
        expect(leerChulos([marcado])).toHaveLength(1);
    });

    it('desmarcado: vuelve a faltar, y un chulito de otro mes no paga este', () => {
        const marcado = { ...banco, ...conChulo(banco, { ciclo: 'x', vence: '2026-11-20', gastoId: 'g0', hoy: '2026-11-20' }) };
        const gastos = [{ id: 'g0', descripcion: 'Banco Agrario', monto: 500000, fecha: '2026-12-16', categoria: 'Servicios', estado: 'pagado' }];
        expect(fijosDeQuincena({ ...base, gastos, compromisos: [marcado] }).falta).toHaveLength(1);
        expect(sinChulo(marcado, 'g0').historialPagos).toEqual([]);
    });

    it('un arriendo pagado a mano 11 días tarde no sigue por pagar', () => {
        const arriendo = { ...banco, id: 'a', nombre: 'Arriendo', categoria: 'Arriendo', diaDeCobro: 1 } as unknown as CompromisoFijo;
        const gastos = [{ id: 'm', descripcion: 'Arriendo', monto: 500000, fecha: '2026-12-12', categoria: 'Arriendo', estado: 'pagado' }];
        const l = porPagar({ ...base, gastos, compromisos: [arriendo] });
        expect(l.filter((x) => x.fecha === '2026-12-01')).toEqual([]);
    });
});

