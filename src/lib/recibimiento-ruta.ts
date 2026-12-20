/**
 * Recibimiento de la ruta (2026-12-12, pedido de Gonzalo).
 *
 * Cuando el vendedor regresa, en vez de anotar tienda por tienda y venta por venta,
 * se llena UNA tabla por pan:
 *   Llevó (sale solo) = Tiendas + Casa en casa + Fiado + Regalo + Devolvió (bueno o dañado)
 * - Tiendas y fiado van al precio por mayor; casa en casa al precio de público.
 * - El vendedor gana su % (20% por defecto) de TODA la venta de la ruta, igual que utilidadRuta
 *   (regla de Gonzalo, PR #61–#63). No se lo descuenta al regresar: entrega toda la plata y su %
 *   se le paga aparte en Vendedores (pago por período) o en Nómina.
 * - Lo devuelto bueno vuelve al inventario; lo fiado pasa a Créditos.
 *
 * Para no romper el historial, el resumen y el análisis de vendedores, el recibimiento se
 * convierte por dentro en paradas y ventas casa en casa "de resumen" (despachoDesdeRecibimiento).
 */
import type { Despacho, LineaCarga, ParadaDespacho, VentaCasa } from '@/lib/rutas-reparto';

export const COMISION_VENDEDOR_DEFECTO = 20;
/** Paradas de resumen: no son tiendas reales (no salen en el análisis de tiendas). */
export const PARADA_TIENDAS_RESUMEN = '__recibimiento_tiendas__';
export const PARADA_FIADO_RESUMEN = '__recibimiento_fiado__';
export const PARADA_REGALO_RESUMEN = '__recibimiento_regalo__';
export const esParadaResumen = (clienteId: string) => clienteId.startsWith('__recibimiento_');

export interface LineaRecibimiento {
    productoId: string;
    nombre: string;
    llevo: number;
    tiendas: number;
    casa: number;
    fiado: number;
    regalo: number;
    devuelto: number;  // bueno, vuelve al inventario
    danado: number;    // devuelto dañado (pérdida)
    precioMayor: number;
    precioPublico: number;
    costo: number;
}

export interface Recibimiento {
    lineas: LineaRecibimiento[];
    comisionPct: number;
    tiendasVisitadas?: number;
    /** A quién se le fió (tienda o persona) */
    fiadoA?: string;
    fiadoClienteId?: string;
    /** Para qué fue el regalo o la donación */
    notaRegalo?: string;
    /** Plata que entregó el vendedor (toda la cobrada; su % se le paga aparte) */
    efectivoEntregado?: number;
    cerradoEn?: number;
}

const num = (v: unknown) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };
const r2 = (v: number) => Math.round(v * 100) / 100;

/** Tabla inicial: una fila por pan cargado, con lo que ya se haya anotado en la ruta. */
export function recibimientoInicial(d: Despacho): Recibimiento {
    if (d.recibimiento) return d.recibimiento;
    const filas = new Map<string, LineaRecibimiento>();
    const fila = (c: Pick<LineaCarga, 'productoId' | 'nombre' | 'precioUnit' | 'costoUnit' | 'precioPublico'>) => {
        let f = filas.get(c.productoId);
        if (!f) {
            f = {
                productoId: c.productoId, nombre: c.nombre, llevo: 0, tiendas: 0, casa: 0, fiado: 0, regalo: 0,
                devuelto: 0, danado: 0, precioMayor: num(c.precioUnit), precioPublico: num(c.precioPublico) || num(c.precioUnit),
                costo: num(c.costoUnit),
            };
            filas.set(c.productoId, f);
        }
        return f;
    };
    for (const c of d.carga) fila(c).llevo += num(c.cantidad);
    // Si en la ruta ya se anotaron tiendas o casa en casa, se traen
    for (const p of d.paradas) for (const l of p.lineas) {
        const f = filas.get(l.productoId);
        if (f) f.tiendas += Math.max(0, num(l.dejado) - num(l.recogido));
    }
    for (const v of d.ventasCasa || []) {
        const f = filas.get(v.productoId);
        if (f) f.casa += num(v.cantidad);
    }
    return { lineas: [...filas.values()], comisionPct: d.comisionVendedorPct ?? COMISION_VENDEDOR_DEFECTO, tiendasVisitadas: d.paradas.filter(p => p.visitada).length || undefined };
}

export interface FilaCuadreRecibimiento extends LineaRecibimiento {
    contado: number;      // tiendas + casa + fiado + regalo + devuelto + dañado
    diferencia: number;   // llevó − contado (>0 falta pan, <0 sobra)
}

export interface CuadreRecibimiento {
    filas: FilaCuadreRecibimiento[];
    ventaTiendas: number;
    ventaCasa: number;
    fiadoValor: number;
    regaloValor: number;   // a precio por mayor (lo que se dejó de ganar)
    regaloCosto: number;
    danadoCosto: number;
    vendidoCobrado: number; // tiendas + casa (plata que debe llegar)
    ventaTotal: number;     // tiendas + casa + fiado (base de la comisión)
    comision: number;       // se le paga aparte (Vendedores / Nómina)
    entregar: number;       // = vendidoCobrado
    faltanUnidades: number;
    faltanValor: number;    // a precio por mayor
    sobranUnidades: number;
    cuadra: boolean;
    diferenciaEfectivo: number | null; // entregado − entregar
}

