/**
 * Cuando lo que debe es más que el sueldo (2027-01-01, pedido de Gonzalo): se cobra solo
 * hasta donde alcanza el sueldo y lo que falta queda anotado para la otra quincena,
 * diciendo de dónde sale. Nada se da por pagado sin haberse cobrado.
 */

const MARCA = 'Faltó:';

export interface CobroPedido { monto: number; creditoId?: string }

/**
 * Reparte el sueldo entre los cobros. Primero los que no tienen deuda anotada (cobro adicional,
 * anticipos), después los créditos en el orden recibido. Devuelve cuánto se cobra y cuánto falta.
 */
export function repartirSueldo<T extends CobroPedido>(sueldo: number, cobros: T[]): (T & { faltante: number })[] {
  let queda = Math.max(0, Math.round(sueldo));
  const cobrado = new Map<T, number>();
  for (const c of [...cobros.filter(x => !x.creditoId), ...cobros.filter(x => x.creditoId)]) {
    const monto = Math.min(queda, Math.max(0, c.monto));
    cobrado.set(c, monto);
    queda -= monto;
  }
  return cobros.map(c => ({ ...c, monto: cobrado.get(c)!, faltante: Math.max(0, c.monto - cobrado.get(c)!) }));
}

/** Nota del movimiento: guarda cuánto faltó y en qué quincena (viaja con los pagos a la nube). */
export const notaFaltante = (faltante: number, quincena: string): string => `${MARCA}${Math.round(faltante)}|${quincena}`;

/** Lo que quedó sin cobrar en el último cobro de este crédito (0 si el último cobro fue completo). */
export function faltanteAnterior(pagos: unknown): { monto: number; quincena: string } {
  const lista = (Array.isArray(pagos) ? pagos : []) as { monto?: number; nota?: string }[];
  const ultimo = [...lista].reverse().find(p => String(p?.nota || '').startsWith(MARCA) || Number(p?.monto) > 0);
  const nota = String(ultimo?.nota || '');
  if (!nota.startsWith(MARCA)) return { monto: 0, quincena: '' };
  const [monto, quincena = ''] = nota.slice(MARCA.length).split('|');
  return { monto: Number(monto) || 0, quincena };
}

/** La nota del movimiento en palabras, para mostrarla en pantalla. */
export function textoNota(nota?: string): string {
  if (!nota?.startsWith(MARCA)) return nota ?? '';
  const [monto, quincena = ''] = nota.slice(MARCA.length).split('|');
  return `No alcanzó el sueldo: faltaron $${(Number(monto) || 0).toLocaleString('es-CO')} de la ${quincena}`;
}
