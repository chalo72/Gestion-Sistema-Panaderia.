import { beforeEach, describe, expect, it, vi } from 'vitest';
import { declararDigital, simularDigital } from './digital-dia';
import { cajasCerradas, montoDelDia } from './atrasado';
import { syncArqueoCajasABoveda } from './boveda-pos-sync';
import { getBovedas } from './boveda-store';

vi.mock('@/lib/database', () => ({ db: {} }));
const { ventasPorDia } = await import('./utilidad');

const guardado: Record<string, string> = {};
vi.stubGlobal('localStorage', { getItem: (k: string) => guardado[k] ?? null, setItem: (k: string, v: string) => { guardado[k] = v; }, removeItem: (k: string) => { delete guardado[k]; } });

describe('otro turno de una caja que ya cerró', () => {
    beforeEach(() => { Object.keys(guardado).forEach((k) => delete guardado[k]); });

    it('entra completo a la Bóveda y una sola vez', () => {
        declararDigital('2026-12-20|principal', 'cierre', 300000);
        expect(simularDigital('2026-12-20|principal|aparte', 'arqueo', 200000, 'Tarde-Noche')).toBe(200000);
        expect(declararDigital('2026-12-20|principal|aparte', 'arqueo', 200000, 'Tarde-Noche')).toBe(200000);
        expect(declararDigital('2026-12-20|principal|aparte', 'arqueo', 200000, 'Tarde-Noche')).toBe(0);
    });

    it('se suma en las ventas encima del cierre', () => {
        const diarias = [{ fecha: '2026-12-20', total: 300000 }, { fecha: '2026-12-20', total: 200000, aparte: true }];
        const caja = { estado: 'cerrada', cajaNombre: 'Caja Principal', totalVentas: 300000, fechaApertura: '2026-12-20T13:00:00Z', fechaCierre: '2026-12-20T18:00:00Z' };
        expect([...ventasPorDia([caja], diarias).values()]).toEqual([500000]);
    });

    it('el Nequi de una segunda caja también entra, una vez', () => {
        const base = { fecha: '2026-12-20', turno: 'Mañana', usuario: 'x', aparte: true };
        const nequi = () => getBovedas().filter((b) => b.nombre === 'Nequi').reduce((s, b) => s + b.saldo, 0);
        syncArqueoCajasABoveda({ ...base, cajas: { Principal: 100000 }, nequi: 50000 });
        syncArqueoCajasABoveda({ ...base, cajas: { Helados: 40000 }, nequi: 30000 });
        syncArqueoCajasABoveda({ ...base, cajas: { Helados: 40000 }, nequi: 30000 });
        expect(nequi()).toBe(80000);
    });

    it('en Gestión de Control va encima de los tiquetes o del cuadre', () => {
        expect(montoDelDia({ pos: 0, cuadre: 300000, manual: 250000, aparte: 200000 })).toBe(500000);
        expect(montoDelDia({ pos: 100000, cuadre: 300000, manual: 0, aparte: 0 })).toBe(100000);
    });

    it('junta lo ya cerrado por caja', () => {
        const c = { estado: 'cerrada', cajaNombre: 'Caja Principal', totalVentas: 100000 };
        const mapa = cajasCerradas([c, c, { ...c, estado: 'abierta' }], '2026-12-20', { clave: () => 'principal', dia: () => '2026-12-20', cuadre: () => 0 });
        expect(mapa.get('principal')?.monto).toBe(200000);
    });
});
