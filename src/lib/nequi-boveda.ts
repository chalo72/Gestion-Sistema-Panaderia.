/**
 * Lo que se vende por Nequi, transferencia o tarjeta no está en el cajón: al cerrar la caja
 * se guarda en la cuenta «Nequi» de la Bóveda. Cuando se retira, se pasa a la Principal.
 */
import { toast } from 'sonner';
import { db } from '@/lib/database';
import { addBoveda, addMovimientoBoveda, getBovedas, getMovimientosBoveda } from '@/lib/boveda-store';
import { claveCaja } from '@/lib/boveda-pos-sync';
import { otrosMediosDeCaja } from '@/lib/efectivo-caja';
import type { CajaSesion, Venta } from '@/types';

export async function guardarNequiEnBoveda(caja: CajaSesion, usuario: string): Promise<number> {
    try {
        const monto = Math.round(otrosMediosDeCaja(caja, (await db.getAllVentas()) as Venta[]) * 100) / 100;
        if (monto <= 0) return 0;
        // El id del turno en el motivo evita guardar dos veces el mismo cierre.
        const motivo = `Nequi/tarjeta · Cierre ${caja.cajaNombre || 'Caja'} [${caja.id.slice(0, 8)}]`;
        if (getMovimientosBoveda().some((m) => m.motivo === motivo)) return 0;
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
