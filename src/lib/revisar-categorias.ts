// Señala productos que parecen estar en la categoría equivocada (2026-12-27).
// Solo sugiere: aprende de cómo ya están ordenados los demás; el cambio lo hace la persona.
import { categoriasOrdenadas, esCategoriaDeInsumo, nombreEnLista } from '@/lib/categorias-vista';
import { normalizarNombreCat } from '@/lib/limpiar-categorias';
import type { Categoria, Producto } from '@/types';

export interface Sospecha {
  producto: Producto;
  motivo: string;
  sugerida?: string;
}

// Primeras palabras que no dicen nada sobre la categoría
const GENERICAS = new Set(['pan', 'los', 'las', 'con', 'sin', 'mini', 'super', 'gran', 'caja', 'bolsa', 'paquete', 'combo']);

export function familiaDe(nombre: string): string {
  const palabra = normalizarNombreCat(nombre).split(/[^a-z0-9ñ]+/).find(p => p.length >= 3 && !GENERICAS.has(p) && !/^\d/.test(p)) || '';
  return palabra.replace(/s$/, ''); // "yupis" y "yupi" son la misma marca
}

/** Identifica "este producto en esta categoría ya lo di por bueno". */
export const claveRevisado = (p: Producto) => `${p.id}|${normalizarNombreCat(p.categoria)}`;

export function revisarCategorias(productos: Producto[], categorias: Categoria[], revisados: Set<string> = new Set()): Sospecha[] {
  const lista = categoriasOrdenadas(categorias);
  if (lista.length === 0) return [];
  const nombres = lista.map(c => c.nombre);
  const esInsumo = new Map(lista.map(c => [c.nombre, esCategoriaDeInsumo(c)]));

  const familias = new Map<string, Producto[]>();
  for (const p of productos) {
    const f = familiaDe(p.nombre);
    if (f) familias.set(f, [...(familias.get(f) || []), p]);
  }

  /** Categoría donde está la gran mayoría (3 o más y al menos 75 %) de los parecidos. */
  const mayoria = (p: Producto) => {
    const otros = (familias.get(familiaDe(p.nombre)) || [])
      .filter(o => o.id !== p.id && (o.tipo === 'ingrediente') === (p.tipo === 'ingrediente'));
    const cuenta = new Map<string, number>();
    for (const o of otros) {
      const c = nombreEnLista(o.categoria, nombres);
      if (c) cuenta.set(c, (cuenta.get(c) || 0) + 1);
    }
    const [mejor, n] = [...cuenta].sort((a, b) => b[1] - a[1])[0] || [undefined, 0];
    return mejor && n >= 3 && n / otros.length >= 0.75 ? { categoria: mejor, n, total: otros.length } : undefined;
  };

  const salida: Sospecha[] = [];
  for (const producto of productos) {
    if (revisados.has(claveRevisado(producto))) continue;
    const actual = nombreEnLista(producto.categoria, nombres);
    const m = mayoria(producto);
    const venta = producto.tipo !== 'ingrediente' && Number(producto.precioVenta) > 0;

    if (!actual) {
      salida.push({ producto, sugerida: m?.categoria, motivo: producto.categoria ? `"${producto.categoria}" ya no está en tus categorías` : 'No tiene categoría' });
    } else if (venta && esInsumo.get(actual)) {
      salida.push({ producto, sugerida: m && !esInsumo.get(m.categoria) ? m.categoria : undefined, motivo: 'Se vende, pero está en una categoría de insumos' });
    } else if (producto.tipo === 'ingrediente' && !esInsumo.get(actual)) {
      salida.push({ producto, sugerida: m && esInsumo.get(m.categoria) ? m.categoria : undefined, motivo: 'Es un insumo, pero está en una categoría de venta' });
    } else if (m && m.categoria !== actual) {
      salida.push({ producto, sugerida: m.categoria, motivo: `${m.n} de ${m.total} parecidos están en "${m.categoria}"` });
    }
  }
  return salida.sort((a, b) => a.producto.nombre.localeCompare(b.producto.nombre, 'es'));
}
