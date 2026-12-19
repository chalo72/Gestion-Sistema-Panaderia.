/**
 * Rutas de reparto (ventas al mayor / tiendas).
 *
 * Modelo (2026-10-08):
 *  - Ruta: lista ordenada de tiendas (paradas) + días + horario + vendedor habitual.
 *  - Despacho: una salida concreta de un vendedor (qué carga, a quién deja, cuánto recoge,
 *    cuánto cobra, cuánto trae de regreso).
 *  - Parada: lo que pasó en una tienda en ese despacho (dejó / recogió / cobró / hora / quién recibió).
 *
 * Reglas de dinero:
 *  - Valor neto de una parada = dejado × precio − recogido × precio.
 *  - Lo que no se cobra en el momento (neto − cobrado) pasa a Créditos Clientes.
 *  - Recogido 'sobrante' vuelve al stock; 'cambio' y 'danado' son pérdida (se acredita a la tienda
 *    pero el costo del pan NO se recupera).
 *
 * Todo lo de este archivo es lógica pura (sin React) salvo el almacenamiento al final.
 */

import { despachoDesdeRecibimiento, type Recibimiento } from '@/lib/recibimiento-ruta';

export type ZonaRuta = 'ciudad' | 'municipio' | 'corregimiento';
export type MotivoRecogida = 'sobrante' | 'cambio' | 'danado';
export type MetodoCobro = 'efectivo' | 'nequi' | 'transferencia';
export type EstadoDespacho = 'cargado' | 'en_ruta' | 'liquidado';

export interface ParadaRuta {
    clienteId: string;
    clienteNombre: string;
    horario?: string; // 'HH:MM' en que normalmente se visita
    /** Pueblo / corregimiento de la ruta al que pertenece esta tienda (2026-12-12). */
    pueblo?: string;
}

export const SIN_PUEBLO = 'Sin pueblo';

/**
 * Agrupa las tiendas de una ruta por pueblo, en el orden de visita (2026-12-12, Gonzalo:
 * "Ruta Limón tiene varios pueblos y en cada pueblo varias tiendas").
 * Las tiendas viejas sin pueblo quedan en el pueblo de la ruta (`lugar`) o en «Sin pueblo».
 * Un pueblo que aparece de nuevo más adelante se junta con su grupo (no se repite).
 */
export function agruparPorPueblo<T extends { pueblo?: string }>(paradas: T[], lugarRuta?: string): { pueblo: string; paradas: T[] }[] {
    const grupos: { pueblo: string; paradas: T[] }[] = [];
    const defecto = (lugarRuta || '').trim() || SIN_PUEBLO;
    for (const p of paradas) {
        const nombre = (p.pueblo || '').trim() || defecto;
        const clave = nombre.toLowerCase();
        let g = grupos.find(x => x.pueblo.toLowerCase() === clave);
        if (!g) { g = { pueblo: nombre, paradas: [] }; grupos.push(g); }
        g.paradas.push(p);
    }
    return grupos;
}

/** Junta los grupos de vuelta en una sola lista, poniéndole a cada tienda el nombre de su pueblo. */
export function aplanarPueblos<T extends { pueblo?: string }>(grupos: { pueblo: string; paradas: T[] }[]): T[] {
    return grupos.flatMap(g => g.paradas.map(p => ({ ...p, pueblo: g.pueblo === SIN_PUEBLO ? undefined : g.pueblo })));
}

export interface RutaReparto {
    id: string;
    nombre: string;
    zona: ZonaRuta;
    vendedor?: string;
    dias: number[]; // 0 = domingo … 6 = sábado
    horaSalida?: string; // 'HH:MM'
    paradas: ParadaRuta[];
    notas?: string;
    /** Nombre del pueblo, municipio o corregimiento (ej. "Ciénaga de Oro") — 2026-12-12. */
    lugar?: string;
    actualizadoEn: number;
}

export interface LineaCarga {
    productoId: string;
    nombre: string;
    cantidad: number;
    precioUnit: number; // precio por mayor (tienda)
    costoUnit: number;
    /** Precio al público para la venta casa en casa (2026-11-19). */
    precioPublico?: number;
}

/** Venta casa en casa durante la ruta: sin nombre del cliente, solo pan, cantidad, precio y cómo pagó. */
export interface VentaCasa {
    id: string;
    hora: string; // 'HH:MM'
    productoId: string;
    nombre: string;
    cantidad: number;
    precioUnit: number; // precio al público
    costoUnit: number;
    metodo: MetodoCobro;
}

export interface LineaParada {
    productoId: string;
    nombre: string;
    dejado: number;
    recogido: number;
    motivo: MotivoRecogida;
    precioUnit: number;
    costoUnit: number;
}

export interface ParadaDespacho {
    clienteId: string;
    clienteNombre: string;
    /** Pueblo de la ruta donde queda la tienda (2026-12-12). */
    pueblo?: string;
    visitada: boolean;
    hora?: string; // 'HH:MM' en que realmente se dejó
    lineas: LineaParada[];
    cobrado: number;
    metodoCobro: MetodoCobro;
    recibidoPor?: string;
    nota?: string;
}

export interface LineaRegreso {
    productoId: string;
    buenos: number;
    danados: number;
}

export interface Despacho {
    id: string;
    fecha: string; // YYYY-MM-DD (local)
    vendedor: string;
    rutaId?: string;
    rutaNombre: string;
    estado: EstadoDespacho;
    horaSalida?: string;
    horaRegreso?: string;
    carga: LineaCarga[];
    paradas: ParadaDespacho[];
    regreso: LineaRegreso[];
    efectivoRecibido?: number;
    /** % de la venta total de la ruta que gana el vendedor (2026-12-12, por defecto 20). */
    comisionVendedorPct?: number;
    /** Plata de gasolina que se le dio al vendedor para esta ruta (2026-12-12). */
    gasolina?: number;
    /** Día (YYYY-MM-DD) en que se le pagó al vendedor su parte de esta ruta, y cuánto (2026-12-12). */
    comisionPagadaEn?: string;
    comisionPagadaMonto?: number;
    stockSalidaAplicado?: boolean;
    stockRegresoAplicado?: boolean;
    creditosRegistrados?: boolean;
    notas?: string;
    /** Ventas casa en casa hechas en el camino (2026-11-19). */
    ventasCasa?: VentaCasa[];
    /** Recibimiento rápido al regreso: una tabla por pan (2026-12-12). */
    recibimiento?: Recibimiento;
    /** Ingreso de la plata entregada a una caja (2026-12-18): evita meterla dos veces. */
    cajaIngreso?: { cajaId: string; cajaNombre?: string; monto: number; en: number };
    actualizadoEn: number;
}

export interface CatalogoLinea {
    productoId: string;
    nombre: string;
    categoria?: string;
    costo: number;
    /** El costo no es real: no hay costo de Producción, proveedor ni catálogo (se estimó del precio). */
    costoEstimado?: boolean;
    precioMayorista: number;
    pvp: number;
    /** Empaque: panes por paquete (1 o vacío = individual). */
    unidadesPaquete?: number;
}

export interface ClienteRef {
    id: string;
    nombre: string;
    margenPersonalizado?: number;
    direccion?: string;
    ciudad?: string;
    telefono?: string;
}

export interface ConfigMargenes {
    margenNegocio: number;
    margenRevendedor: number;
}

