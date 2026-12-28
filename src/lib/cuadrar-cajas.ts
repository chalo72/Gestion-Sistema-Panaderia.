/**
 * Cuadrar todas las cajas de la Bóveda de una vez: se escribe lo que hay en cada una y la
 * diferencia queda anotada. No crea gastos: así no se duplican los que ya se hayan anotado.
 */
import { addMovimientoBoveda, getBovedas, type Boveda } from '@/lib/boveda-store';

export const MOTIVO_FALTA = 'Salidas sin anotar (cuadre de cajas)';
export const MOTIVO_SOBRA = 'Sobrante (cuadre de cajas)';

export interface Diferencia {
    boveda: Boveda;
    /** Real menos sistema: negativo = salió plata sin anotar. */
    diferencia: number;
}

/** `contado`: bovedaId → plata real. Las cajas que no vengan no se tocan. */
export function calcularCuadre(bovedas: Boveda[], contado: Record<string, number>) {
    const diferencias: Diferencia[] = [];
    for (const boveda of bovedas) {
        const real = contado[boveda.id];
        if (!Number.isFinite(real) || real < 0) continue;
        const diferencia = Math.round((real - boveda.saldo) * 100) / 100;
        if (diferencia !== 0) diferencias.push({ boveda, diferencia });
    }
    const falta = diferencias.reduce((s, d) => s + Math.max(0, -d.diferencia), 0);
    const sobra = diferencias.reduce((s, d) => s + Math.max(0, d.diferencia), 0);
    return { diferencias, falta, sobra };
}

export function cuadrarCajas(contado: Record<string, number>, usuarioNombre: string) {
    // Se calcula contra el saldo guardado en este momento, no contra el de la pantalla.
    const cuadre = calcularCuadre(getBovedas(), contado);
    for (const { boveda, diferencia } of cuadre.diferencias) {
        const sobra = diferencia > 0;
        addMovimientoBoveda({
            ...(sobra ? { bovedaDestinoId: boveda.id } : { bovedaOrigenId: boveda.id }),
            monto: Math.abs(diferencia),
            motivo: sobra ? MOTIVO_SOBRA : MOTIVO_FALTA,
            tipo: sobra ? 'Ingreso' : 'Egreso',
            usuarioResponsable: usuarioNombre,
            metodoPago: 'Ajuste',
        });
    }
    return cuadre;
}
