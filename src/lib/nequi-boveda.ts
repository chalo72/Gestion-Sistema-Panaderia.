/**
 * Lo que se vende por Nequi, transferencia o tarjeta no está en el cajón: al cerrar la caja
 * se guarda en la cuenta «Nequi» de la Bóveda. Cuando se retira, se pasa a la Principal.
 */
import { toast } from 'sonner';
import { db } from '@/lib/database';
import { addBoveda, addMovimientoBoveda, getBovedas, getMovimientosBoveda } from '@/lib/boveda-store';
import { claveCaja, digitalGuardado, PREFIJO_ARQUEO, PREFIJO_CIERRE_DIGITAL } from '@/lib/boveda-pos-sync';
import { diaDeLaCaja, hoyLocal } from '@/lib/fecha-local';
import { otrosMediosDeCaja } from '@/lib/efectivo-caja';
import type { CajaSesion, Venta } from '@/types';

export async function guardarNequiEnBoveda(caja: CajaSesion, usuario: string): Promise<number> {
    try {
        const vendido = otrosMediosDeCaja(caja, (await db.getAllVentas()) as Venta[]);
        if (vendido <= 0) return 0;
        // El id del turno en el motivo evita guardar dos veces el mismo cierre.
        const turno = `[${caja.id.slice(0, 8)}]`;
        if (getMovimientosBoveda().some((m) => m.motivo.includes(turno))) return 0;
        const fecha = diaDeLaCaja(caja) || hoyLocal();
        // Si ya se anotó en Ventas del día, solo entra lo que falte.
        const yaEnArqueo = Math.max(0, digitalGuardado(PREFIJO_ARQUEO, fecha) - digitalGuardado(PREFIJO_CIERRE_DIGITAL, fecha));
        const monto = Math.round(Math.max(0, vendido - yaEnArqueo) * 100) / 100;
        if (monto <= 0) return 0;
        const motivo = `${PREFIJO_CIERRE_DIGITAL} ${caja.cajaNombre || 'Caja'} (${fecha}) ${turno}`;
        const cuenta =
            getBovedas().find((b) => claveCaja(b.nombre) === claveCaja('Nequi')) ||
            addBoveda({ nombre: 'Nequi', tipo: 'Banco' });
        addMovimientoBoveda({
            bovedaDestinoId: cuenta.id,
            monto,
            motivo,
            tipo: 'Ingreso',
            usuarioResponsable: usuario,
            metodoPago: 'Nequi',
        });
        return monto;
    } catch (e) {
        // El cierre ya quedó guardado; solo falta esta anotación.
        console.error('No se guardó lo de Nequi en la bóveda', e);
        toast.error('La caja se cerró, pero lo de Nequi no se guardó en Bóveda. Anótelo con «Cuadrar todas».');
        return 0;
    }
}
