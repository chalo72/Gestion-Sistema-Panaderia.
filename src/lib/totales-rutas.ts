/**
 * Totales de las rutas por período (2026-12-20, Gonzalo: "todavía no se muestran los valores totales").
 * Suma solo despachos liquidados; los que siguen en ruta se cuentan aparte.
 */
import { resumenDespacho, utilidadRuta, COMISION_VENDEDOR_PCT, fechaLocal, type Despacho } from '@/lib/rutas-reparto';
import { totalesRecibimiento } from '@/lib/recibimiento-ruta';

export type PeriodoTotales = 'dia' | 'hoy' | 'semana' | 'mes' | 'todo';

export interface TotalesRutas {
    rutas: number;          // liquidadas en el período
    enCurso: number;        // cargadas o en ruta (no suman plata)
    venta: number;          // tiendas + casa en casa + fiado
    tiendas: number;
    casa: number;
    fiado: number;
    regalado: number;       // a precio por mayor
    entregado: number;      // plata que entregaron los vendedores
    debiaEntregar: number;  // efectivo que debía llegar (lo fiado no es plata)
    vendedores: number;     // comisión de los vendedores
    gasolina: number;
    costoPan: number;
    utilidad: number;
    sinDetalle: number;            // rutas cerradas con plata entregada pero sin pan vendido anotado
    entregadoSinDetalle: number;   // plata de esas rutas (no se compara contra lo que debía entregar)
}

/** Plata que entregó el vendedor en un despacho (recibimiento o conteo viejo), o null si no se anotó. */
export function plataEntregada(d: Despacho): number | null {
    const v = d.recibimiento?.efectivoEntregado ?? d.efectivoRecibido;
    return v === undefined || v === null || !Number.isFinite(Number(v)) ? null : Number(v);
}

const r2 = (v: number) => Math.round(v * 100) / 100;
const n = (v: unknown) => { const x = Number(v); return Number.isFinite(x) ? x : 0; };

/** Desde/hasta (YYYY-MM-DD) del período que contiene `hoy`. Semana = lunes a domingo. */
export function rangoTotales(periodo: PeriodoTotales, hoy: string): { desde: string; hasta: string } {
    if (periodo === 'todo') return { desde: '0000-00-00', hasta: '9999-99-99' };
    if (periodo === 'hoy' || periodo === 'dia') return { desde: hoy, hasta: hoy };
    const [y, m, d] = hoy.split('-').map(Number);
    if (periodo === 'mes') return { desde: fechaLocal(new Date(y, m - 1, 1)), hasta: fechaLocal(new Date(y, m, 0)) };
    const dow = (new Date(y, m - 1, d).getDay() + 6) % 7; // 0 = lunes
    return { desde: fechaLocal(new Date(y, m - 1, d - dow)), hasta: fechaLocal(new Date(y, m - 1, d - dow + 6)) };
}

export function totalesRutas(despachos: Despacho[], desde: string, hasta: string): TotalesRutas {
    const t: TotalesRutas = {
        rutas: 0, enCurso: 0, venta: 0, tiendas: 0, casa: 0, fiado: 0, regalado: 0,
        entregado: 0, debiaEntregar: 0, vendedores: 0, gasolina: 0, costoPan: 0, utilidad: 0,
        sinDetalle: 0, entregadoSinDetalle: 0,
    };
    for (const d of despachos) {
        if (!d.fecha || d.fecha < desde || d.fecha > hasta) continue;
        if (d.estado !== 'liquidado') { t.enCurso++; continue; }
        const r = resumenDespacho(d);
        const entregadaRuta = plataEntregada(d) ?? 0;
        if (r.ventaTotal <= 0 && entregadaRuta > 0) {
            // No se contó el pan vendido: solo se sabe la plata. No se inventa venta ni ganancia.
            t.sinDetalle++; t.entregadoSinDetalle += entregadaRuta;
            continue;
        }
        t.rutas++;
        const u = utilidadRuta(r, d.comisionVendedorPct ?? COMISION_VENDEDOR_PCT, { gasolina: d.gasolina });
        t.venta += u.venta;
        t.vendedores += u.comisionVendedor;
        t.gasolina += u.gasolina;
        t.costoPan += u.costoPan;
        t.utilidad += u.utilidad;
        if (d.recibimiento) {
            const c = totalesRecibimiento(d.recibimiento).cuadre;
            t.tiendas += c.ventaTiendas; t.casa += c.ventaCasa; t.fiado += c.fiadoValor; t.regalado += c.regaloValor;
            t.debiaEntregar += c.entregar;
            t.entregado += n(d.recibimiento.efectivoEntregado ?? d.efectivoRecibido);
        } else {
            // ventaNeta ya incluye lo que quedó a crédito: se separa para que tiendas + casa + fiado = venta total
            t.tiendas += r.ventaNeta - r.porCobrarCredito; t.casa += r.ventaCasa; t.fiado += r.porCobrarCredito;
            t.debiaEntregar += r.cobradoEfectivo; // ya incluye la casa en casa en efectivo
            t.entregado += n(d.efectivoRecibido);
        }
    }
    for (const k of Object.keys(t) as (keyof TotalesRutas)[]) t[k] = r2(t[k]);
    return t;
}

/** Mueve la fecha ancla un día, una semana o un mes (dir = -1 atrás, +1 adelante). */
export function moverAncla(periodo: PeriodoTotales, ancla: string, dir: -1 | 1): string {
    if (periodo === 'todo') return ancla;
    const [y, m, d] = ancla.split('-').map(Number);
    if (periodo === 'mes') return fechaLocal(new Date(y, m - 1 + dir, 1));
    return fechaLocal(new Date(y, m - 1, d + dir * (periodo === 'semana' ? 7 : 1)));
}

const MESES = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre'];
const DIAS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const partes = (f: string) => { const [y, m, d] = f.split('-').map(Number); return { y, m, d, dow: new Date(y, m - 1, d).getDay() }; };

/** Texto del período que se está viendo: "lunes 21 de diciembre", "14 – 20 dic 2026", "diciembre 2026". */
export function etiquetaPeriodo(periodo: PeriodoTotales, ancla: string): string {
    if (periodo === 'todo') return 'Todas las fechas';
    const { desde, hasta } = rangoTotales(periodo, ancla);
    const a = partes(desde); const b = partes(hasta);
    if (periodo === 'mes') return `${MESES[a.m - 1]} ${a.y}`;
    if (periodo === 'semana') {
        const corto = (x: ReturnType<typeof partes>) => `${x.d} ${MESES[x.m - 1].slice(0, 3)}`;
        return `${corto(a)} – ${corto(b)} ${b.y}`;
    }
    return `${DIAS[a.dow]} ${a.d} de ${MESES[a.m - 1]}`;
}
