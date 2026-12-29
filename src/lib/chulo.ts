/**
 * «Chulito»: marcar un fijo como pagado deja el gasto anotado (para que las cuentas lo resten);
 * quitarlo anula ese gasto. La marca queda en el historial del compromiso.
 */
import type { CompromisoFijo, GastoCategoria } from '@/types';

export interface Chulo { compromisoId: string; nombre: string; monto: number; vence: string; ciclo: string; gastoId: string }

export function leerChulos(compromisos: CompromisoFijo[]): Chulo[] {
    return compromisos.flatMap((c) => (c.historialPagos || []).flatMap((h) => {
        const [marca, vence, ciclo, gastoId] = (h.nota || '').split('|');
        return marca === 'chulo' && gastoId ? [{ compromisoId: c.id, nombre: c.nombre, monto: h.monto, vence, ciclo, gastoId }] : [];
    }));
}

/** El gasto cae en la quincena en que vence: hoy si es esa misma, si no el día del vencimiento. */
export function fechaDelChulo(vence: string, hoy: string): string {
    const quincena = (f: string) => `${f.slice(0, 7)}-${Number(f.slice(8, 10)) <= 15 ? 1 : 2}`;
    return quincena(vence) === quincena(hoy) ? hoy : vence;
}

/** Todo lo que se paga con chulito es un fijo: así cuenta como arriendo y servicios. */
export const categoriaDelChulo = (c: CompromisoFijo): GastoCategoria =>
    (c.categoria === 'Arriendo' || c.categoria === 'Familia' ? c.categoria : 'Servicios') as GastoCategoria;

export function conChulo(c: CompromisoFijo, p: { ciclo: string; vence: string; gastoId: string; hoy: string }): Partial<CompromisoFijo> {
    return {
        ciclosPagados: [...new Set([...(c.ciclosPagados || []), p.ciclo])],
        historialPagos: [...(c.historialPagos || []), { fecha: p.hoy, monto: Number(c.monto) || 0, nota: `chulo|${p.vence}|${p.ciclo}|${p.gastoId}` }].slice(-48),
    };
}

export function sinChulo(c: CompromisoFijo, gastoId: string): Partial<CompromisoFijo> {
    const quitado = leerChulos([c]).find((x) => x.gastoId === gastoId);
    return {
        ciclosPagados: (c.ciclosPagados || []).filter((k) => k !== quitado?.ciclo),
        historialPagos: (c.historialPagos || []).filter((h) => !(h.nota || '').endsWith(`|${gastoId}`)),
    };
}
