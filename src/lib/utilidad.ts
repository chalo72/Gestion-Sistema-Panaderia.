/**
 * Cuánto quedó en los últimos 14 días completos, y en qué parte mejorar.
 * Ante la duda no infla la ganancia: de cada gasto toma el mayor entre lo anotado y lo que se debe pagar.
 */
import { dia, estaPagado, fijosDeGastos, type Pago } from '@/lib/capital-funcionar';
import { ventaDesdeCuadre } from '@/lib/finanzas-personales';
import { diaDeLaCaja } from '@/lib/fecha-local';
import { normalizarCategoriaGasto } from '@/lib/gasto-categoria-inferencia';

export const DIAS = 14;
/** Con menos días de venta anotados no se da veredicto. */
export const DIAS_MINIMOS = 12;

interface Caja {
    estado?: string; fechaApertura?: string; fechaCierre?: string; deletedAt?: string;
    montoApertura?: number; montoCierre?: number; totalVentas?: number; totalCreditos?: number;
    movimientos?: { id?: string; tipo?: string; monto?: number; motivo?: string; concepto?: string }[];
}
interface VentaDia { fecha: string; total: number; totalCredito?: number; aparte?: boolean }
interface GastoMin { monto: number; fecha: string; estado: string; categoria: string; proveedorId?: string }

/** Venta de contado por día: lo mayor entre los cierres de caja y «Ventas del día». */
export function ventasPorDia(cajas: Caja[], diarias: VentaDia[]): Map<number, number> {
    const deCajas = new Map<number, number>();
    for (const c of cajas) {
        if (c.estado !== 'cerrada' || c.deletedAt) continue;
        const pos = (Number(c.totalVentas) || 0) - (Number(c.totalCreditos) || 0);
        const venta = Math.max(pos, ventaDesdeCuadre(c));
        const d = dia(diaDeLaCaja(c));
        if (venta > 0) deCajas.set(d, (deCajas.get(d) || 0) + venta);
    }
    // Los registros a mano de un mismo día (turnos, cajas que faltaban) se suman entre sí.
    const aMano = new Map<number, number>();
    const aparte = new Map<number, number>(); // otro turno de una caja que ya cerró
    for (const v of diarias) {
        const d = dia(v.fecha);
        const venta = (Number(v.total) || 0) - (Number(v.totalCredito) || 0);
        const suma = v.aparte ? aparte : aMano;
        if (venta > 0) suma.set(d, (suma.get(d) || 0) + venta);
    }
    for (const [d, venta] of aMano) deCajas.set(d, Math.max(deCajas.get(d) || 0, venta));
    for (const [d, venta] of aparte) deCajas.set(d, (deCajas.get(d) || 0) + venta);
    return deCajas;
}

/**
 * La venta de cada día para toda la app: cierres de caja y «Ventas del día», y si la registradora
 * tiene más ese día (caja todavía abierta), manda la registradora. Nunca se suman las dos.
 */
export function ventasReales(cajas: Caja[], diarias: VentaDia[], tickets: { fecha?: string; total?: number; metodoPago?: string }[]): Map<number, number> {
    const porDia = ventasPorDia(cajas, diarias);
    const deTickets = new Map<number, number>();
    for (const t of tickets) {
        const d = dia(t.fecha || '');
        if (!Number.isFinite(d) || t.metodoPago === 'credito') continue;
        deTickets.set(d, (deTickets.get(d) || 0) + (Number(t.total) || 0));
    }
    for (const [d, v] of deTickets) if (v > (porDia.get(d) || 0)) porDia.set(d, v);
    return porDia;
}

/**
 * «Ventas del día» guarda la venta ya sin las salidas de caja y el cierre de caja la trae completa.
 * Para una cuenta que luego resta los gastos, se le devuelven antes de comparar (así no se suman dos veces).
 */
export const conSalidas = <T extends { total: number; cajas?: Record<string, string | number> }>(diarias: T[]): T[] =>
    diarias.map((v) => ({ ...v, total: (Number(v.total) || 0) + (Number(v.cajas?.['Gastos/Salidas']) || 0) }));

/** Suma entre dos fechas AAAA-MM-DD, incluidas (se compara el texto: «…-31» sirve para cualquier mes). */
export function ventasEntre(porDia: Map<number, number>, desde: string, hasta: string): number {
    let total = 0;
    for (const [d, v] of porDia) {
        const f = new Date(d * 86400000).toISOString().slice(0, 10);
        if (f >= desde && f <= hasta) total += v;
    }
    return Math.round(total);
}

/**
 * Plata que salió de las cajas sin quedar como gasto: no se resta (puede ser un retiro), pero se avisa.
 */
