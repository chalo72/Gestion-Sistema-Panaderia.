/**
 * Días con otro cargo (2026-12-01, pedido de Gonzalo): el ayudante a veces hace de panadero
 * (no vino el panadero). Ese día se le paga su día normal y APARTE se le suma el monto que
 * Gonzalo anota (ej. $35.000 completos). El día cuenta como que sí vino.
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
  valorDia: number;   // monto que se SUMA ese día, aparte de su día normal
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

/**
 * Lo que se suma a la quincena por ese día: el monto COMPLETO que anotó Gonzalo
 * (2026-12-01: "le pagamos su día normal y aparte le sumamos los 35.000").
 */
export function montoQueSeSuma(monto: number): number {
  return Math.max(0, Math.round(Number(monto) || 0));
}

export function totalReemplazos(reemplazos: DiaReemplazo[]): number {
  return reemplazos.reduce((s, r) => s + montoQueSeSuma(r.valorDia), 0);
}