export function cuadrarRecibimiento(rec: Recibimiento): CuadreRecibimiento {
    let ventaTiendas = 0, ventaCasa = 0, fiadoValor = 0, regaloValor = 0, regaloCosto = 0, danadoCosto = 0;
    let faltanUnidades = 0, faltanValor = 0, sobranUnidades = 0;
    const filas = rec.lineas.map(l => {
        const contado = num(l.tiendas) + num(l.casa) + num(l.fiado) + num(l.regalo) + num(l.devuelto) + num(l.danado);
        const diferencia = num(l.llevo) - contado;
        ventaTiendas += num(l.tiendas) * num(l.precioMayor);
        ventaCasa += num(l.casa) * num(l.precioPublico);
        fiadoValor += num(l.fiado) * num(l.precioMayor);
        regaloValor += num(l.regalo) * num(l.precioMayor);
        regaloCosto += num(l.regalo) * num(l.costo);
        danadoCosto += num(l.danado) * num(l.costo);
        if (diferencia > 0) { faltanUnidades += diferencia; faltanValor += diferencia * num(l.precioMayor); }
        else if (diferencia < 0) sobranUnidades += -diferencia;
        return { ...l, contado, diferencia };
    });
    const vendidoCobrado = ventaTiendas + ventaCasa;
    const ventaTotal = vendidoCobrado + fiadoValor;
    const pct = Math.min(100, Math.max(0, Number(rec.comisionPct) || 0));
    const comision = r2(ventaTotal * pct / 100);
    const entregar = r2(vendidoCobrado);
    return {
        filas,
        ventaTiendas: r2(ventaTiendas), ventaCasa: r2(ventaCasa), fiadoValor: r2(fiadoValor),
        regaloValor: r2(regaloValor), regaloCosto: r2(regaloCosto), danadoCosto: r2(danadoCosto),
        vendidoCobrado: r2(vendidoCobrado), ventaTotal: r2(ventaTotal), comision, entregar,
        faltanUnidades, faltanValor: r2(faltanValor), sobranUnidades,
        cuadra: faltanUnidades === 0 && sobranUnidades === 0,
        diferenciaEfectivo: rec.efectivoEntregado === undefined ? null : r2(num(rec.efectivoEntregado) - entregar),
    };
}

/**
 * El despacho visto "como si" se hubiera anotado en la ruta: así el resumen, el historial
 * y el análisis de vendedores funcionan igual con el recibimiento rápido.
 */
export function despachoDesdeRecibimiento(d: Despacho): Despacho {
    const rec = d.recibimiento;
    if (!rec) return d;
    const c = cuadrarRecibimiento(rec);
    const linea = (l: LineaRecibimiento, cant: number, precio: number) => ({
        productoId: l.productoId, nombre: l.nombre, dejado: cant, recogido: 0, motivo: 'sobrante' as const,
        precioUnit: precio, costoUnit: l.costo,
    });
    const parada = (clienteId: string, clienteNombre: string, lineas: ParadaDespacho['lineas'], cobrado: number): ParadaDespacho => ({
        clienteId, clienteNombre, visitada: true, lineas: lineas.filter(x => x.dejado > 0), cobrado, metodoCobro: 'efectivo',
    });
    const paradas: ParadaDespacho[] = [
        parada(PARADA_TIENDAS_RESUMEN, 'Tiendas de la ruta', rec.lineas.map(l => linea(l, num(l.tiendas), l.precioMayor)), c.ventaTiendas),
        parada(rec.fiadoClienteId || PARADA_FIADO_RESUMEN, rec.fiadoA || 'Fiado', rec.lineas.map(l => linea(l, num(l.fiado), l.precioMayor)), 0),
        parada(PARADA_REGALO_RESUMEN, 'Regalos y donaciones', rec.lineas.map(l => linea(l, num(l.regalo), 0)), 0),
    ].filter(p => p.lineas.length > 0);
    const ventasCasa: VentaCasa[] = rec.lineas.filter(l => num(l.casa) > 0).map(l => ({
        id: `rec-${l.productoId}`, hora: '', productoId: l.productoId, nombre: l.nombre,
        cantidad: num(l.casa), precioUnit: l.precioPublico, costoUnit: l.costo, metodo: 'efectivo',
    }));
    return {
        ...d,
        paradas,
        ventasCasa,
        regreso: rec.lineas.map(l => ({ productoId: l.productoId, buenos: num(l.devuelto), danados: num(l.danado) })),
        efectivoRecibido: rec.efectivoEntregado === undefined ? d.efectivoRecibido : r2(num(rec.efectivoEntregado)),
        comisionVendedorPct: rec.comisionPct,
    };
}

