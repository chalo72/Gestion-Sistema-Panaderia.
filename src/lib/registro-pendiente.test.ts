import { describe, expect, it, vi } from 'vitest';
import { registroPendiente } from './registro-pendiente';

vi.mock('@/lib/database', () => ({ db: {} }));

const caja = (d: number, turno: string, estado = 'cerrada', hora = turno === 'Mañana' ? 7 : 15, totalVentas = 100000) =>
    ({ estado, turno, fechaApertura: `2026-12-${String(d).padStart(2, '0')}T${String(hora).padStart(2, '0')}:00:00`, cajaNombre: 'Principal', totalVentas });
const completos = (dias: number[]) => dias.flatMap((d) => [caja(d, 'Mañana'), caja(d, 'Tarde')]);
const ver = (cajas: ReturnType<typeof caja>[], sinAbrir: string[] = []) =>
    registroPendiente(cajas, [], '2026-12-20', sinAbrir, new Date('2026-12-20T12:00:00').getTime()).map((p) => `${p.fecha.slice(8)} ${p.tipo}`);

describe('registro pendiente', () => {
    const semana = [13, 14, 15, 16, 17, 18, 19];

    it('no avisa si todo está anotado, ni antes del primer registro, ni sin datos', () => {
        expect(ver(completos(semana))).toEqual([]);
        expect(ver(completos([18, 19]))).toEqual([]);
        expect(ver([])).toEqual([]);
    });

    it('avisa el día que falta y el turno que falta', () => {
        expect(ver([...completos([13, 14, 15, 16, 19]), caja(18, 'Mañana')])).toEqual(['18 turno', '17 dia']);
        expect(ver([...completos([13, 14, 15, 16, 19]), caja(18, 'Mañana')], ['2026-12-17'])).toEqual(['18 turno']);
    });

    it('una venta del día completo cubre los dos turnos', () => {
        const p = registroPendiente(completos([13, 14, 15, 16, 17, 18]), [{ fecha: '2026-12-19', turno: 'Día Completo', total: 100 }], '2026-12-20');
        expect(p).toEqual([]);
    });

    it('avisa la caja que quedó abierta y no la cuenta además como día perdido', () => {
        expect(ver([...completos([13, 14, 15, 16, 17, 18]), caja(19, 'Mañana', 'abierta')])).toEqual(['19 abierta']);
    });

    it('una caja cerrada en $0 no cuenta como venta', () => {
        const cero = [caja(19, 'Mañana', 'cerrada', 7, 0), caja(19, 'Tarde', 'cerrada', 15, 0)];
        expect(ver([...completos([13, 14, 15, 16, 17, 18]), ...cero])).toEqual(['19 dia']);
    });

    it('decide el turno por la hora si la etiqueta «Mañana» quedó heredada', () => {
        const heredada = [caja(19, 'Mañana'), caja(19, 'Mañana', 'cerrada', 18)];
        expect(ver([...completos([13, 14, 15, 16, 17, 18]), ...heredada])).toEqual([]);
    });

    it('si de costumbre hay un solo turno, no pide el otro', () => {
        expect(ver(semana.map((d) => caja(d, 'Mañana')))).toEqual([]);
    });
});
