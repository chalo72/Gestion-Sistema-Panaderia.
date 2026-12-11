/**
 * Salud de las conexiones (2026-12-11, pedido de Gonzalo).
 *
 * Por qué existe: la nube estuvo apagada 9 días (proyecto pausado por pago) y las cámaras se
 * desconectaron, y nadie se enteró porque los avisos de fallas de la nube estaban silenciados.
 * Lo del celular dejó de verse en el PC (créditos de trabajadores, cajas) sin ningún aviso.
 *
 * Aquí solo está la decisión ("¿se avisa o no?"); el chequeo y el aviso viven en
 * components/AvisoConexiones.tsx.
 */

export type EstadoConexion = 'ok' | 'caida' | 'no_aplica';

/** Cuántos chequeos seguidos fallidos antes de avisar (evita avisos por un corte de segundos). */
export const FALLOS_PARA_AVISAR = 2;

/** Cada cuánto se revisa (ms). */
export const INTERVALO_CHEQUEO_MS = 60_000;

/**
 * Lee la respuesta de la nube. Un proyecto pausado responde 540/503 o no responde;
 * 401/404 significan que la nube SÍ contesta (la clave o la ruta son otro tema).
 */
export function estadoNubeDesdeRespuesta(status: number | null): EstadoConexion {
  if (status === null) return 'caida';            // no contestó / sin internet / tiempo agotado
  if (status >= 500) return 'caida';              // 540 = proyecto pausado, 503 = fuera de servicio
  return 'ok';
}

/**
 * Lee la respuesta del puente de cámaras (/__dvr?op=info). Ese puente solo existe en la
 * versión local del PC de la panadería: en cualquier otro aparato no aplica.
 */
export function estadoCamarasDesdeRespuesta(status: number | null, cuerpo: unknown): EstadoConexion {
  if (status === null) return 'no_aplica';
  if (status === 404) return 'no_aplica';
  // Sin puente, el servidor devuelve la página de la app (HTML), no el JSON del DVR
  if (typeof cuerpo !== 'object' || cuerpo === null || !('ok' in cuerpo)) return 'no_aplica';
  return (cuerpo as { ok?: unknown }).ok === true ? 'ok' : 'caida';
}

/** Suma o reinicia los fallos seguidos. */
export function contarFallos(previos: number, estado: EstadoConexion): number {
  return estado === 'caida' ? previos + 1 : 0;
}

export function hayQueAvisar(fallosSeguidos: number): boolean {
  return fallosSeguidos >= FALLOS_PARA_AVISAR;
}

export function textoAvisoNube(pendientes: number): string {
  const cola = pendientes > 0 ? ` ${pendientes} cambio${pendientes === 1 ? '' : 's'} esperando.` : '';
  return 'Sin nube: lo de aquí no llega a los otros aparatos. No se pierde, se sube cuando vuelva.' + cola;
}

export const TEXTO_AVISO_CAMARAS =
  'Cámaras desconectadas: el DVR no responde. Revise que esté prendido y con el cable de red.';
