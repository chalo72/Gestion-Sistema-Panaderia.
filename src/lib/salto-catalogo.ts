// Salto desde la Búsqueda rápida al producto en Proveedores / Productos (2026-12-27).
// El pedido queda guardado aquí porque la página de destino todavía puede no estar montada.
import { useEffect, useRef } from 'react';

export interface Salto {
  productoId: string;
  nombre: string;
  /** Sin proveedor se edita en Productos. */
  proveedorId?: string;
  /** Lo que estaba escrito en la búsqueda, para volver igual. */
  termino: string;
}

export type DestinoSalto = 'proveedores' | 'productos';
export const EVENTO_SALTO = 'dp-salto-catalogo';

let pendiente: Salto | null = null;

export const destinoDeSalto = (s: Salto): DestinoSalto => (s.proveedorId ? 'proveedores' : 'productos');

export function pedirSalto(s: Salto) {
  pendiente = s;
  window.dispatchEvent(new CustomEvent<Salto>(EVENTO_SALTO, { detail: s }));
}

/** Entrega el pedido UNA sola vez, y solo a la página que le corresponde. */
export function tomarSalto(vista: DestinoSalto): Salto | null {
  if (!pendiente || destinoDeSalto(pendiente) !== vista) return null;
  const s = pendiente;
  pendiente = null;
  return s;
}

export function useSaltoCatalogo(vista: DestinoSalto, aplicar: (s: Salto) => void) {
  const ref = useRef(aplicar);
  ref.current = aplicar;
  useEffect(() => {
    const revisar = () => { const s = tomarSalto(vista); if (s) ref.current(s); };
    revisar();
    window.addEventListener(EVENTO_SALTO, revisar);
    return () => window.removeEventListener(EVENTO_SALTO, revisar);
  }, [vista]);
}
