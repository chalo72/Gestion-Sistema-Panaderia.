import { describe, expect, it, vi } from 'vitest';
vi.mock('@/lib/database', () => ({ db: {} }));
import { porCajaBoveda } from './boveda-periodo';
import type { MovimientoBoveda } from './boveda-store';

const mov = (tipo: MovimientoBoveda['tipo'], monto: number, extra: Partial<MovimientoBoveda>): MovimientoBoveda =>
    ({ id: `${tipo}${monto}`, tipo, monto, motivo: '', fecha: new Date(2026, 11, 29, 20).toISOString(), usuarioResponsable: 'x', ...extra });

describe('acumulado por caja en la Bóveda', () => {
    it('suma entradas, salidas y préstamos; ignora ajustes, otros días y lo anulado', () => {
        const r = porCajaBoveda([
            mov('Ingreso', 1000, { bovedaDestinoId: 'p' }),
            mov('Egreso', 300, { bovedaOrigenId: 'p' }),
            mov('Transferencia', 100, { bovedaOrigenId: 'h', bovedaDestinoId: 'p' }),
            mov('Egreso', 50, { bovedaOrigenId: 'p' }),
            mov('Ingreso', 50, { bovedaDestinoId: 'p', motivo: 'Reverso gasto anulado: queso' }),
            mov('Ingreso', 999, { bovedaDestinoId: 'p', metodoPago: 'Ajuste' }),
            mov('Ingreso', 999, { bovedaDestinoId: 'p', fecha: new Date(2026, 11, 20).toISOString() }),
        ], '2026-12-29', '2026-12-29');
        expect(r.get('p')).toEqual({ entro: 1100, salio: 300 });
        expect(r.get('h')).toEqual({ entro: 0, salio: 100 });
    });

    it('devolución de nómina y pago corregido que luego se deshace', () => {
        const hoy = (l: MovimientoBoveda[]) => porCajaBoveda(l, '2026-12-29', '2026-12-29').get('p');
        expect(hoy([
            mov('Egreso', 500, { bovedaOrigenId: 'p' }),
            mov('Ingreso', 200, { bovedaDestinoId: 'p', motivo: 'Devolución nómina Ana' }),
        ])).toEqual({ entro: 0, salio: 300 });
        expect(hoy([
            mov('Egreso', 100, { bovedaOrigenId: 'p' }),
            mov('Ingreso', 100, { bovedaDestinoId: 'p', motivo: 'Reverso: queso' }),
            mov('Egreso', 150, { bovedaOrigenId: 'p' }),
            mov('Ingreso', 150, { bovedaDestinoId: 'p', motivo: 'Reverso gasto anulado: queso' }),
            mov('Egreso', 100, { bovedaOrigenId: 'p', motivo: 'Reverso gasto anulado: queso' }),
            mov('Ingreso', 100, { bovedaDestinoId: 'p', motivo: 'Reverso gasto anulado: queso' }),
        ])).toEqual({ entro: 0, salio: 0 });
    });
});