const n = (v: unknown): number => {
    const x = Number(v);
    return Number.isFinite(x) ? x : 0;
};
const redondear = (v: number) => Math.round(v * 100) / 100;

export function fechaLocal(d: Date = new Date()): string {
    const y = d.getFullYear();
    const m = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    return `${y}-${m}-${dd}`;
}

export function horaLocal(d: Date = new Date()): string {
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function diasEntre(a: string, b: string): number {
    const da = new Date(a + 'T00:00:00').getTime();
    const db = new Date(b + 'T00:00:00').getTime();
    return Math.round((db - da) / 86400000);
}

export const NOMBRES_DIA = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];

// ─────────────────────────────────────────────────────────────────────────────
// Resumen de UN despacho (conteo, cuadre de pan y de plata)
// ─────────────────────────────────────────────────────────────────────────────

export interface FilaCuadre {
    productoId: string;
    nombre: string;
    cargado: number;
    dejado: number;
    recogido: number;
    vendidoCasa: number; // vendido casa en casa
    esperadoRegreso: number; // cargado − dejado − vendidoCasa + recogido
    reportado: number; // buenos + dañados
    diferencia: number; // esperado − reportado (>0 = falta pan)
    precioUnit: number;
    costoUnit: number;
}

export interface ResumenDespacho {
    filas: FilaCuadre[];
    totalCargado: number;
    totalDejado: number;
    totalRecogido: number;
    totalEsperadoRegreso: number;
    totalReportado: number;
    faltanteUnidades: number;
    /** Pan que no volvió y NO hay nada anotado en tiendas ni casa en casa: casi seguro es venta sin anotar, no faltante (2026-12-18). */
    sinAnotarUnidades: number;
    sinAnotarValor: number; // al precio de tienda, estimado
    sobranteUnidades: number;
    faltanteValor: number; // a precio de venta
    valorCargado: number;
    ventaBruta: number;
    devolucionesValor: number;
    ventaNeta: number;
    cobradoEfectivo: number;
    cobradoOtros: number;
    porCobrarCredito: number;
    efectivoDiferencia: number | null; // recibido − esperado (null si aún no se contó)
    tiendasVisitadas: number;
    tiendasTotal: number;
    sinEntregar: number; // pan que sigue en el carro (cargado − dejado − vendido casa en casa)
    /** Casa en casa (2026-11-19) */
    totalVendidoCasa: number;
    ventaCasa: number;
    ventaCasaEfectivo: number;
    ventaCasaOtros: number;
    ventasCasaCount: number;
    /** Tiendas + casa en casa */
    ventaTotal: number;
}

/**
 * Ganancia del despacho (2026-12-12, Gonzalo: "¿le estoy ganando o no?").
 * Pan que se quedó vendido = lo dejado en tiendas − lo que devolvieron + lo vendido casa en casa.
 * Ganancia = venta total (tiendas neto + casa en casa) − costo de ese pan.
 */
export interface GananciaDespacho {
    unidadesVendidas: number;
    costoVendido: number;
    ganancia: number;
    margenPct: number; // ganancia ÷ venta total × 100
}
export function gananciaDespacho(r: Pick<ResumenDespacho, 'filas' | 'ventaTotal'>): GananciaDespacho {
    let unidadesVendidas = 0;
    let costoVendido = 0;
    for (const f of r.filas) {
        const vendidas = Math.max(0, f.dejado - f.recogido) + f.vendidoCasa;
        unidadesVendidas += vendidas;
        costoVendido += vendidas * (f.costoUnit || 0);
    }
    const ganancia = redondear(r.ventaTotal - costoVendido);
    return {
        unidadesVendidas,
        costoVendido: redondear(costoVendido),
        ganancia,
        margenPct: r.ventaTotal > 0 ? redondear((ganancia / r.ventaTotal) * 100) : 0,
    };
}

/**
 * Cuentas de la ruta para el dueño (2026-12-12, Gonzalo): el vendedor gana un % (20 por defecto)
 * de TODA la venta de la ruta (tiendas + casa en casa). La tienda ya ganó su parte en el precio por
 * mayor, así que no se resta otra vez. Utilidad = venta − costo del pan − comisión del vendedor.
 */
export const COMISION_VENDEDOR_PCT = 20;
export type VeredictoRuta = 'gano' | 'medio' | 'perdio' | 'sin_ventas';
export interface UtilidadRuta {
    /** Lo que vale al precio del público todo lo vendido (tiendas + casa en casa). */
    ventaAlPublico: number;
    /** Ventas a tiendas: lo que pagan las tiendas y lo que valen al público. */
    ventaTiendas: number;
    ventaTiendasPublico: number;
    /** % del tendero sobre el precio al público, SOLO en ventas a tiendas (casa en casa no tiene tendero). */
    tenderoPct: number;
    /** Lo que se queda el tendero de las ventas a tiendas. */
    parteTienda: number;
    /** Casa en casa: entra completo, sin tendero. */
    ventaCasa: number;
    /** Gasolina que se le dio al vendedor para la ruta (2026-12-12). */
    gasolina: number;
    /** Lo que entra a la panadería (lo que pagan tiendas + casa en casa). */
    venta: number;
    costoPan: number;
    comisionPct: number;
    comisionVendedor: number;
    utilidad: number;
    margenPct: number;      // utilidad ÷ venta × 100
    veredicto: VeredictoRuta;
    motivos: string[];      // por qué ganó poco o perdió, en palabras sencillas
}
/** Por debajo de este % de utilidad sobre la venta, la ruta va "término medio". */
export const MARGEN_RUTA_SANO_PCT = 10;

export const TENDERO_PCT = 20;

export function utilidadRuta(
    r: ResumenDespacho, comisionPct = COMISION_VENDEDOR_PCT,
    opciones: { tenderoPct?: number; gasolina?: number } = {},
): UtilidadRuta {
    const g = gananciaDespacho(r);
    const pct = Math.max(0, Number(comisionPct) || 0);
    const venta = redondear(r.ventaTotal);
    // Tendero (2026-12-12, Gonzalo): se queda su 20% SOLO de lo vendido en tiendas. Lo que paga la tienda
    // ya es el precio al público menos ese 20%, así que se muestra pero no se resta dos veces.
    const tenderoPct = Math.min(90, Math.max(0, Number(opciones.tenderoPct ?? TENDERO_PCT) || 0));
    const ventaTiendas = redondear(r.ventaNeta);
    const ventaTiendasPublico = redondear(tenderoPct > 0 ? ventaTiendas / (1 - tenderoPct / 100) : ventaTiendas);
    const parteTienda = redondear(ventaTiendasPublico - ventaTiendas);
    const ventaCasa = redondear(r.ventaCasa);
    const gasolina = redondear(Math.max(0, Number(opciones.gasolina) || 0));
    const comisionVendedor = redondear(venta * pct / 100);
    const utilidad = redondear(venta - g.costoVendido - comisionVendedor - gasolina);
    const margenPct = venta > 0 ? redondear((utilidad / venta) * 100) : 0;
    const veredicto: VeredictoRuta = venta <= 0 ? 'sin_ventas'
        : utilidad < 0 ? 'perdio'
            : margenPct < MARGEN_RUTA_SANO_PCT ? 'medio' : 'gano';

    const motivos: string[] = [];
    if (venta > 0) {
        const pctCosto = (g.costoVendido / venta) * 100;
        if (pctCosto > 60) motivos.push(`El pan cuesta mucho: el costo se lleva el ${pctCosto.toFixed(0)}% de lo vendido.`);
        if (r.ventaBruta > 0 && r.devolucionesValor / r.ventaBruta > 0.15) {
            motivos.push(`Devolvieron mucho: ${((r.devolucionesValor / r.ventaBruta) * 100).toFixed(0)}% de lo dejado en tiendas.`);
        }
        const pierden = r.filas.filter(f => f.dejado > 0 && f.precioUnit > 0 && f.costoUnit >= f.precioUnit * (1 - pct / 100));
        if (pierden.length > 0) {
            motivos.push(`Con la comisión del vendedor no dejan ganancia: ${pierden.map(f => f.nombre).slice(0, 4).join(', ')}.`);
        }
    }
    if (r.totalCargado > 0 && r.sinEntregar / r.totalCargado > 0.3) {
        motivos.push(`Volvió mucho pan sin vender: ${r.sinEntregar} de ${r.totalCargado} cargados.`);
    }
    if (r.tiendasTotal > 0 && r.tiendasVisitadas < r.tiendasTotal) {
        motivos.push(`Faltaron tiendas por visitar: ${r.tiendasTotal - r.tiendasVisitadas} de ${r.tiendasTotal}.`);
    }
    if (venta > 0 && gasolina / venta > 0.1) motivos.push(`La gasolina se lleva el ${((gasolina / venta) * 100).toFixed(0)}% de lo vendido.`);
    return {
        ventaAlPublico: redondear(ventaTiendasPublico + ventaCasa), ventaTiendas, ventaTiendasPublico, tenderoPct, parteTienda, ventaCasa, gasolina,
        venta, costoPan: g.costoVendido, comisionPct: pct, comisionVendedor, utilidad, margenPct, veredicto, motivos,
    };
}

