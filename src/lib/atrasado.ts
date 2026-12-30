/** Acceso directo al registro de un cierre atrasado, con la fecha y el turno ya puestos. */
const CLAVE = 'dp_atrasado';
export interface Atrasado { fecha?: string; turno?: 'Mañana' | 'Tarde-Noche' | 'Día Completo'; /** id de un cierre ya anotado que se va a corregir */ corregir?: string }

export function irARegistrarAtrasado(pedido: Atrasado = {}): void {
    sessionStorage.setItem(CLAVE, JSON.stringify(pedido));
    window.dispatchEvent(new CustomEvent('navigateView', { detail: 'modo-ayudante' }));
}

export function leerAtrasado(): Atrasado | null {
    try { return JSON.parse(sessionStorage.getItem(CLAVE) || 'null'); } catch { return null; }
}

/** ¿Ninguna de estas cajas está ya anotada ese día? «Caja Principal» y «Principal» son la misma. */
export function sinCajasRepetidas(nuevas: string[], anotadas: (Record<string, number> | undefined)[], clave: (s: string) => string): boolean {
    const nuevasClave = new Set(nuevas.map(clave));
    return nuevas.length > 0 && anotadas.every((c) => !!c && !Object.entries(c).some(([k, m]) => Number(m) > 0 && nuevasClave.has(clave(k))));
}

interface CajaDelDia { estado?: string; deletedAt?: string; cajaNombre?: string; totalVentas?: number; totalCreditos?: number; montoApertura?: number; montoCierre?: number; fechaApertura?: string; fechaCierre?: string }

/** Lo que las cajas cerradas de un día ya anotaron, sumado por caja. */
export function cajasCerradas(
    sesiones: CajaDelDia[], fecha: string,
    p: { clave: (s: string) => string; dia: (c: CajaDelDia) => string; cuadre: (c: CajaDelDia) => number },
): Map<string, { nombre: string; monto: number }> {
    const mapa = new Map<string, { nombre: string; monto: number }>();
    for (const c of sesiones) {
        if (c.estado !== 'cerrada' || c.deletedAt || p.dia(c) !== fecha) continue;
        const monto = Math.max((Number(c.totalVentas) || 0) - (Number(c.totalCreditos) || 0), p.cuadre(c));
        if (monto <= 0) continue;
        const nombre = c.cajaNombre || 'Principal';
        const clave = p.clave(nombre);
        mapa.set(clave, { nombre, monto: (mapa.get(clave)?.monto || 0) + monto });
    }
    return mapa;
}

/** La venta de un día: tiquetes; si no, el cuadre; si no, lo anotado. El turno aparte va encima. */
export function montoDelDia(d: { pos: number; cuadre: number; manual: number; aparte: number }): number {
    return (d.pos > 0 ? d.pos : d.cuadre > 0 ? d.cuadre : d.manual) + d.aparte;
}

export const olvidarAtrasado = () => sessionStorage.removeItem(CLAVE);
