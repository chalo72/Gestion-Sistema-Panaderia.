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

export const olvidarAtrasado = () => sessionStorage.removeItem(CLAVE);