/** Datos de la ruta para pedirle consejo a la IA (solo números reales, sin inventar). */
export function contextoRutaIA(d: Despacho, r: ResumenDespacho, u: UtilidadRuta): string {
    const pan = r.filas.map(f => `${f.nombre}: cargó ${f.cargado}, dejó ${f.dejado}, devolvieron ${f.recogido}, casa en casa ${f.vendidoCasa}, precio tienda $${Math.round(f.precioUnit)}, costo $${Math.round(f.costoUnit)}`).join('\n');
    return [
        `Ruta ${d.rutaNombre} · vendedor ${d.vendedor} · ${d.fecha}`,
        `Tiendas visitadas ${r.tiendasVisitadas}/${r.tiendasTotal}`,
        `Venta tiendas neta $${Math.round(r.ventaNeta)} · casa en casa $${Math.round(r.ventaCasa)} · total $${Math.round(u.venta)} · el tendero se queda su ${u.tenderoPct}% de lo vendido en tiendas ($${Math.round(u.parteTienda)})`,
        `Gasolina $${Math.round(u.gasolina)}`,
        `Costo del pan vendido $${Math.round(u.costoPan)} · comisión vendedor ${u.comisionPct}% $${Math.round(u.comisionVendedor)}`,
        `Utilidad del dueño $${Math.round(u.utilidad)} (${u.margenPct.toFixed(1)}% de la venta) · a crédito $${Math.round(r.porCobrarCredito)}`,
        `Pan por producto:\n${pan}`,
    ].join('\n');
}

export function netoParada(p: ParadaDespacho): number {
    return p.lineas.reduce((s, l) => s + (n(l.dejado) - n(l.recogido)) * n(l.precioUnit), 0);
}

export function creditoParada(p: ParadaDespacho): number {
    return Math.max(0, redondear(netoParada(p) - n(p.cobrado)));
}

/** Tope duro de devolución al liquidar: recogido ≤ 15% de lo dejado (por tienda/parada del despacho). */
export const TOPE_DEVOLUCION_PCT = 15;

export interface InfraccionTopeDevolucion {
    clienteId: string;
    clienteNombre: string;
    dejado: number;
    recogido: number;
    pct: number;
    maxRecogido: number;
}

/** Unidades dejadas / recogidas de una parada. */
export function unidadesParada(p: ParadaDespacho): { dejado: number; recogido: number } {
    let dejado = 0;
    let recogido = 0;
    for (const l of p.lineas) {
        dejado += n(l.dejado);
        recogido += n(l.recogido);
    }
    return { dejado, recogido };
}

/** Máximo de unidades que se pueden recoger sin pasar el tope (piso entero). */
export function maxRecogidoPermitido(dejado: number, topePct = TOPE_DEVOLUCION_PCT): number {
    if (dejado <= 0) return 0;
    return Math.floor((dejado * topePct) / 100);
}

/**
 * Tiendas del despacho que superan el tope de devolución.
 * Criterio: por parada (tienda), % = unidades recogidas / unidades dejadas.
 * Coherente con `analizarTienda.pctDevolucion` (no usa la carga total del camión).
 */
export function infraccionesTopeDevolucion(d: Despacho, topePct = TOPE_DEVOLUCION_PCT): InfraccionTopeDevolucion[] {
    const out: InfraccionTopeDevolucion[] = [];
    for (const p of d.paradas) {
        const { dejado, recogido } = unidadesParada(p);
        if (dejado <= 0 && recogido <= 0) continue;
        const maxRecogido = maxRecogidoPermitido(dejado, topePct);
        if (recogido <= maxRecogido) continue;
        const pct = dejado > 0 ? (recogido / dejado) * 100 : 100;
        out.push({
            clienteId: p.clienteId,
            clienteNombre: p.clienteNombre || 'Tienda',
            dejado,
            recogido,
            pct,
            maxRecogido,
        });
    }
    return out;
}

/** Mensaje corto en español si hay infracciones; null si todo ok. */
export function mensajeTopeDevolucion(infracciones: InfraccionTopeDevolucion[], topePct = TOPE_DEVOLUCION_PCT): string | null {
    if (infracciones.length === 0) return null;
    const detalle = infracciones
        .slice(0, 3)
        .map(i => `${i.clienteNombre}: ${i.recogido} de ${i.dejado} (${i.pct.toFixed(0)}%, máx. ${i.maxRecogido})`)
        .join(' · ');
    const mas = infracciones.length > 3 ? ` · y ${infracciones.length - 3} más` : '';
    return `No se puede liquidar: la devolución no puede pasar del ${topePct}% de lo dejado por tienda. ${detalle}${mas}. Baja lo recogido o deja más pan.`;
}

