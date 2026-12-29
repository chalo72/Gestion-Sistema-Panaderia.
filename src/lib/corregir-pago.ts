import { db } from '@/lib/database';
import { addMovimientoBoveda, getMovimientosBoveda } from '@/lib/boveda-store';
import type { Gasto } from '@/types';

/** Devuelve si la bóveda se ajustó. */
export async function corregirPago(gasto: Gasto & { bovedaId?: string }, monto: number, usuario: string): Promise<boolean> {
    const nuevo = Math.round(monto);
    if (!(nuevo > 0) || nuevo === gasto.monto) return false;
    await db.updateGasto({ ...gasto, monto: nuevo });
    // Solo se mueve plata si consta que este gasto la sacó: si no, se inventaría saldo.
    const cuantos = (tipo: string, motivo: string) => getMovimientosBoveda().filter((m) => m.tipo === tipo && m.motivo === motivo
        && (m.bovedaOrigenId === gasto.bovedaId || m.bovedaDestinoId === gasto.bovedaId) && Math.abs(m.monto - gasto.monto) < 1).length;
    const salio = !!gasto.bovedaId
        && cuantos('Egreso', `Gasto: ${gasto.descripcion}`) > cuantos('Ingreso', `Reverso gasto anulado: ${gasto.descripcion}`);
    if (salio) {
        // Se devuelve lo anterior y se vuelve a sacar lo correcto: así borrar el gasto después sigue devolviendo bien.
        const devuelto = addMovimientoBoveda({
            bovedaDestinoId: gasto.bovedaId, monto: gasto.monto, motivo: `Reverso gasto anulado: ${gasto.descripcion}`,
            tipo: 'Ingreso', usuarioResponsable: usuario, metodoPago: 'Efectivo',
        });
        const sacado = addMovimientoBoveda({
            bovedaOrigenId: gasto.bovedaId, monto: nuevo, motivo: `Gasto: ${gasto.descripcion}`,
            tipo: 'Egreso', usuarioResponsable: usuario, metodoPago: 'Efectivo',
        });
        const ids = gasto.metadata?.movimientos as string[] | undefined;
        if (ids) await db.updateGasto({ ...gasto, monto: nuevo, metadata: { ...gasto.metadata, movimientos: [...ids, devuelto.id, sacado.id] } });
    }
    window.dispatchEvent(new CustomEvent('nexus-realtime-change', { detail: { table: 'gastos' } }));
    return salio;
}