export function salidasSinAnotar(cajas: Caja[], hoy: string): number {
    const fin = dia(hoy);
    return cajas
        .filter((c) => !c.deletedAt && dia(diaDeLaCaja(c)) >= fin - DIAS && dia(diaDeLaCaja(c)) < fin)
        .flatMap((c) => c.movimientos || [])
        .filter((m) => m.tipo === 'salida' && !m.id?.startsWith('gasto-'))
        .filter((m) => !/pr[eé]stamo|devoluci[oó]n|traslado/i.test(`${m.motivo || ''} ${m.concepto || ''}`))
        .reduce((s, m) => s + (Number(m.monto) || 0), 0);
}

export function calcularUtilidad(p: {
    ventas: Map<number, number>;
    gastos: GastoMin[];
    pagos: Pago[];
    proveedores: { id: string; nombre: string }[];
    /** Lo que se debe pagar por quincena, de «Mi capital». */
    debe: { nomina: number; fijos: number; otros: number };
    hoy: string;
    /** Falta nómina, arriendo o insumos: no se puede decir «Vas bien». */
    incompleto?: boolean;
}) {
    const fin = dia(p.hoy); // hoy no entra: la caja todavía está abierta
    const enTramo = (d: number, atras: number) => d >= fin - DIAS * (atras + 1) && d < fin - DIAS * atras;
    const suma = (l: { monto: number }[]) => l.reduce((s, x) => s + (Number(x.monto) || 0), 0);
    const vendido = (atras: number) => {
        const dias = [...p.ventas].filter(([d]) => enTramo(d, atras));
        return { total: Math.round(dias.reduce((s, [, v]) => s + v, 0)), dias: dias.length };
    };
    const gastos = p.gastos.filter((g) => estaPagado(g) && enTramo(dia(g.fecha), 0));
    // Las categorías viejas («Insumos», «Empaques»...) cuentan como su equivalente de hoy.
    const categoria = (g: GastoMin) => (g.categoria === 'Venta' ? '' : normalizarCategoriaGasto(g.categoria));
    const de = (...c: string[]) => suma(gastos.filter((g) => c.includes(categoria(g))));
    const anotadoOtros = suma(p.pagos.filter((x) => enTramo(dia(x.fecha), 0)))
        + suma(gastos.filter((g) => !g.proveedorId && ['Materia Prima', 'Productos', 'Mantenimiento', 'Otros'].includes(categoria(g))));
    const costos = {
        nomina: Math.max(de('Nómina'), p.debe.nomina),
        // Arriendo, luz o banco se pagan una vez al mes: se mira el mes y se toma la mitad.
        fijos: Math.max(fijosDeGastos(p.gastos.map((g) => ({ ...g, categoria: categoria(g) })), p.hoy), p.debe.fijos),
        otros: Math.max(anotadoOtros, p.debe.otros),
    };
    const actual = vendido(0);
    const antes = vendido(1);
    const gastado = costos.nomina + costos.fijos + costos.otros;
    const utilidad = Math.round(actual.total - gastado);
    const casa = de('Familia');
    const color: 'sin-datos' | 'rojo' | 'amarillo' | 'verde' =
        actual.dias < DIAS_MINIMOS ? 'sin-datos'
            : utilidad < 0 ? 'rojo'
                : p.incompleto || utilidad < actual.total * 0.1 ? 'amarillo' : 'verde';

    const mejorar: string[] = [];
    const pesos = (n: number) => `$ ${Math.round(n).toLocaleString('es-CO')}`;
    if (color !== 'sin-datos') {
        if (antes.dias >= DIAS_MINIMOS && actual.total < antes.total * 0.95) {
            mejorar.push(`Vendiste ${pesos(antes.total - actual.total)} menos que en los 14 días anteriores.`);
        }
        const partes = ([['La nómina', costos.nomina], ['Arriendo y servicios', costos.fijos], ['Proveedores y otros', costos.otros]] as const)
            .filter(([, v]) => v > 0)
            .sort((a, b) => b[1] - a[1]);
        if (partes.length) mejorar.push(`Lo que más pesa: ${partes[0][0].toLowerCase()}, ${Math.round((partes[0][1] / actual.total) * 100)} de cada 100 pesos que vendes.`);
    }
    for (const prov of p.proveedores) {
        const suyos = p.pagos.filter((x) => x.proveedorId === prov.id);
        const ahora = suma(suyos.filter((x) => enTramo(dia(x.fecha), 0)));
        const previo = suma(suyos.filter((x) => enTramo(dia(x.fecha), 1)));
        if (previo > 0 && ahora > previo * 1.2) mejorar.push(`A ${prov.nombre} le pagaste ${pesos(ahora - previo)} más que antes.`);
    }
    return { ventas: actual.total, diasConVenta: actual.dias, costos, gastado, utilidad, casa, color, mejorar };
}
