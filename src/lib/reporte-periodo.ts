/** Reporte de lo registrado en un periodo: lo vendido contra lo pagado. No mira la Bóveda. */
import { dia, pagosDeProveedores } from '@/lib/capital-funcionar';

export type Periodo = 'dia' | 'semana' | 'quincena' | 'tres' | 'mes';
export const GRUPOS = ['Proveedores', 'Nómina', 'Arriendo y servicios', 'Familia', 'Otros'] as const;
export type Grupo = typeof GRUPOS[number];

type GastoR = Parameters<typeof pagosDeProveedores>[0][number];
type RecepcionR = Parameters<typeof pagosDeProveedores>[1][number];

const texto = (n: number) => new Date(n * 86400000).toISOString().slice(0, 10);

export function inicioDe(periodo: Periodo, hasta: string): string {
    const n = dia(hasta);
    if (periodo === 'dia') return hasta;
    if (periodo === 'semana') return texto(n - ((new Date(n * 86400000).getUTCDay() + 6) % 7));
    if (periodo === 'quincena') return `${hasta.slice(0, 8)}${Number(hasta.slice(8, 10)) <= 15 ? '01' : '16'}`;
    if (periodo === 'tres') return texto(n - 20);
    return `${hasta.slice(0, 8)}01`;
}

function grupoDe(g: GastoR): Grupo {
    if (/^n[oó]mina$/i.test(g.categoria || '')) return 'Nómina';
    if (g.categoria === 'Arriendo' || g.categoria === 'Servicios') return 'Arriendo y servicios';
    if (g.categoria === 'Familia') return 'Familia';
    return g.proveedorId ? 'Proveedores' : 'Otros';
}

/** Cada salida de plata anotada: los gastos pagados, más las facturas recibidas sin su gasto. */
export function salidas(gastos: GastoR[], recepciones: RecepcionR[]) {
    const deGastos = gastos
        .filter((g) => g.estado !== 'anulado' && g.estado !== 'pendiente')
        .map((g) => ({
            dia: dia(g.fecha), monto: Number(g.monto) || 0, grupo: grupoDe(g), caja: (g as { bovedaId?: string }).bovedaId || '',
            id: g.id, proveedorId: g.proveedorId || '', detalle: g.descripcion || '', soloFactura: false,
        }));
    const deFacturas = pagosDeProveedores(gastos, recepciones)
        .filter((p) => p.origen === 'recepcion')
        .map((p) => {
            const n = recepciones.find((r) => r.id === p.id)?.numeroFactura;
            return {
                dia: dia(p.fecha), monto: p.monto, grupo: 'Proveedores' as Grupo, caja: '',
                id: p.id, proveedorId: p.proveedorId, detalle: n ? `Factura #${n}` : 'Factura sin número', soloFactura: true,
            };
        });
    return [...deGastos, ...deFacturas];
}

export function reportePeriodo(ventas: Map<number, number>, pagos: ReturnType<typeof salidas>, desde: string, hasta: string) {
    const a = dia(desde), b = dia(hasta);
    const dias = Array.from({ length: Math.max(0, b - a + 1) }, (_, i) => {
        const d = a + i;
        return {
            fecha: texto(d),
            vendido: Math.round(ventas.get(d) || 0),
            pagado: Math.round(pagos.filter((p) => p.dia === d).reduce((s, p) => s + p.monto, 0)),
        };
    });
    const grupos = GRUPOS.map((grupo) => ({
        grupo,
        total: Math.round(pagos.filter((p) => p.grupo === grupo && p.dia >= a && p.dia <= b).reduce((s, p) => s + p.monto, 0)),
    }));
    const vendido = dias.reduce((s, d) => s + d.vendido, 0);
    const pagado = dias.reduce((s, d) => s + d.pagado, 0);
    return {
        dias, grupos, vendido, pagado, queda: vendido - pagado,
        diasConVenta: dias.filter((d) => d.vendido > 0).length,
        faltan: dias.filter((d) => d.vendido <= 0).map((d) => d.fecha),
    };
}

