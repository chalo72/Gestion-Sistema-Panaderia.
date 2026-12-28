import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/database', () => ({
    db: { getBackup: () => Promise.resolve(null), saveBackup: () => Promise.resolve() },
}));

import { getBovedas, getMovimientosBoveda } from './boveda-store';
import { syncCierreCajaABoveda } from './boveda-pos-sync';
import { cuadrarCajas, MOTIVO_FALTA, MOTIVO_SOBRA } from './cuadrar-cajas';

const id = (nombre: string) => getBovedas().find((b) => b.nombre === nombre)!.id;
const saldo = (nombre: string) => getBovedas().find((b) => b.nombre === nombre)!.saldo;

describe('cuadrar todas las cajas', () => {
    beforeEach(() => {
        localStorage.clear();
        for (const [nombreCaja, monto] of [['Helados', 100000], ['Mecatos', 50000], ['Juegos', 30000]] as const)
            syncCierreCajaABoveda({ nombreCaja, monto, motivo: 'cierre', usuario: 'Prueba' });
    });

    it('deja cada caja en lo contado y anota falta y sobrante por separado', () => {
        const r = cuadrarCajas({ [id('Helados')]: 60000, [id('Mecatos')]: 55000 }, 'Prueba');
        expect([saldo('Helados'), saldo('Mecatos'), saldo('Juegos')]).toEqual([60000, 55000, 30000]);
        expect([r.falta, r.sobra]).toEqual([40000, 5000]);
        expect(getMovimientosBoveda().filter((m) => m.motivo === MOTIVO_FALTA)).toHaveLength(1);
        expect(getMovimientosBoveda().filter((m) => m.motivo === MOTIVO_SOBRA)).toHaveLength(1);
    });

    it('cero deja la caja vacía; la que no se contó o ya cuadra no se toca', () => {
        const antes = getMovimientosBoveda().length;
        cuadrarCajas({ [id('Helados')]: 0, [id('Mecatos')]: 50000 }, 'Prueba');
        expect([saldo('Helados'), saldo('Mecatos'), saldo('Juegos')]).toEqual([0, 50000, 30000]);
        expect(getMovimientosBoveda()).toHaveLength(antes + 1);
    });
});
