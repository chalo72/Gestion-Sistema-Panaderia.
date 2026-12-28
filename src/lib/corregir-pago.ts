import { db } from '@/lib/database';
import { addMovimientoBoveda } from '@/lib/boveda-store';
import type { Gasto } from '@/types';

export async function corregirPago(gasto: Gasto & { bovedaId?: string }, monto: number, usuario: string): Promise<void> {
    const nuevo = Math.round(monto);
    if (!(nuevo > 0) || nuevo === gasto.monto) return;
    await db.updateGasto({ ...gasto, monto: nuevo });
    if (gasto.bovedaId && gasto.bovedaId !== '__ninguno__') {
        // Se devuelve lo anterior y se vuelve a sacar lo correcto: así borrar el gasto después sigue devolviendo bien.
        addMovimientoBoveda({
            bovedaDestinoId: gasto.bovedaId, monto: gasto.monto, motivo: `Reverso gasto anulado: ${gasto.descripcion}`,
            tipo: 'Ingreso', usuarioResponsable: usuario, metodoPago: 'Efectivo',
        });
        addMovimientoBoveda({
            bovedaOrigenId: gasto.bovedaId, monto: nuevo, motivo: `Gasto: ${gasto.descripcion}`,
            tipo: 'Egreso', usuarioResponsable: usuario, metodoPago: 'Efectivo',
        });
    }
    window.dispatchEvent(new CustomEvent('nexus-realtime-change', { detail: { table: 'gastos' } }));
}