/** Texto corto del recibimiento para el historial / WhatsApp. */
export function textoRecibimiento(d: Despacho, fmt: (n: number) => string): string {
    if (!d.recibimiento) return '';
    const c = cuadrarRecibimiento(d.recibimiento);
    let t = `🚚 ${/^\s*ruta\b/i.test(d.rutaNombre || '') ? d.rutaNombre.trim() : `Ruta ${d.rutaNombre}`} · ${d.vendedor} · ${d.fecha}\n`;
    for (const f of c.filas) {
        t += `• ${f.nombre}: llevó ${f.llevo}, tiendas ${f.tiendas}, casa ${f.casa}`;
        if (f.fiado) t += `, fiado ${f.fiado}`;
        if (f.regalo) t += `, regalo ${f.regalo}`;
        t += `, devolvió ${f.devuelto + f.danado}${f.diferencia > 0 ? ` ⚠️ faltan ${f.diferencia}` : ''}\n`;
    }
    t += `Tiendas ${fmt(c.ventaTiendas)} · Casa en casa ${fmt(c.ventaCasa)}\n`;
    t += `Entrega ${fmt(c.entregar)}${d.recibimiento.efectivoEntregado !== undefined ? ` · entregó ${fmt(d.recibimiento.efectivoEntregado)}` : ''}\n`;
    t += `Vendedor (${d.recibimiento.comisionPct}%) ganó ${fmt(c.comision)} · se le paga en Vendedores o Nómina`;
    if (c.fiadoValor) t += `\nFiado ${fmt(c.fiadoValor)}${d.recibimiento.fiadoA ? ` a ${d.recibimiento.fiadoA}` : ''}`;
    if (c.regaloValor) t += `\nRegalos ${fmt(c.regaloValor)}${d.recibimiento.notaRegalo ? ` (${d.recibimiento.notaRegalo})` : ''}`;
    return t;
}

// ─────────────────────────────────────────────────────────────────────────────
// Plata del recibimiento → caja "Rutas" (2026-12-18, Gonzalo: AUTORIZO)
// ─────────────────────────────────────────────────────────────────────────────

export interface CajaAbiertaRef { id: string; cajaNombre?: string; estado?: string; fechaApertura: string }

const diaLocalDe = (iso: string) => {
    const d = new Date(iso);
    if (isNaN(d.getTime())) return '';
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const nombreNorm = (s?: string) => String(s || '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

/** Cajas abiertas HOY (nunca una de días anteriores: regla de caja-cerrada-no-se-reabre). */
export function cajasAbiertasHoy<T extends CajaAbiertaRef>(cajas: T[], ahora: Date = new Date()): T[] {
    const hoy = diaLocalDe(ahora.toISOString());
    return cajas.filter(c => (c.estado ?? 'abierta') === 'abierta' && diaLocalDe(c.fechaApertura) === hoy);
}

/** La caja de las rutas abierta hoy: se llama "Rutas" (o lleva "ruta" en el nombre). */
export function cajaRutasAbierta<T extends CajaAbiertaRef>(cajas: T[], ahora: Date = new Date()): T | null {
    const hoy = cajasAbiertasHoy(cajas, ahora);
    return hoy.find(c => nombreNorm(c.cajaNombre) === 'rutas')
        || hoy.find(c => /\bruta/.test(nombreNorm(c.cajaNombre)))
        || null;
}

/** Motivo del ingreso en la caja: se ve en Control de Caja y en el Libro de Caja. */
export function motivoIngresoRuta(d: Pick<Despacho, 'rutaNombre' | 'vendedor' | 'fecha'>): string {
    const ruta = /^\s*ruta\b/i.test(d.rutaNombre || '') ? d.rutaNombre.trim() : `Ruta ${d.rutaNombre}`;
    return `${ruta} · ${d.vendedor} · ${d.fecha}`;
}

// ─────────────────────────────────────────────────────────────────────────────
// Totales del recibimiento en unidades y plata (2026-12-20, Gonzalo: "los valores totales")
// ─────────────────────────────────────────────────────────────────────────────

export interface TotalesRecibimiento {
    unidades: { llevo: number; tiendas: number; casa: number; fiado: number; regalo: number; devuelto: number; danado: number; vendidas: number };
    valorLlevado: number;   // lo que llevó, a precio por mayor
    cuadre: CuadreRecibimiento;
    entregado: number | null;
}

export function totalesRecibimiento(rec: Recibimiento): TotalesRecibimiento {
    const u = { llevo: 0, tiendas: 0, casa: 0, fiado: 0, regalo: 0, devuelto: 0, danado: 0, vendidas: 0 };
    let valorLlevado = 0;
    for (const l of rec.lineas) {
        u.llevo += num(l.llevo); u.tiendas += num(l.tiendas); u.casa += num(l.casa); u.fiado += num(l.fiado);
        u.regalo += num(l.regalo); u.devuelto += num(l.devuelto); u.danado += num(l.danado);
        valorLlevado += num(l.llevo) * num(l.precioMayor);
    }
    u.vendidas = u.tiendas + u.casa + u.fiado;
    return {
        unidades: u, valorLlevado: r2(valorLlevado), cuadre: cuadrarRecibimiento(rec),
        entregado: rec.efectivoEntregado === undefined ? null : r2(num(rec.efectivoEntregado)),
    };
}
