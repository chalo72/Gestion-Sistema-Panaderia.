/**
 * Días de reemplazo (2026-12-01, pedido de Gonzalo): el ayudante a veces hace de panadero
 * (no vino el panadero). Ese día se le paga con otro valor (ej. $35.000) que REEMPLAZA su
 * día normal (ej. $20.000), no se suma encima: en la quincena entra solo la diferencia
 * ($15.000) y el día cuenta como que sí vino.
 *
 * Se guarda en este aparato y en la nube (respaldo compartido) para anotarlo el mismo día.
 */
export const CLAVE_REEMPLAZOS = 'dulce_nomina_dias_reemplazo';
export const RESPALDO_REEMPLAZOS = 'nomina_dias_reemplazo_data';
export const EVENTO_REEMPLAZOS = 'dulce-reemplazos-cambiados';

export interface DiaReemplazo {
  id: string;
  trabajadorId: string;
  fecha: string;      // YYYY-MM-DD
  valorDia: number;   // lo que se paga ESE día (reemplaza el valor normal)
  motivo: string;     // ej. «hizo de panadero»
  creado: string;
}

export function leerReemplazos(): DiaReemplazo[] {
  try {
    const v = JSON.parse(localStorage.getItem(CLAVE_REEMPLAZOS) || '[]');
    return Array.isArray(v) ? v.filter(esReemplazoValido) : [];
  } catch { return []; }
}

export function guardarReemplazosLocal(lista: DiaReemplazo[]): void {
  try { localStorage.setItem(CLAVE_REEMPLAZOS, JSON.stringify(lista)); } catch { /* lleno */ }
  try { window.dispatchEvent(new CustomEvent(EVENTO_REEMPLAZOS)); } catch { /* sin ventana */ }
}

export function esReemplazoValido(r: unknown): r is DiaReemplazo {
  const o = r as DiaReemplazo;
  return !!o && typeof o.id === 'string' && typeof o.trabajadorId === 'string'
    && /^\d{4}-\d{2}-\d{2}$/.test(String(o.fecha)) && Number(o.valorDia) > 0;
}

/** Los reemplazos de una persona dentro de la quincena (un solo registro por día: manda el último). */
export function reemplazosDeQuincena(lista: DiaReemplazo[], trabajadorId: string, inicio: string, fin: string): DiaReemplazo[] {
  const porDia = new Map<string, DiaReemplazo>();
  for (const r of lista) {
    if (r.trabajadorId !== trabajadorId || r.fecha < inicio || r.fecha > fin) continue;
    const prev = porDia.get(r.fecha);
    if (!prev || String(r.creado) >= String(prev.creado)) porDia.set(r.fecha, r);
  }
  return [...porDia.values()].sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/** Lo que se suma a la quincena: valor del día de reemplazo − valor del día normal (nunca negativo). */
export function diferenciaReemplazo(valorDiaReemplazo: number, valorDiaNormal: number): number {
  return Math.max(0, Math.round((Number(valorDiaReemplazo) || 0) - (Number(valorDiaNormal) || 0)));
}

export function totalReemplazos(reemplazos: DiaReemplazo[], valorDiaNormal: number): number {
  return reemplazos.reduce((s, r) => s + diferenciaReemplazo(r.valorDia, valorDiaNormal), 0);
}
