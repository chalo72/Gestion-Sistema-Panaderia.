/** Acceso directo al registro de un cierre atrasado, con la fecha y el turno ya puestos. */
const CLAVE = 'dp_atrasado';
export interface Atrasado { fecha?: string; turno?: 'Mañana' | 'Tarde-Noche' | 'Día Completo' }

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

export const olvidarAtrasado = () => sessionStorage.removeItem(CLAVE);
