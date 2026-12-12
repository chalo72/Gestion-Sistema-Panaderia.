/**
 * Unir la lista de categorías de dos copias de la configuración (2026-12-12, pedido de Gonzalo).
 *
 * Antes la configuración viajaba entera y "gana la más nueva": el último aparato en guardar
 * reemplazaba la lista de categorías de todos. Así el Brave del PC, que se quedó con la lista
 * de fábrica mientras la nube estaba apagada, iba a pisar la lista real al volver la nube.
 *
 * Ahora las dos listas se UNEN por nombre:
 * - lo que está en la copia más nueva sigue vivo;
 * - lo que solo está en la otra copia también sigue, salvo que la más nueva lo haya borrado;
 * - una lista que es solo la de fábrica nunca manda: la de verdad queda primero.
 */
import { CATEGORIAS_DEFAULT } from '@/lib/seed-data';
import { normalizarNombreCat, esCategoriaDeReceta } from '@/lib/limpiar-categorias';

type Cat = { nombre: string };
export interface ListaCategorias<T extends Cat = Cat> { categorias?: T[] | null; categoriasBorradas?: string[] | null }

const n = normalizarNombreCat;
const FABRICA = new Set(CATEGORIAS_DEFAULT.map(c => n(c.nombre)));

/** ¿La lista es solo la de fábrica (o está vacía)? Esa no debe reemplazar la del usuario. */
export function esListaDeFabrica(cats: Cat[] | null | undefined): boolean {
  const lista = (cats || []).filter(c => c && c.nombre);
  return lista.length === 0 || lista.every(c => FABRICA.has(n(c.nombre)));
}

/**
 * Une dos listas. `nueva` es la copia guardada más recientemente (su borrado manda);
 * `otra` es la otra copia. Devuelve la lista unida y los nombres borrados.
 */
export function unirCategorias<T extends Cat>(nueva: ListaCategorias<T> | null | undefined, otra: ListaCategorias<T> | null | undefined): { categorias: T[]; categoriasBorradas: string[] } {
  let a: ListaCategorias<T> = nueva || {}, b: ListaCategorias<T> = otra || {};
  // La lista de fábrica no se mezcla con una lista real: no aporta nada (si no, revivirían
  // las de fábrica que Gonzalo ya borró, como Pastelería o Micheladas).
  if (esListaDeFabrica(a.categorias) && !esListaDeFabrica(b.categorias)) [a, b] = [{ ...b }, { categoriasBorradas: a.categoriasBorradas }];
  else if (esListaDeFabrica(b.categorias) && !esListaDeFabrica(a.categorias)) b = { categoriasBorradas: b.categoriasBorradas };

  const limpias = (l: T[] | null | undefined) => (l || []).filter(c => c && c.nombre && !esCategoriaDeReceta(c));
  const borradasNueva = new Set((a.categoriasBorradas || []).map(n));
  const vistas = new Set<string>();
  const categorias: T[] = [];
  for (const c of limpias(a.categorias)) {
    if (vistas.has(n(c.nombre))) continue;
    vistas.add(n(c.nombre)); categorias.push(c);
  }
  for (const c of limpias(b.categorias)) {
    const k = n(c.nombre);
    if (vistas.has(k) || borradasNueva.has(k)) continue;
    vistas.add(k); categorias.push(c);
  }
  const borradas = new Map<string, string>();
  for (const x of [...(a.categoriasBorradas || []), ...(b.categoriasBorradas || [])]) {
    const k = n(x);
    if (k && !vistas.has(k) && !borradas.has(k)) borradas.set(k, x);
  }
  return { categorias, categoriasBorradas: [...borradas.values()] };
}
