/**
 * Lo que se vende por Nequi, transferencia o tarjeta no está en el cajón: al cerrar la caja
 * se guarda en la cuenta «Nequi» de la Bóveda. Cuando se retira, se pasa a la Principal.
 */
import { toast } from 'sonner';
import { db } from '@/lib/database';
import { addBoveda, addMovimientoBoveda, getBovedas } from '@/lib/boveda-store';
import { claveCaja } from '@/lib/boveda-pos-sync';
import { declararDigital } from '@/lib/digital-dia';
import { diaDeLaCaja, hoyLocal } from '@/lib/fecha-local';
import { otrosMediosDeCaja } from '@/lib/efectivo-caja';
import type { CajaSesion, Venta } from '@/types';

export async function guardarNequiEnBoveda(caja: CajaSesion, usuario: string): Promise<number> {
    try {
        const vendido = otrosMediosDeCaja(caja, (await db.getAllVentas()) as Venta[]);
        if (vendido <= 0) return 0;
        const fecha = diaDeLaCaja(caja) || hoyLocal();
        // Solo entra lo que ese día no se haya anotado ya en «Ventas del día».
        const monto = declararDigital(fecha, 'cierre', vendido, caja.id);
        if (monto <= 0) return 0;
        const motivo = `Nequi/tarjeta · Cierre ${caja.cajaNombre || 'Caja'} (${fecha})`;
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
