/**
 * Pagar desde una caja de la Bóveda en un solo paso: anota el gasto y descuenta la plata.
 * Si la caja no alcanza, otra le completa (Principal y Helados nunca prestan — regla de Gonzalo).
 */
import { db } from '@/lib/database';
import { addMovimientoBoveda, getBovedas, type Boveda } from '@/lib/boveda-store';
import { claveCaja } from '@/lib/boveda-pos-sync';
import { generateUUID } from '@/lib/safe-utils';
import { hoyLocal } from '@/lib/fecha-local';
import type { GastoCategoria } from '@/types';

const NO_PRESTAN = ['Principal', 'Helados'].map(claveCaja);

/** Cajas que pueden completar un pago de `pagadoraId` cuando le falta `faltante`. */
export const cajasQuePrestan = (bovedas: Boveda[], pagadoraId: string, faltante: number): Boveda[] =>
    bovedas.filter(
        (b) => b.id !== pagadoraId && b.saldo >= faltante && !NO_PRESTAN.includes(claveCaja(b.nombre)),
    );

export interface PagoDesdeCaja {
    bovedaId: string;
    monto: number;
    concepto: string;
    categoria: GastoCategoria;
    proveedorId?: string;
    /** Caja que completa lo que falte. */
    prestaId?: string;
    usuarioId: string;
    usuarioNombre: string;
    /** AAAA-MM-DD; si no, hoy. */
    fecha?: string;
    personaFamilia?: string;
    metadata?: Record<string, unknown>;
}

export async function pagarDesdeCaja(p: PagoDesdeCaja): Promise<{ prestado: number }> {
    const monto = Math.round(Number(p.monto) || 0);
    const concepto = p.concepto.trim();
    if (monto <= 0) throw new Error('Escriba cuánto va a pagar');
    if (!concepto) throw new Error('Escriba qué está pagando');

    const bovedas = getBovedas();
    const caja = bovedas.find((b) => b.id === p.bovedaId);
    if (!caja) throw new Error('Escoja la caja que paga');

    const prestado = Math.max(0, monto - caja.saldo);
    let presta: Boveda | undefined;
    if (prestado > 0) {
        presta = cajasQuePrestan(bovedas, caja.id, prestado).find((b) => b.id === p.prestaId);
        if (!presta) throw new Error(`A ${caja.nombre} le falta plata: escoja qué caja completa`);
    }

    // Primero el gasto: si no se puede guardar, no se mueve plata.
    const gasto = {
        id: generateUUID(),
        descripcion: concepto,
        monto,
        categoria: p.categoria,
        fecha: p.fecha || hoyLocal(),
        personaFamilia: p.personaFamilia,
        metadata: p.metadata,
        estado: 'pagado' as const,
        metodoPago: caja.tipo === 'Banco' ? 'transferencia' as const : 'efectivo' as const,
        proveedorId: p.proveedorId || undefined,
        usuarioId: p.usuarioId,
        bovedaId: caja.id,
    };
    await db.addGasto(gasto);
    const movimientos: string[] = [];

    if (presta) {
        movimientos.push(addMovimientoBoveda({
            bovedaOrigenId: presta.id,
            bovedaDestinoId: caja.id,
            monto: prestado,
            motivo: `${presta.nombre} completa a ${caja.nombre}: ${concepto}`,
            tipo: 'Transferencia',
            usuarioResponsable: p.usuarioNombre,
            metodoPago: 'Efectivo',
        }).id);
    }
    // El motivo "Gasto: …" es el que se busca para devolver la plata si se borra el gasto.
    movimientos.push(addMovimientoBoveda({
        bovedaOrigenId: caja.id,
        monto,
        motivo: `Gasto: ${concepto}`,
        tipo: 'Egreso',
        usuarioResponsable: p.usuarioNombre,
        metodoPago: 'Efectivo',
    }).id);
    // Con estos números se devuelve exactamente lo que salió, y solo en el aparato donde salió.
    if (p.metadata) await db.updateGasto({ ...gasto, metadata: { ...p.metadata, movimientos } });

    window.dispatchEvent(new CustomEvent('nexus-realtime-change', { detail: { table: 'gastos' } }));
    return { prestado };
}
