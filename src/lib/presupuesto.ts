/**
 * Los presupuestos (lo que se piensa gastar) frente a lo que de verdad se pagó en su semana,
 * quincena o mes. De aquí salen «Necesito», «Por pagar» y el estado de cada proveedor.
 */
import { dia, type Pago } from '@/lib/capital-funcionar';
import { resolverProveedorPresupuesto, type ProvMin } from '@/lib/presupuesto-catalogo';

export interface Presupuesto {
    id: string;
    proveedor: string;
    proveedorId?: string;
    monto: number;
    montoBaja?: number;
    frecuencia?: string;
    diaPago?: string;
    /** Periodo que se marcó a mano como comprado. */
    compradoEn?: string;
}

export function leerPresupuestos(): Presupuesto[] {
    try {
        const l = JSON.parse(localStorage.getItem('dp_compras_minimas') || '[]');
        // Un renglón dañado no debe tumbar «Por pagar» ni «Necesito».
        return Array.isArray(l) ? l.filter((x) => x && typeof x.proveedor === 'string') : [];
    } catch {
        return [];
    }
}

export const enTemporadaBaja = (): boolean => localStorage.getItem('dp_temporada_baja') === 'true';

export const limiteDe = (p: Presupuesto, baja: boolean): number =>
    Number(baja && p.montoBaja !== undefined ? p.montoBaja : p.monto) || 0;

const POR_QUINCENA: Record<string, number> = { Semanal: 2, Quincenal: 1, Mensual: 0.5 };
export const quincenaDe = (p: Presupuesto, baja: boolean): number =>
    Math.round(limiteDe(p, baja) * (POR_QUINCENA[p.frecuencia || ''] ?? 0.5));

const aDia = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10);

export interface Periodo { desde: number; hasta: number; clave: string }

/** La semana (lunes a domingo), quincena o mes de un día. */
export function periodoDe(frecuencia: string | undefined, hoy: number): Periodo {
    const f = new Date(hoy * 86400000);
    const [a, m, d] = [f.getUTCFullYear(), f.getUTCMonth(), f.getUTCDate()];
    const inicioMes = Date.UTC(a, m, 1) / 86400000;
    const finMes = Date.UTC(a, m + 1, 0) / 86400000;
    let desde = inicioMes;
    let hasta = finMes;
    if (frecuencia === 'Semanal') {
        desde = hoy - ((f.getUTCDay() + 6) % 7);
        hasta = desde + 6;
    } else if (frecuencia === 'Quincenal') {
        if (d <= 15) hasta = inicioMes + 14;
        else desde = inicioMes + 15;
    }
    return { desde, hasta, clave: `${frecuencia || 'Mensual'}:${aDia(desde)}` };
}

export const proveedorDe = (p: Presupuesto, proveedores: ProvMin[]) =>
    resolverProveedorPresupuesto(p.proveedor, proveedores, p.proveedorId);

export interface EstadoPresupuesto {
    limite: number;
    pagado: number;
    estado: 'pendiente' | 'parcial' | 'pagado' | 'pasado';
    periodo: Periodo;
}

const ORDEN: Record<string, number> = { Semanal: 0, Quincenal: 1, Mensual: 2 };

/**
 * Cuánto de lo pagado al proveedor le corresponde a este renglón. Cada peso se usa una sola vez:
 * primero los renglones semanales, luego quincenales y mensuales; lo que sobre queda en el último.
 */
function loQueLeToca(
    p: Presupuesto, id: string, periodo: Periodo, pagos: Pago[], proveedores: ProvMin[], baja: boolean, todos: Presupuesto[],
): number {
    const hermanos = todos
        .filter((x) => proveedorDe(x, proveedores)?.id === id)
        .sort((a, b) => (ORDEN[a.frecuencia || ''] ?? 2) - (ORDEN[b.frecuencia || ''] ?? 2));
    const libres = pagos.filter((x) => x.proveedorId === id).map((x) => ({ d: dia(x.fecha), queda: x.monto }));
    const tomar = (per: Periodo, tope: number) => {
        let lleva = 0;
        for (const x of libres) {
            if (x.d < per.desde || x.d > per.hasta) continue;
            const parte = Math.min(x.queda, tope - lleva);
            x.queda -= parte;
            lleva += parte;
        }
        return lleva;
    };
    const arranque = periodoDe('Mensual', periodo.desde).desde - 7;
    let mio = 0;
    for (const [i, h] of hermanos.entries()) {
        for (let d = arranque; d <= periodo.hasta;) {
            const per = periodoDe(h.frecuencia, d);
            const lleva = tomar(per, limiteDe(h, baja));
            if (h.id === p.id && per.clave === periodo.clave) {
                mio = lleva + (i === hermanos.length - 1 ? tomar(per, Infinity) : 0);
            }
            d = per.hasta + 1;
        }
    }
    return mio;
}

