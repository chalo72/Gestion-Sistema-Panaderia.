/** Lo que entró y salió de cada caja de la Bóveda en un periodo. */
import type { MovimientoBoveda } from '@/lib/boveda-store';
import { fechaLocal } from '@/lib/historial-cajas';

export interface MovimientoCaja { entro: number; salio: number }

/**
 * Cuenta por el día en que se registró el movimiento (hora local).
 * Los ajustes de saldo no son plata que entró ni salió. Un «reverso» resta de lo que se había contado.
 */
export function porCajaBoveda(movimientos: MovimientoBoveda[], desde: string, hasta: string): Map<string, MovimientoCaja> {
    const mapa = new Map<string, MovimientoCaja>();
    const sumar = (id: string | undefined, campo: keyof MovimientoCaja, monto: number) => {
        if (!id) return;
        const caja = mapa.get(id) || { entro: 0, salio: 0 };
        caja[campo] += monto;
        mapa.set(id, caja);
    };
    for (const m of movimientos) {
        const f = fechaLocal(new Date(m.fecha));
        if (f < desde || f > hasta || m.metodoPago === 'Ajuste') continue;
        const monto = Number(m.monto) || 0;
       
        // Un Egreso nunca es devolución: deshacer una corrección vuelve a sacar la plata.
        const reverso = m.tipo !== 'Egreso' && /^(Reverso|Devuelve|Devolución nómina)/.test(m.motivo || '');
        if (m.tipo !== 'Egreso') sumar(m.bovedaDestinoId, reverso ? 'salio' : 'entro', reverso ? -monto : monto);
        if (m.tipo !== 'Ingreso') sumar(m.bovedaOrigenId, reverso ? 'entro' : 'salio', reverso ? -monto : monto);
    }
    return mapa;
}
