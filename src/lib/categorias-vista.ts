// Una sola regla para mostrar categorías en Productos, editor del proveedor y punto de venta (2026-12-27).
// Solo ordena y compara: nunca crea, borra ni cambia categorías.
import { esCategoriaDeReceta, normalizarNombreCat } from '@/lib/limpiar-categorias';

type Cat = { nombre: string; tipo?: string };

/** Las categorías del usuario: sin recetas coladas, sin repetidas (tildes/mayúsculas) y alfabéticas. */
export function categoriasOrdenadas<T extends Cat>(categorias: T[] | undefined): T[] {
  const vistas = new Set<string>();
  return (categorias || [])
    .filter(c => {
      const k = normalizarNombreCat(c.nombre);
      if (!k || esCategoriaDeReceta(c) || vistas.has(k)) return false;
      vistas.add(k);
      return true;
    })
    .sort((a, b) => a.nombre.localeCompare(b.nombre, 'es', { sensitivity: 'base' }));
}

export const esCategoriaDeInsumo = (c: Cat) => c.tipo === 'insumo' || /^(ins[: ]|insumos?\b)/.test(normalizarNombreCat(c.nombre));

/** El nombre tal como está en la lista, o undefined si no está. */
export function nombreEnLista(nombre: string | undefined, lista: string[]): string | undefined {
  const k = normalizarNombreCat(nombre || '');
  return k ? lista.find(n => normalizarNombreCat(n) === k) : undefined;
}
