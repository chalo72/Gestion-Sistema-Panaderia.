/**
 * Pagos rápidos: marcar quién llegó y cuánto se le pagó, sin registrar producto por producto.
 * Cada pago queda como gasto y, si se quiere, sale de una caja de la Bóveda.
 */
import { db } from '@/lib/database';
import { addMovimientoBoveda, type Boveda } from '@/lib/boveda-store';
import { cajasQuePrestan, pagarDesdeCaja } from '@/lib/pagar-desde-caja';
import { generateUUID } from '@/lib/safe-utils';
import { dia } from '@/lib/capital-funcionar';
import type { Gasto, GastoCategoria } from '@/types';

export interface FilaPago {
    clave: string;
    concepto: string;
    monto: number;
    categoria: GastoCategoria;
    proveedorId?: string;
    /** '' = solo anotar, la plata ya se sacó. */
    bovedaId: string;
    /** Caja que completa lo que falte. */
    prestaId?: string;
    personaFamilia?: string;
}

/** Cuánto le falta a cada fila, pagando en orden con los saldos que van quedando. */
export function planPagos(filas: FilaPago[], bovedas: Boveda[]) {
    let saldos = bovedas.map((b) => ({ ...b }));
    return filas.map((f) => {
        const caja = saldos.find((b) => b.id === f.bovedaId);
        if (!caja) return { clave: f.clave, faltante: 0, prestan: [] as Boveda[], listo: true };
        const faltante = Math.max(0, f.monto - caja.saldo);
        const prestan = faltante ? cajasQuePrestan(saldos, caja.id, faltante) : [];
        const presta = prestan.find((b) => b.id === f.prestaId);
        const listo = !faltante || !!presta;
        if (listo) {
            saldos = saldos.map((b) => b.id === caja.id ? { ...b, saldo: b.saldo + faltante - f.monto }
                : b.id === presta?.id && faltante ? { ...b, saldo: b.saldo - faltante } : b);
        }
        return { clave: f.clave, faltante, prestan, listo };
    });
}

/** Lunes de la semana de `hoy` (AAAA-MM-DD). */
export function lunesDe(hoy: string): string {
    const d = new Date(`${hoy}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7));
    return d.toISOString().slice(0, 10);
}

export const deEstaSemana = (fecha: string, hoy: string) => dia(fecha) >= dia(lunesDe(hoy)) && dia(fecha) <= dia(hoy);

export async function guardarPago(f: FilaPago, fecha: string, usuario: { id: string; nombre: string }): Promise<void> {
    const persona = f.personaFamilia?.trim() || undefined;
    const extra = { origen: 'rapido', ...(persona ? { personaFamilia: persona } : {}) };
    if (f.bovedaId) {
        await pagarDesdeCaja({
            bovedaId: f.bovedaId, monto: f.monto, concepto: f.concepto, categoria: f.categoria, proveedorId: f.proveedorId,
            prestaId: f.prestaId, usuarioId: usuario.id, usuarioNombre: usuario.nombre, fecha, personaFamilia: persona, metadata: extra,
        });
        return;
    }
    await db.addGasto({
        id: generateUUID(), descripcion: f.concepto.trim(), monto: Math.round(f.monto), categoria: f.categoria, fecha,
        estado: 'pagado', metodoPago: 'efectivo', proveedorId: f.proveedorId, usuarioId: usuario.id, personaFamilia: persona, metadata: extra,
    });
}

/** Deshace un pago hecho aquí: el gasto queda anulado y la plata vuelve a las cajas. */
export async function anularPago(id: string, usuario: string): Promise<boolean> {
    const g = ((await db.getAllGastos()) as Gasto[]).find((x) => x.id === id) as (Gasto & { bovedaId?: string }) | undefined;
    if (!g || g.estado === 'anulado' || g.metadata?.origen !== 'rapido') return false;
    await db.updateGasto({ ...g, estado: 'anulado' as Gasto['estado'], monto: 0 });
    if (g.bovedaId) {
        addMovimientoBoveda({
            bovedaDestinoId: g.bovedaId, monto: g.monto, motivo: `Reverso gasto anulado: ${g.descripcion}`,
            tipo: 'Ingreso', usuarioResponsable: usuario, metodoPago: 'Efectivo',
        });
        const prestado = Number(g.metadata.prestado) || 0;
        if (prestado > 0 && g.metadata.prestaId) {
            addMovimientoBoveda({
                bovedaOrigenId: g.bovedaId, bovedaDestinoId: String(g.metadata.prestaId), monto: prestado,
                motivo: `Devuelve lo prestado: ${g.descripcion}`, tipo: 'Transferencia', usuarioResponsable: usuario, metodoPago: 'Efectivo',
            });
        }
    }
    return true;
}