type Salida = ReturnType<typeof salidas>[number];

/** Lo que forma una línea del reporte, lo más grande primero; marca lo que parece anotado dos veces. */
export function detalleDe(pagos: Salida[], grupo: Grupo, desde: string, hasta: string) {
    const a = dia(desde), b = dia(hasta);
    return pagos.filter((p) => p.grupo === grupo && p.dia >= a && p.dia <= b)
        .sort((x, y) => y.monto - x.monto)
        .map((p) => ({
            ...p,
            fecha: texto(p.dia),
            repetido: p.monto > 0 && pagos.some((o) => o !== p && o.proveedorId === p.proveedorId && Math.abs(o.monto - p.monto) < 1
                && Math.abs(o.dia - p.dia) <= (p.proveedorId ? 3 : 0)),
        }));
}

/** Mercancía recibida sin gasto: no se cuenta como pagada hasta que el dueño diga si la pagó o la debe. */
export function porVerificar(pagos: Salida[], desde: string, hasta: string) {
    const a = dia(desde), b = dia(hasta);
    return pagos.filter((p) => p.soloFactura && p.dia >= a && p.dia <= b)
        .sort((x, y) => y.monto - x.monto)
        .map((p) => ({
            ...p,
            fecha: texto(p.dia),
            // Un gasto del mismo proveedor esos días puede ser esta misma compra con otro valor.
            gastoCercano: pagos.find((o) => !o.soloFactura && !!o.proveedorId && o.proveedorId === p.proveedorId && Math.abs(o.dia - p.dia) <= 3),
        }));
}

/** El gasto que se anota al verificar una factura: pagada, o pendiente si se quedó debiendo. */
export function gastoDeFactura(p: { fecha: string; monto: number; proveedorId: string }, numero: string | undefined, pagada: boolean, id: string) {
    return {
        id, descripcion: `Compra Mercancía: Factura #${numero || 'S/N'}`, monto: p.monto, categoria: 'Materia Prima' as const,
        fecha: `${p.fecha}T12:00:00.000Z`, estado: pagada ? 'pagado' as const : 'pendiente' as const,
        proveedorId: p.proveedorId, metodoPago: pagada ? 'efectivo' as const : 'credito' as const,
    };
}

/** Cuánto de lo pagado en el periodo se cargó a cada caja («» = no quedó anotada la caja). */
export function pagadoPorCaja(pagos: ReturnType<typeof salidas>, desde: string, hasta: string): [string, number][] {
    const a = dia(desde), b = dia(hasta);
    const mapa = new Map<string, number>();
    pagos.filter((p) => p.dia >= a && p.dia <= b).forEach((p) => mapa.set(p.caja, (mapa.get(p.caja) || 0) + p.monto));
    return [...mapa].map(([c, t]) => [c, Math.round(t)] as [string, number]).filter(([, t]) => t > 0).sort((x, y) => y[1] - x[1]);
}

/** «Gastos/Salidas» anotadas en Venta del Día dentro del periodo. */
export function salidasDeCaja(diarias: { fecha: string; cajas?: Record<string, string | number> }[], desde: string, hasta: string): number {
    return Math.round(diarias.filter((v) => v.fecha.slice(0, 10) >= desde && v.fecha.slice(0, 10) <= hasta)
        .reduce((s, v) => s + (Number(v.cajas?.['Gastos/Salidas']) || 0), 0));
}

/**
 * Cuánto quedaría en 15 días y en un mes al ritmo de las últimas 4 semanas:
 * venta promedio de los días anotados menos lo pagado por día. Con menos de 7 días anotados no hay cifra.
 */
export function ritmo(ventas: Map<number, number>, pagos: ReturnType<typeof salidas>, hoy: string) {
    const r = reportePeriodo(ventas, pagos, texto(dia(hoy) - 27), hoy);
    if (r.diasConVenta < 7) return null;
    const porDia = r.vendido / r.diasConVenta - r.pagado / 28;
    return { quincena: Math.round(porDia * 15), mes: Math.round(porDia * 30), diasConVenta: r.diasConVenta };
}
