import { describe, expect, it } from 'vitest';
import { conTurno } from './cambiar-turno';

describe('cambiar de turno', () => {
    it('una copia atrasada no reabre la caja ni cambia la plata', () => {
        const abierta = { id: 'c', estado: 'abierta', turno: 'Tarde', montoCierre: 0, updatedAt: '2026-12-30T10:00:00Z' };
        const cerrada = { ...abierta, estado: 'cerrada', fechaCierre: '2026-12-30T18:00:00Z', montoCierre: 50000, updatedAt: '2026-12-30T18:00:00Z' };
        const [r] = conTurno([abierta], [abierta], [cerrada], 'Mañana');
        expect(r).toMatchObject({ estado: 'cerrada', montoCierre: 50000, turno: 'Mañana' });
    });
});