export function estadoPresupuesto(
    p: Presupuesto,
    pagos: Pago[],
    proveedores: ProvMin[],
    hoy: string,
    baja: boolean,
    /** La lista completa: dos renglones del mismo proveedor no pueden usar el mismo pago. */
    todos: Presupuesto[] = [p],
): EstadoPresupuesto {
    const periodo = periodoDe(p.frecuencia, dia(hoy));
    const id = proveedorDe(p, proveedores)?.id;
    const limite = limiteDe(p, baja);
    const pagado = id ? loQueLeToca(p, id, periodo, pagos, proveedores, baja, todos) : 0;
    const marcado = p.compradoEn === periodo.clave;
    // Un 10 % de diferencia es la factura de siempre, no pasarse.
    const estado = pagado > limite * 1.1 ? 'pasado'
        : marcado || (pagado > 0 && pagado >= limite * 0.9) ? 'pagado'
            : pagado > 0 ? 'parcial' : 'pendiente';
    return { limite, pagado, estado, periodo };
}

const DIAS = ['domingo', 'lunes', 'martes', 'miercoles', 'jueves', 'viernes', 'sabado'];
const numeroDeDia = (nombre?: string) =>
    DIAS.indexOf((nombre || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase());
const primero = (desde: number, semana: number) => desde + ((semana - new Date(desde * 86400000).getUTCDay() + 7) % 7);

/** Los pagos que vienen según el día de «Llega pedido / pago» de cada presupuesto. */
export function proximosPagos(
    presupuestos: Presupuesto[],
    pagos: Pago[],
    proveedores: ProvMin[],
    hoy: string,
    baja: boolean,
    hasta: number,
): { id: string; proveedorId?: string; nombre: string; monto: number; fecha: string; periodo: Periodo }[] {
    const ahora = dia(hoy);
    return presupuestos.flatMap((p) => {
        const semana = numeroDeDia(p.diaPago);
        const e = estadoPresupuesto(p, pagos, proveedores, hoy, baja, presupuestos);
        if (semana < 0 || !e.limite) return [];
        const proveedorId = proveedorDe(p, proveedores)?.id;
        const fila = (fecha: number, monto: number) =>
            ({ id: `${p.id}-${aDia(fecha)}`, proveedorId, nombre: p.proveedor, monto, fecha: aDia(fecha), periodo: periodoDe(p.frecuencia, fecha) });
        const falta = e.estado === 'pendiente' || e.estado === 'parcial' ? e.limite - e.pagado : 0;
        const siguiente = primero(e.periodo.hasta + 1, semana);
        if (p.frecuencia === 'Semanal') {
            return [
                ...(falta ? [fila(primero(e.periodo.desde, semana), falta)] : []),
                ...(siguiente <= hasta ? [fila(siguiente, e.limite)] : []),
            ];
        }
        // Quincenal o mensual: un ciclo después del último pago; sin pagos, el próximo día que toque.
        const ultimo = Math.max(...pagos.filter((x) => x.proveedorId === proveedorId).map((x) => dia(x.fecha)).filter((d) => d <= ahora), -Infinity);
        const ciclo = p.frecuencia === 'Quincenal' ? 14 : 28;
        let toca = !falta ? siguiente
            : Number.isFinite(ultimo) && ultimo + ciclo >= ahora ? primero(ultimo + ciclo - 3, semana) : primero(ahora, semana);
        if (falta && toca < ahora) toca = primero(ahora, semana);
        return toca <= hasta ? [fila(toca, falta || e.limite)] : [];
    });
}
