/**
 * Lo que de verdad entró en billetes a una caja. Nequi, tarjeta, transferencia, crédito y
 * descuento de nómina son ventas, pero no están en el cajón.
 */
import type { CajaSesion, MetodoPago, Venta } from '@/types';

export const esEfectivo = (metodo?: MetodoPago | string) => !metodo || metodo === 'efectivo';

const suma = (ventas: Venta[]) => ventas.reduce((s, v) => s + (Number(v.total) || 0), 0);

/** Ventas de la caja que entraron por Nequi, tarjeta o transferencia (sin fiado ni nómina). */
export function otrosMediosDeCaja(caja: CajaSesion, ventas: Venta[] = []): number {
    return suma(ventas.filter((v) =>
        v.cajaId === caja.id && !esEfectivo(v.metodoPago) && v.metodoPago !== 'credito' && v.metodoPago !== 'descuento_nomina'));
}

export function efectivoDeCaja(caja: CajaSesion, ventas: Venta[] = []): number {
    const guardado = caja.totalVentasEfectivo ?? caja.totalVentas ?? 0;
    // Si se escribió el total a mano, ese es el dato; no se le resta nada.
    if ((caja as { ventasManualIngresadas?: boolean }).ventasManualIngresadas) return guardado;
    const noEfectivo = suma(ventas.filter((v) => v.cajaId === caja.id && !esEfectivo(v.metodoPago)));
    if (!noEfectivo) return guardado;
    // El guardado puede venir viejo (con Nequi sumado) o faltar en otro equipo: se toma el menor.
    return Math.max(0, Math.min(guardado, Math.round(((caja.totalVentas ?? 0) - noEfectivo) * 100) / 100));
}
