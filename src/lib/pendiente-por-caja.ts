/** Lo que falta por pagar, repartido en la caja que lo paga. */
import { porPagar } from '@/lib/cierre-mes';
import { cajaQuePaga, leerCapital, mismoNombre } from '@/lib/capital-funcionar';
import { claveCaja } from '@/lib/boveda-pos-sync';

export function pendientePorCaja(
    datos: Parameters<typeof porPagar>[0],
    bovedas: { id: string; nombre: string }[],
): Map<string, number> {
    const mapa = new Map<string, number>();
    const { filas } = leerCapital();
    for (const x of porPagar(datos)) {
        // Con un pago posterior igual no se suma: ya se avisa aparte.
        if (x.pagadaEl) continue;
        // La caja que se le escogió en «capital para funcionar» manda.
        const clave = claveCaja(filas.find((f) => mismoNombre(f.concepto, x.nombre))?.caja || cajaQuePaga(x.nombre, bovedas));
        const caja = bovedas.find((b) => claveCaja(b.nombre) === clave)
            || bovedas.find((b) => claveCaja(b.nombre) === claveCaja('Principal'));
        if (caja) mapa.set(caja.id, (mapa.get(caja.id) || 0) + x.monto);
    }
    return mapa;
}
