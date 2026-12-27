// Mezcla el borrador del formulario de proveedor con los datos reales (2026-12-27).
// Regla: el borrador solo puede imponer lo que la persona SÍ cambió, y solo si ese dato
// no cambió por otro lado desde entonces. Así nunca devuelve un precio viejo.

export const igual = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/** Campos del proveedor: se toma el del borrador solo si se editó y el real sigue como estaba. */
export function mezclarDatos<T extends object>(real: T, borrador: Partial<T>, base: T | undefined): T {
  const salida = { ...real };
  if (!base) return salida;
  for (const k of Object.keys(real) as (keyof T)[]) {
    if (k in borrador && !igual(borrador[k], base[k]) && igual(real[k], base[k])) salida[k] = borrador[k] as T[keyof T];
  }
  return salida;
}

/**
 * Filas del catálogo. Sin `base` (borradores guardados antes de este arreglo) no se sabe qué
 * se editó, así que las filas que ya existen quedan como están y solo se suman las nuevas.
 */
export function mezclarCatalogo<T extends { uid: string; productoId?: string }>(
  reales: T[], borrador: T[], base: T[] | undefined,
): { items: T[]; descartados: number } {
  const porUid = new Map(borrador.map(i => [i.uid, i] as const));
  const antes = new Map((base ?? []).map(i => [i.uid, i] as const));
  let descartados = 0;

  const items = reales.map(real => {
    const b = porUid.get(real.uid);
    const a = antes.get(real.uid);
    if (!b || !a || igual(b, a)) return real;
    if (igual(real, a)) return b;
    if (!igual(real, b)) descartados++;
    return real;
  });

  const uids = new Set(reales.map(r => r.uid));
  const productos = new Set(reales.map(r => r.productoId).filter(Boolean));
  // Lo que estaba al abrir y ya no está se borró por otro lado: no se revive
  const nuevos = borrador.filter(i => !uids.has(i.uid) && !antes.has(i.uid) && (!i.productoId || !productos.has(i.productoId)));

  return { items: [...items, ...nuevos], descartados };
}