export function resumenDespacho(original: Despacho): ResumenDespacho {
    // Con recibimiento rápido, se resume como si se hubiera anotado en la ruta
    const d = despachoDesdeRecibimiento(original);
    const mapa = new Map<string, FilaCuadre>();
    const fila = (id: string, nombre: string, precio: number, costo: number): FilaCuadre => {
        let f = mapa.get(id);
        if (!f) {
            f = {
                productoId: id, nombre, cargado: 0, dejado: 0, recogido: 0, vendidoCasa: 0, esperadoRegreso: 0,
                reportado: 0, diferencia: 0, precioUnit: precio, costoUnit: costo,
            };
            mapa.set(id, f);
        }
        return f;
    };

    for (const c of d.carga) {
        const f = fila(c.productoId, c.nombre, n(c.precioUnit), n(c.costoUnit));
        f.cargado += n(c.cantidad);
        f.precioUnit = n(c.precioUnit);
        f.costoUnit = n(c.costoUnit);
    }
    for (const p of d.paradas) {
        for (const l of p.lineas) {
            const f = fila(l.productoId, l.nombre, n(l.precioUnit), n(l.costoUnit));
            f.dejado += n(l.dejado);
            f.recogido += n(l.recogido);
        }
    }
    for (const v of d.ventasCasa || []) {
        const f = fila(v.productoId, v.nombre, n(v.precioUnit), n(v.costoUnit));
        f.vendidoCasa += n(v.cantidad);
    }
    for (const r of d.regreso) {
        const f = mapa.get(r.productoId);
        if (f) f.reportado += n(r.buenos) + n(r.danados);
    }

    const filas = Array.from(mapa.values()).map(f => {
        const esperado = f.cargado - f.dejado - f.vendidoCasa + f.recogido;
        return { ...f, esperadoRegreso: esperado, diferencia: esperado - f.reportado };
    });

    const regresoContado = d.regreso.length > 0;
    let faltanteUnidades = 0;
    let sobranteUnidades = 0;
    let faltanteValor = 0;
    let sinAnotarUnidades = 0;
    let sinAnotarValor = 0;
    // Si no hay NADA anotado en tiendas ni casa en casa, lo que no volvió se vendió sin anotar: no se acusa de faltante.
    const hayRegistro = (d.ventasCasa || []).length > 0
        || d.paradas.some(p => p.lineas.some(l => n(l.dejado) > 0 || n(l.recogido) > 0));
    if (regresoContado) {
        for (const f of filas) {
            if (f.diferencia > 0 && !hayRegistro) {
                sinAnotarUnidades += f.diferencia;
                sinAnotarValor += f.diferencia * f.precioUnit;
            } else if (f.diferencia > 0) {
                faltanteUnidades += f.diferencia;
                faltanteValor += f.diferencia * f.precioUnit;
            } else if (f.diferencia < 0) {
                sobranteUnidades += -f.diferencia;
            }
        }
    }

    let ventaBruta = 0;
    let devolucionesValor = 0;
    let cobradoEfectivo = 0;
    let cobradoOtros = 0;
    let porCobrarCredito = 0;
    for (const p of d.paradas) {
        for (const l of p.lineas) {
            ventaBruta += n(l.dejado) * n(l.precioUnit);
            devolucionesValor += n(l.recogido) * n(l.precioUnit);
        }
        if (p.metodoCobro === 'efectivo') cobradoEfectivo += n(p.cobrado);
        else cobradoOtros += n(p.cobrado);
        porCobrarCredito += creditoParada(p);
    }
    // Casa en casa: lo cobrado en efectivo también lo debe entregar el vendedor
    let ventaCasa = 0;
    let ventaCasaEfectivo = 0;
    let ventaCasaOtros = 0;
    for (const v of d.ventasCasa || []) {
        const valor = n(v.cantidad) * n(v.precioUnit);
        ventaCasa += valor;
        if (v.metodo === 'efectivo') ventaCasaEfectivo += valor;
        else ventaCasaOtros += valor;
    }

    const totalCargado = filas.reduce((s, f) => s + f.cargado, 0);
    const totalDejado = filas.reduce((s, f) => s + f.dejado, 0);
    const totalRecogido = filas.reduce((s, f) => s + f.recogido, 0);
    const totalEsperadoRegreso = filas.reduce((s, f) => s + f.esperadoRegreso, 0);
    const totalReportado = filas.reduce((s, f) => s + f.reportado, 0);

    return {
        filas,
        totalCargado,
        totalDejado,
        totalRecogido,
        totalEsperadoRegreso,
        totalReportado,
        faltanteUnidades,
        sinAnotarUnidades,
        sinAnotarValor: redondear(sinAnotarValor),
        sobranteUnidades,
        faltanteValor: redondear(faltanteValor),
        valorCargado: redondear(d.carga.reduce((s, c) => s + n(c.cantidad) * n(c.precioUnit), 0)),
        ventaBruta: redondear(ventaBruta),
        devolucionesValor: redondear(devolucionesValor),
        ventaNeta: redondear(ventaBruta - devolucionesValor),
        // Efectivo que debe entregar = cobrado en tiendas + vendido casa en casa en efectivo
        cobradoEfectivo: redondear(cobradoEfectivo + ventaCasaEfectivo),
        cobradoOtros: redondear(cobradoOtros + ventaCasaOtros),
        porCobrarCredito: redondear(porCobrarCredito),
        efectivoDiferencia: d.efectivoRecibido === undefined ? null : redondear(n(d.efectivoRecibido) - (cobradoEfectivo + ventaCasaEfectivo)),
        tiendasVisitadas: d.recibimiento ? (d.recibimiento.tiendasVisitadas || 0) : d.paradas.filter(p => p.visitada).length,
        tiendasTotal: d.recibimiento ? (d.recibimiento.tiendasVisitadas || 0) : d.paradas.length,
        sinEntregar: totalCargado - totalDejado - filas.reduce((s, f) => s + f.vendidoCasa, 0),
        totalVendidoCasa: filas.reduce((s, f) => s + f.vendidoCasa, 0),
        ventaCasa: redondear(ventaCasa),
        ventaCasaEfectivo: redondear(ventaCasaEfectivo),
        ventaCasaOtros: redondear(ventaCasaOtros),
        ventasCasaCount: (d.ventasCasa || []).length,
        ventaTotal: redondear(ventaBruta - devolucionesValor + ventaCasa),
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Panes para el despacho (2026-11-19, pedido de Gonzalo)
// ─────────────────────────────────────────────────────────────────────────────

/** ¿Es una categoría de pan? "Panes", "Pan de empaque", "Panadería"… pero NO insumos ("INS: Panadería"). */
export function esCategoriaPan(categoria: string | undefined | null): boolean {
    const c = String(categoria || '').trim().toLowerCase();
    if (!c || /^ins\b|^ins:/.test(c)) return false;
    return /\bpan/.test(c);
}

/** Catálogo del despacho: solo panes, salvo que se pida ver todo. */
export function catalogoDespacho(catalogo: CatalogoLinea[], verTodo = false): CatalogoLinea[] {
    return verTodo ? catalogo : catalogo.filter(c => esCategoriaPan(c.categoria));
}

// ─────────────────────────────────────────────────────────────────────────────
// Análisis casa en casa vs. tiendas (2026-11-19)
// ─────────────────────────────────────────────────────────────────────────────

export interface AnalisisCasaEnCasa {
    despachos: number;
    ventasCasa: number; // cuántas ventas casa en casa
    unidadesCasa: number;
    valorCasa: number;
    valorTiendas: number; // venta neta en tiendas
    porRuta: { ruta: string; valorCasa: number; valorTiendas: number; unidadesCasa: number }[];
    porPan: { productoId: string; nombre: string; unidades: number; valor: number }[];
    porDia: { dia: string; valorCasa: number; valorTiendas: number }[]; // nombre del día de la semana
}

export function analizarCasaEnCasa(despachos: Despacho[]): AnalisisCasaEnCasa {
    const porRuta = new Map<string, { ruta: string; valorCasa: number; valorTiendas: number; unidadesCasa: number }>();
    const porPan = new Map<string, { productoId: string; nombre: string; unidades: number; valor: number }>();
    const porDia = new Map<string, { dia: string; valorCasa: number; valorTiendas: number }>();
    let ventasCasa = 0, unidadesCasa = 0, valorCasa = 0, valorTiendas = 0;
    for (const d of despachos) {
        const r = resumenDespacho(d);
        const ruta = d.rutaNombre || 'Sin ruta';
        const dia = NOMBRES_DIA[new Date(d.fecha + 'T12:00:00').getDay()] || '?';
        const fr = porRuta.get(ruta) || { ruta, valorCasa: 0, valorTiendas: 0, unidadesCasa: 0 };
        const fd = porDia.get(dia) || { dia, valorCasa: 0, valorTiendas: 0 };
        fr.valorCasa += r.ventaCasa; fr.valorTiendas += r.ventaNeta; fr.unidadesCasa += r.totalVendidoCasa;
        fd.valorCasa += r.ventaCasa; fd.valorTiendas += r.ventaNeta;
        porRuta.set(ruta, fr); porDia.set(dia, fd);
        ventasCasa += r.ventasCasaCount; unidadesCasa += r.totalVendidoCasa; valorCasa += r.ventaCasa; valorTiendas += r.ventaNeta;
        for (const v of d.ventasCasa || []) {
            const fp = porPan.get(v.productoId) || { productoId: v.productoId, nombre: v.nombre, unidades: 0, valor: 0 };
            fp.unidades += n(v.cantidad); fp.valor += n(v.cantidad) * n(v.precioUnit);
            porPan.set(v.productoId, fp);
        }
    }
    return {
        despachos: despachos.length,
        ventasCasa, unidadesCasa, valorCasa: redondear(valorCasa), valorTiendas: redondear(valorTiendas),
        porRuta: [...porRuta.values()].sort((a, b) => (b.valorCasa + b.valorTiendas) - (a.valorCasa + a.valorTiendas)),
        porPan: [...porPan.values()].sort((a, b) => b.valor - a.valor),
        porDia: NOMBRES_DIA.map(dia => porDia.get(dia) || { dia, valorCasa: 0, valorTiendas: 0 }),
    };
}

// ─────────────────────────────────────────────────────────────────────────────
// Análisis por tienda
// ─────────────────────────────────────────────────────────────────────────────

export interface ProductoTienda {
    productoId: string;
    nombre: string;
    dejado: number;
    recogido: number;
    neto: number;
    pctDevolucion: number;
}

export interface AnalisisTienda {
    clienteId: string;
    nombre: string;
    visitas: number;
    ultimaVisita?: string;
    diasSinVisita?: number;
    intervaloPromedioDias?: number;
    unidadesDejadas: number;
    unidadesRecogidas: number;
    unidadesVendidas: number;
    pctDevolucion: number;
    ventaBruta: number;
    devolucionesValor: number;
    ventaNeta: number;
    utilidadNegocio: number;
    margenNegocioPct: number; // utilidad / venta neta
    perdidaPorCambiosYDanos: number; // costo del pan que no se recupera
    margenTiendaPct: number; // % de ganancia sobre lo que paga (markup de reventa)
    gananciaTienda: number;
    rendimientoTiendaPct: number; // ganancia real de la tienda / lo que invirtió en pan dejado
    deudaPendiente: number;
    tendencia: 'sube' | 'baja' | 'estable' | 'nueva';
    cambioTendenciaPct: number;
    productos: ProductoTienda[];
    semaforo: 'verde' | 'amarillo' | 'rojo';
    estrategias: string[];
}

export interface OpcionesAnalisis {
    hoy?: string;
    config: ConfigMargenes;
    deudas?: Record<string, number>;
}

interface Visita {
    fecha: string;
    neto: number;
    lineas: LineaParada[];
}

function recogerVisitas(despachos: Despacho[]): Map<string, { nombre: string; visitas: Visita[] }> {
    const porCliente = new Map<string, { nombre: string; visitas: Visita[] }>();
    const ordenados = [...despachos].sort((a, b) => a.fecha.localeCompare(b.fecha));
    for (const d of ordenados) {
        for (const p of d.paradas) {
            if (!p.visitada) continue;
            const e = porCliente.get(p.clienteId) || { nombre: p.clienteNombre, visitas: [] };
            e.nombre = p.clienteNombre || e.nombre;
            e.visitas.push({ fecha: d.fecha, neto: netoParada(p), lineas: p.lineas });
            porCliente.set(p.clienteId, e);
        }
    }
    return porCliente;
}

export function analizarTienda(
    clienteId: string,
    nombre: string,
    visitas: Visita[],
    cliente: ClienteRef | undefined,
    opts: OpcionesAnalisis,
): AnalisisTienda {
    const hoy = opts.hoy || fechaLocal();
    const mr = n(cliente?.margenPersonalizado ?? opts.config.margenRevendedor);

    let dejadas = 0, recogidas = 0, bruta = 0, devValor = 0, costoDejado = 0, costoRecuperado = 0, perdida = 0;
    let invertido = 0;
    const porProducto = new Map<string, ProductoTienda>();

    for (const v of visitas) {
        for (const l of v.lineas) {
            const d = n(l.dejado), r = n(l.recogido), pu = n(l.precioUnit), cu = n(l.costoUnit);
            dejadas += d; recogidas += r;
            bruta += d * pu; devValor += r * pu;
            costoDejado += d * cu;
            if (l.motivo === 'sobrante') costoRecuperado += r * cu;
            else perdida += r * cu;
            invertido += d * pu;
            const pr = porProducto.get(l.productoId) || { productoId: l.productoId, nombre: l.nombre, dejado: 0, recogido: 0, neto: 0, pctDevolucion: 0 };
            pr.dejado += d; pr.recogido += r;
            porProducto.set(l.productoId, pr);
        }
    }
    for (const pr of porProducto.values()) {
        pr.neto = Math.max(0, pr.dejado - pr.recogido);
        pr.pctDevolucion = pr.dejado > 0 ? (pr.recogido / pr.dejado) * 100 : 0;
    }
    const ventaNeta = bruta - devValor;
    // ganancia de la tienda: lo que realmente vendió × su margen sobre lo que pagó
    const gananciaTienda = Math.max(0, ventaNeta) * (mr / 100);

    const costoNeto = costoDejado - costoRecuperado;
    const utilidad = ventaNeta - costoNeto;
    const margenNegocio = ventaNeta > 0 ? (utilidad / ventaNeta) * 100 : 0;
    const pctDev = dejadas > 0 ? (recogidas / dejadas) * 100 : 0;
    const rendimiento = invertido > 0 ? (gananciaTienda / invertido) * 100 : 0;

    // fechas / frecuencia
    const fechas = Array.from(new Set(visitas.map(v => v.fecha))).sort();
    const ultima = fechas[fechas.length - 1];
    let intervalo: number | undefined;
    if (fechas.length >= 2) {
        let suma = 0;
        for (let i = 1; i < fechas.length; i++) suma += diasEntre(fechas[i - 1], fechas[i]);
        intervalo = suma / (fechas.length - 1);
    }
    const diasSin = ultima ? diasEntre(ultima, hoy) : undefined;

    // tendencia: últimas 2 visitas vs 2 anteriores (por valor neto)
    let tendencia: AnalisisTienda['tendencia'] = 'nueva';
    let cambio = 0;
    if (visitas.length >= 3) {
        const netos = visitas.map(v => v.neto);
        const ult = netos.slice(-2);
        const prev = netos.slice(Math.max(0, netos.length - 4), netos.length - 2);
        const avg = (a: number[]) => (a.length ? a.reduce((s, x) => s + x, 0) / a.length : 0);
        const aU = avg(ult), aP = avg(prev);
        if (aP > 0) {
            cambio = ((aU - aP) / aP) * 100;
            tendencia = cambio >= 10 ? 'sube' : cambio <= -10 ? 'baja' : 'estable';
        } else tendencia = 'estable';
    }

    const deuda = n(opts.deudas?.[clienteId]);
    const productos = Array.from(porProducto.values()).sort((a, b) => b.neto - a.neto);

    // ── Estrategias ────────────────────────────────────────────────────────
    const est: string[] = [];
    let puntos = 0; // sube con cada alerta
    if (visitas.length === 0) {
        est.push('Aún no hay visitas registradas. Haz el primer despacho a esta tienda para empezar a medir.');
    } else {
        if (pctDev >= 25) {
            est.push(`Devuelven ${pctDev.toFixed(0)}% de lo que se deja: baja la carga ~${Math.min(40, Math.round(pctDev * 0.8))}% y deja solo lo que rota.`);
            puntos += 2;
        } else if (pctDev >= 12) {
            est.push(`Devolución moderada (${pctDev.toFixed(0)}%). Ajusta las cantidades de los productos que más regresan.`);
            puntos += 1;
        } else if (visitas.length >= 2 && pctDev <= 3) {
            est.push('Casi no devuelven nada: probablemente se queda sin pan. Sube la carga ~15% o visítalos más seguido.');
        }
        if (ventaNeta > 0 && margenNegocio < 12) {
            est.push(`Al negocio le queda solo ${margenNegocio.toFixed(1)}% de utilidad en esta tienda. Revisa precio o reduce cambios/daños.`);
            puntos += 2;
        } else if (utilidad < 0) {
            est.push('En esta tienda se está perdiendo plata (cambios y daños se comen la utilidad). Corrige antes de seguir dejando.');
            puntos += 3;
        }
        if (mr < 15) {
            est.push(`La tienda gana solo ${mr.toFixed(0)}% sobre lo que paga: riesgo de que deje de comprar. Mira si puedes darle 15–25% sin perder.`);
            puntos += 1;
        } else if (mr > 35 && margenNegocio < 20) {
            est.push(`La tienda gana ${mr.toFixed(0)}% y a ti te queda poco (${margenNegocio.toFixed(0)}%). Estás cediendo demasiado margen.`);
            puntos += 1;
        }
        if (perdida > 0 && costoDejado > 0 && perdida / costoDejado > 0.08) {
            est.push(`Cambios y daños cuestan ${Math.round((perdida / costoDejado) * 100)}% de lo producido para esta tienda. Entrega más fresco y menos cantidad.`);
            puntos += 1;
        }
        if (intervalo !== undefined && diasSin !== undefined && diasSin > Math.max(2, intervalo * 1.5)) {
            est.push(`Llevas ${diasSin} días sin visitarla (lo normal es cada ${intervalo.toFixed(1)}). Visítala pronto o se enfría.`);
            puntos += 1;
        } else if (intervalo === undefined && diasSin !== undefined && diasSin >= 7) {
            est.push(`Hace ${diasSin} días no se visita esta tienda.`);
            puntos += 1;
        }
        if (tendencia === 'baja') {
            est.push(`Las ventas netas bajaron ${Math.abs(cambio).toFixed(0)}%. Pregunta qué pasó: ¿competencia, producto, atención?`);
            puntos += 1;
        } else if (tendencia === 'sube') {
            est.push(`Las ventas subieron ${cambio.toFixed(0)}%. Buen momento para ofrecer un producto nuevo.`);
        }
        if (deuda > 0) {
            est.push(`Debe ${Math.round(deuda).toLocaleString('es-CO')} en Créditos: cobra antes de dejar más.`);
            puntos += deuda > ventaNeta * 0.5 && ventaNeta > 0 ? 2 : 1;
        }
        const estrella = productos.find(p => p.dejado >= 5 && p.pctDevolucion <= 5);
        if (estrella) est.push(`Producto fuerte: ${estrella.nombre} casi no regresa. Ofrece más de ese.`);
        const problema = [...productos].filter(p => p.dejado >= 5 && p.pctDevolucion >= 30).sort((a, b) => b.pctDevolucion - a.pctDevolucion)[0];
        if (problema) est.push(`${problema.nombre} regresa ${problema.pctDevolucion.toFixed(0)}%: deja menos o cámbialo por otro.`);
        if (est.length === 0) est.push('Tienda sana: mantén la carga y la frecuencia. Prueba ofrecer un producto nuevo para crecer.');
    }

    const semaforo: AnalisisTienda['semaforo'] = puntos >= 3 ? 'rojo' : puntos >= 1 ? 'amarillo' : 'verde';

    return {
        clienteId,
        nombre,
        visitas: visitas.length,
        ultimaVisita: ultima,
        diasSinVisita: diasSin,
        intervaloPromedioDias: intervalo,
        unidadesDejadas: dejadas,
        unidadesRecogidas: recogidas,
        unidadesVendidas: Math.max(0, dejadas - recogidas),
        pctDevolucion: pctDev,
        ventaBruta: redondear(bruta),
        devolucionesValor: redondear(devValor),
        ventaNeta: redondear(ventaNeta),
        utilidadNegocio: redondear(utilidad),
        margenNegocioPct: margenNegocio,
        perdidaPorCambiosYDanos: redondear(perdida),
        margenTiendaPct: mr,
        gananciaTienda: redondear(gananciaTienda),
        rendimientoTiendaPct: rendimiento,
        deudaPendiente: deuda,
        tendencia,
        cambioTendenciaPct: cambio,
        productos,
        semaforo,
        estrategias: est,
    };
}

export function analizarTiendas(despachos: Despacho[], clientes: ClienteRef[], opts: OpcionesAnalisis): AnalisisTienda[] {
    const mapa = recogerVisitas(despachos);
    const porId = new Map(clientes.map(c => [c.id, c]));
    const out: AnalisisTienda[] = [];
    for (const [id, e] of mapa.entries()) {
        out.push(analizarTienda(id, porId.get(id)?.nombre || e.nombre, e.visitas, porId.get(id), opts));
    }
    return out.sort((a, b) => b.utilidadNegocio - a.utilidadNegocio);
}

// ─────────────────────────────────────────────────────────────────────────────
// Sugerencia de carga por rotación
// ─────────────────────────────────────────────────────────────────────────────

export interface SugerenciaCarga {
    productoId: string;
    nombre: string;
    cantidad: number;
    motivo: string;
}

/**
 * Para cada producto que ya se le ha dejado a la tienda, sugiere cuánto llevar según lo que
 * realmente rotó en las últimas visitas (promedio de ventas netas por visita).
 *  - devuelve mucho (≥25%): sugiere el promedio vendido, sin colchón.
 *  - casi no devuelve (≤5%): promedio + 15% (se queda sin pan).
 *  - normal: promedio + 5%.
 */
export function sugerirCargaTienda(despachos: Despacho[], clienteId: string, ultimasVisitas = 3): SugerenciaCarga[] {
    const visitas = recogerVisitas(despachos).get(clienteId)?.visitas.slice(-ultimasVisitas) || [];
    if (visitas.length === 0) return [];
    const acum = new Map<string, { nombre: string; dejado: number; recogido: number }>();
    for (const v of visitas) {
        for (const l of v.lineas) {
            const a = acum.get(l.productoId) || { nombre: l.nombre, dejado: 0, recogido: 0 };
            a.dejado += n(l.dejado);
            a.recogido += n(l.recogido);
            acum.set(l.productoId, a);
        }
    }
    const out: SugerenciaCarga[] = [];
    for (const [productoId, a] of acum.entries()) {
        const vendidoPromedio = Math.max(0, a.dejado - a.recogido) / visitas.length;
        const pct = a.dejado > 0 ? (a.recogido / a.dejado) * 100 : 0;
        let factor = 1.05;
        let motivo = 'según lo que rota';
        if (pct >= 25) { factor = 1; motivo = `devuelven ${pct.toFixed(0)}%: sin colchón`; }
        else if (pct <= 5 && a.dejado > 0) { factor = 1.15; motivo = 'casi no devuelven: sube 15%'; }
        const cantidad = Math.ceil(vendidoPromedio * factor);
        if (cantidad > 0) out.push({ productoId, nombre: a.nombre, cantidad, motivo });
    }
    return out.sort((x, y) => y.cantidad - x.cantidad);
}

// ─────────────────────────────────────────────────────────────────────────────
// Control del vendedor
// ─────────────────────────────────────────────────────────────────────────────

export interface AnalisisVendedor {
    vendedor: string;
    despachos: number;
    liquidados: number;
    unidadesCargadas: number;
    unidadesDejadas: number;
    unidadesFaltantes: number;
    valorFaltante: number;
    descuadreEfectivo: number; // suma de (recibido − esperado); negativo = faltó plata
    tiendasVisitadas: number;
    alertas: string[];
}

export function analizarVendedores(despachos: Despacho[]): AnalisisVendedor[] {
    const mapa = new Map<string, AnalisisVendedor>();
    for (const d of despachos) {
        const key = (d.vendedor || 'Sin vendedor').trim() || 'Sin vendedor';
        const a = mapa.get(key) || {
            vendedor: key, despachos: 0, liquidados: 0, unidadesCargadas: 0, unidadesDejadas: 0,
            unidadesFaltantes: 0, valorFaltante: 0, descuadreEfectivo: 0, tiendasVisitadas: 0, alertas: [],
        };
        const r = resumenDespacho(d);
        a.despachos += 1;
        if (d.estado === 'liquidado') {
            a.liquidados += 1;
            a.unidadesFaltantes += r.faltanteUnidades;
            a.valorFaltante += r.faltanteValor;
            if (r.efectivoDiferencia !== null) a.descuadreEfectivo += r.efectivoDiferencia;
        }
        a.unidadesCargadas += r.totalCargado;
        a.unidadesDejadas += r.totalDejado;
        a.tiendasVisitadas += r.tiendasVisitadas;
        mapa.set(key, a);
    }
    for (const a of mapa.values()) {
        a.valorFaltante = redondear(a.valorFaltante);
        a.descuadreEfectivo = redondear(a.descuadreEfectivo);
        if (a.unidadesFaltantes > 0) a.alertas.push(`Faltaron ${a.unidadesFaltantes} unidades (${Math.round(a.valorFaltante).toLocaleString('es-CO')}) en los conteos de regreso.`);
        if (a.descuadreEfectivo < 0) a.alertas.push(`Entregó ${Math.round(-a.descuadreEfectivo).toLocaleString('es-CO')} menos de lo cobrado.`);
    }
    return Array.from(mapa.values()).sort((x, y) => y.unidadesDejadas - x.unidadesDejadas);
}

// ─────────────────────────────────────────────────────────────────────────────
// Pago del vendedor por período (2026-12-12): su % de cada ruta liquidada, diario/semanal/quincenal
// ─────────────────────────────────────────────────────────────────────────────

export type PeriodoPago = 'dia' | 'semana' | 'quincena' | 'pendiente';

/** Desde/hasta (YYYY-MM-DD) del período que contiene `hoy`. Semana = lunes a domingo; quincena = 1–15 o 16–fin. */
export function rangoPeriodo(periodo: PeriodoPago, hoy: string): { desde: string; hasta: string } {
    const [y, m, d] = hoy.split('-').map(Number);
    const f = (dt: Date) => fechaLocal(dt);
    if (periodo === 'dia') return { desde: hoy, hasta: hoy };
    if (periodo === 'semana') {
        const base = new Date(y, m - 1, d);
        const dow = (base.getDay() + 6) % 7; // 0 = lunes
        const lunes = new Date(y, m - 1, d - dow);
        const domingo = new Date(y, m - 1, d - dow + 6);
        return { desde: f(lunes), hasta: f(domingo) };
    }
    if (periodo === 'quincena') {
        if (d <= 15) return { desde: f(new Date(y, m - 1, 1)), hasta: f(new Date(y, m - 1, 15)) };
        return { desde: f(new Date(y, m - 1, 16)), hasta: f(new Date(y, m, 0)) };
    }
    return { desde: '0000-01-01', hasta: '9999-12-31' };
}

export interface RutaParaPagar {
    id: string;
    fecha: string;
    ruta: string;
    venta: number;
    pct: number;
    comision: number;
    pagadoEn?: string;
}
export interface PagoVendedor {
    vendedor: string;
    rutas: RutaParaPagar[];
    porPagar: number;
    yaPagado: number;
    idsPorPagar: string[];
}

/**
 * Lo que se le debe a un vendedor en el período: su % de la venta total de cada ruta LIQUIDADA.
 * Con 'pendiente' trae todo lo que no se le ha pagado, de cualquier fecha.
 */
export function pagoVendedor(despachos: Despacho[], vendedor: string, periodo: PeriodoPago, hoy: string): PagoVendedor {
    const { desde, hasta } = rangoPeriodo(periodo, hoy);
    const clave = vendedor.trim().toLowerCase();
    const rutas: RutaParaPagar[] = despachos
        .filter(d => d.estado === 'liquidado' && (d.vendedor || '').trim().toLowerCase() === clave)
        .filter(d => periodo === 'pendiente' ? !d.comisionPagadaEn : d.fecha >= desde && d.fecha <= hasta)
        .map(d => {
            const pct = d.comisionVendedorPct ?? COMISION_VENDEDOR_PCT;
            const u = utilidadRuta(resumenDespacho(d), pct);
            return { id: d.id, fecha: d.fecha, ruta: d.rutaNombre, venta: u.venta, pct, comision: u.comisionVendedor, pagadoEn: d.comisionPagadaEn };
        })
        .sort((a, b) => a.fecha.localeCompare(b.fecha));
    const porPagar = redondear(rutas.filter(r => !r.pagadoEn).reduce((s, r) => s + r.comision, 0));
    const yaPagado = redondear(rutas.filter(r => r.pagadoEn).reduce((s, r) => s + r.comision, 0));
    return { vendedor, rutas, porPagar, yaPagado, idsPorPagar: rutas.filter(r => !r.pagadoEn).map(r => r.id) };
}

/**
 * Comisión de rutas dentro de una quincena de Nómina (2026-12-12, Gonzalo): el vendedor gana su %
 * de cada ruta liquidada en el rango; lo que ya se le pagó desde Vendedores cuenta como anticipo.
 * En Nómina: ganado (se suma) − anticipos (se descuentan) = lo que falta pagarle.
 */
export interface ComisionQuincena {
    rutas: number;
    ganado: number;
    anticipos: number;
    porPagar: number;
    /** Rutas aún no pagadas: al guardar la nómina quedan cerradas como pagadas. */
    idsPorCerrar: string[];
}
export function comisionEnRango(despachos: Despacho[], vendedor: string, desde: string, hasta: string): ComisionQuincena {
    const clave = vendedor.trim().toLowerCase();
    const rutas = despachos.filter(d => d.estado === 'liquidado' && (d.vendedor || '').trim().toLowerCase() === clave && d.fecha >= desde && d.fecha <= hasta);
    let ganado = 0;
    let anticipos = 0;
    const idsPorCerrar: string[] = [];
    for (const d of rutas) {
        const c = utilidadRuta(resumenDespacho(d), d.comisionVendedorPct ?? COMISION_VENDEDOR_PCT).comisionVendedor;
        ganado += c;
        if (d.comisionPagadaEn) anticipos += Number(d.comisionPagadaMonto ?? c) || 0;
        else idsPorCerrar.push(d.id);
    }
    ganado = redondear(ganado);
    anticipos = redondear(anticipos);
    return { rutas: rutas.length, ganado, anticipos, porPagar: redondear(Math.max(0, ganado - anticipos)), idsPorCerrar };
}

// ─────────────────────────────────────────────────────────────────────────────
// Mapa: enlace de Google Maps con las paradas en orden
// ─────────────────────────────────────────────────────────────────────────────

export function enlaceRutaMaps(clientes: ClienteRef[]): string | null {
    const puntos = clientes
        .map(c => [c.direccion, c.ciudad].filter(Boolean).join(', ').trim() || '')
        .filter(Boolean);
    if (puntos.length === 0) return null;
    return 'https://www.google.com/maps/dir/' + puntos.map(p => encodeURIComponent(p)).join('/');
}

// ─────────────────────────────────────────────────────────────────────────────
// Construcción de despacho a partir de una ruta
// ─────────────────────────────────────────────────────────────────────────────

export function nuevoParada(c: { id: string; nombre: string }): ParadaDespacho {
    return { clienteId: c.id, clienteNombre: c.nombre, visitada: false, lineas: [], cobrado: 0, metodoCobro: 'efectivo' };
}

/** Pone en las paradas una línea por cada producto cargado (para llenar rápido dejado/recogido). */
export function sincronizarLineasConCarga(d: Despacho): Despacho {
    const paradas = d.paradas.map(p => {
        const lineas = [...p.lineas];
        for (const c of d.carga) {
            if (!lineas.some(l => l.productoId === c.productoId)) {
                lineas.push({
                    productoId: c.productoId, nombre: c.nombre, dejado: 0, recogido: 0, motivo: 'sobrante',
                    precioUnit: c.precioUnit, costoUnit: c.costoUnit,
                });
            }
        }
        return { ...p, lineas };
    });
    return { ...d, paradas };
}

// ─────────────────────────────────────────────────────────────────────────────
// Almacenamiento (localStorage + respaldo en la nube vía db.saveBackup)
// ─────────────────────────────────────────────────────────────────────────────

const LS_RUTAS = 'dp_rutas_reparto';
const LS_DESPACHOS = 'dp_despachos_reparto';
const CLOUD_RUTAS = 'rutas_reparto_rutas';
const CLOUD_DESPACHOS = 'rutas_reparto_despachos';

function leerLS<T>(key: string): T[] {
    try {
        const v = JSON.parse(localStorage.getItem(key) || '[]');
        return Array.isArray(v) ? v : [];
    } catch {
        return [];
    }
}

export function mezclarPorId<T extends { id: string; actualizadoEn?: number }>(a: T[], b: T[]): T[] {
    const m = new Map<string, T>();
    for (const x of [...a, ...b]) {
        if (!x || !x.id) continue;
        const prev = m.get(x.id);
        if (!prev || n(x.actualizadoEn) >= n(prev.actualizadoEn)) m.set(x.id, x);
    }
    return Array.from(m.values());
}

export const cargarRutasLocal = (): RutaReparto[] => leerLS<RutaReparto>(LS_RUTAS);
export const cargarDespachosLocal = (): Despacho[] => leerLS<Despacho>(LS_DESPACHOS);

export interface DbRespaldo {
    getBackup(key: string): Promise<any>;
    saveBackup(key: string, val: any): Promise<void>;
}

/**
 * Vendedores para escoger en Nuevo despacho y en la ruta (2026-12-12, pedido de Gonzalo).
 * Antes solo salían los trabajadores activos de Nómina: un vendedor escrito a mano
 * no volvía a aparecer. Ahora también salen los que ya están en rutas y despachos.
 */
export function nombresVendedores(trabajadores: string[], rutas: { vendedor?: string }[], despachos: { vendedor?: string }[]): string[] {
    const vistos = new Map<string, string>();
    for (const nombre of [...trabajadores, ...rutas.map(r => r.vendedor), ...despachos.map(d => d.vendedor)]) {
        const limpio = String(nombre || '').trim().replace(/\s+/g, ' ');
        const k = limpio.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
        if (limpio && !vistos.has(k)) vistos.set(k, limpio);
    }
    return [...vistos.values()].sort((a, b) => a.localeCompare(b, 'es'));
}

export async function cargarDesdeNube(dbx: DbRespaldo): Promise<{ rutas: RutaReparto[]; despachos: Despacho[] }> {
    let rutas = cargarRutasLocal();
    let despachos = cargarDespachosLocal();
    // Las tres consultas a la vez, no una tras otra (2026-12-12: con la nube caída tardaba el triple).
    // Despachos en filas propias (2026-11-19): ya no se pisan entre vendedores
    const [r, d, filas] = await Promise.allSettled([
        dbx.getBackup(CLOUD_RUTAS),
        dbx.getBackup(CLOUD_DESPACHOS),
        import('@/lib/despachos-nube').then(m => m.cargarDespachosNube()),
    ]);
    if (r.status === 'fulfilled' && Array.isArray(r.value)) rutas = mezclarPorId(rutas, r.value);
    if (d.status === 'fulfilled' && Array.isArray(d.value)) despachos = mezclarPorId(despachos, d.value);
    if (filas.status === 'fulfilled' && filas.value) despachos = mezclarPorId(despachos, filas.value);
    try { localStorage.setItem(LS_RUTAS, JSON.stringify(rutas)); } catch { /* lleno */ }
    try { localStorage.setItem(LS_DESPACHOS, JSON.stringify(despachos)); } catch { /* lleno */ }
    return { rutas, despachos };
}

export function guardarRutas(dbx: DbRespaldo | null, rutas: RutaReparto[]) {
    try { localStorage.setItem(LS_RUTAS, JSON.stringify(rutas)); } catch { /* lleno */ }
    if (dbx && rutas.length > 0) dbx.saveBackup(CLOUD_RUTAS, rutas).catch(() => {});
}

export function guardarDespachos(dbx: DbRespaldo | null, despachos: Despacho[]) {
    try { localStorage.setItem(LS_DESPACHOS, JSON.stringify(despachos)); } catch { /* lleno */ }
    // Bloque viejo: se sigue escribiendo para los aparatos que aún no se actualizan
    if (dbx && despachos.length > 0) dbx.saveBackup(CLOUD_DESPACHOS, despachos).catch(() => {});
    // Fila por despacho: lo de otro vendedor ya no se borra (2026-11-19)
    if (dbx) import('@/lib/despachos-nube').then(m => m.guardarDespachosNube(despachos)).catch(() => { /* se reintenta en el próximo guardado */ });
}
