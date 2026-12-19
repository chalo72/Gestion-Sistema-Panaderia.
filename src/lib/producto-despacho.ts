/**
 * Producto nuevo creado desde el Despacho (2026-12-18, pedido de Gonzalo).
 *
 * Se escoge proveedor (o "Producción propia"), una categoría que YA existe (nunca se crean
 * categorías por código), el empaque (individual o paquete de N panes), el costo y los precios:
 * escritos a mano o calculados con % de ganancia sobre el costo (markup:
 * precio = costo × (1 + %/100), la misma regla de usePriceControl). También el % del vendedor.
 */

export const PRODUCCION_PROPIA = '__produccion_propia__';

export type ModoPrecio = 'manual' | 'porcentaje';

export interface DatosProductoDespacho {
    nombre: string;
    proveedorId: string;          // PRODUCCION_PROPIA o id de un proveedor
    categoria: string;            // debe estar en la lista de categorías existentes
    unidadesPaquete: number;      // 1 = individual; 7, 10… = paquete
    costo: number;                // costo de UNA unidad de venta (el paquete completo si es paquete); 0 = no se sabe
    modoPrecio: ModoPrecio;
    precioPublico: number;        // modo manual
    precioMayor: number;          // modo manual
    gananciaPublicoPct: number;   // modo porcentaje
    gananciaTiendaPct: number;    // modo porcentaje
    comisionVendedorPct: number;
}

const r2 = (n: number) => Math.round(n * 100) / 100;
const ok = (n: number) => Number.isFinite(n) && !isNaN(n);

/** Redondea a la moneda de $50 más cercana (los precios del pan se cobran así). */
export const redondear50 = (n: number) => Math.round(n / 50) * 50;

/** Precio con % de ganancia sobre el costo (markup). */
export function precioConGanancia(costo: number, pct: number): number {
    if (!ok(costo) || costo <= 0 || !ok(pct) || pct < 0) return 0;
    return redondear50(costo * (1 + pct / 100));
}

/** Los dos precios finales según el modo escogido. */
export function preciosProductoDespacho(d: Pick<DatosProductoDespacho, 'modoPrecio' | 'costo' | 'precioPublico' | 'precioMayor' | 'gananciaPublicoPct' | 'gananciaTiendaPct'>): { publico: number; mayor: number } {
    if (d.modoPrecio === 'porcentaje') {
        return { publico: precioConGanancia(d.costo, d.gananciaPublicoPct), mayor: precioConGanancia(d.costo, d.gananciaTiendaPct) };
    }
    return { publico: r2(Number(d.precioPublico) || 0), mayor: r2(Number(d.precioMayor) || 0) };
}

/** Lista de problemas en palabras sencillas; vacía = se puede guardar. */
export function problemasProductoDespacho(d: DatosProductoDespacho, categorias: string[], nombresExistentes: string[]): string[] {
    const p: string[] = [];
    const nombre = d.nombre.trim();
    if (nombre.length < 2) p.push('Escriba el nombre del producto.');
    else if (nombresExistentes.some(n => n.trim().toLowerCase() === nombre.toLowerCase())) p.push(`Ya existe un producto llamado "${nombre}". Búsquelo en la lista.`);
    if (!d.proveedorId) p.push('Escoja el proveedor o "Producción propia".');
    if (!d.categoria || !categorias.includes(d.categoria)) p.push('Escoja una categoría de la lista.');
    if (!ok(d.unidadesPaquete) || d.unidadesPaquete < 1 || !Number.isInteger(d.unidadesPaquete)) p.push('Los panes por paquete deben ser 1 o más.');
    if (!ok(d.costo) || d.costo < 0) p.push('El costo no puede ser negativo.');
    if (d.modoPrecio === 'porcentaje' && !(d.costo > 0)) p.push('Para calcular con % de ganancia escriba el costo.');
    const { publico, mayor } = preciosProductoDespacho(d);
    if (!(publico > 0)) p.push('Falta el precio al público.');
    if (!(mayor > 0)) p.push('Falta el precio por mayor.');
    if (publico > 0 && mayor > publico) p.push('El precio por mayor no puede ser más alto que el del público.');
    if (!ok(d.comisionVendedorPct) || d.comisionVendedorPct < 0 || d.comisionVendedorPct > 100) p.push('El % del vendedor debe estar entre 0 y 100.');
    return p;
}

/** Descuento a la tienda en %, como lo guarda Productos (descuentoMayorista). */
export function descuentoMayoristaPct(publico: number, mayor: number): number {
    if (!(publico > 0) || !(mayor > 0)) return 0;
    return Math.round((1 - mayor / publico) * 10000) / 100;
}

/** Texto corto del empaque para tarjetas y descripciones. */
export function textoEmpaque(unidades?: number): string {
    const u = Math.max(1, Math.round(Number(unidades) || 1));
    return u > 1 ? `Paquete x${u}` : 'Individual';
}
