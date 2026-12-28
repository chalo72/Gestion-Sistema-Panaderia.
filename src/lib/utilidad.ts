/**
 * Cuánto quedó en los últimos 14 días completos, y en qué parte mejorar.
 * Ante la duda no infla la ganancia: de cada gasto toma el mayor entre lo anotado y lo que se debe pagar.
 */
import { dia, type Pago } from '@/lib/capital-funcionar';
import { ventaDesdeCuadre } from '@/lib/finanzas-personales';
import { diaDeLaCaja } from '@/lib/fecha-local';

export const DIAS = 14;
/** Con menos días de venta anotados no se da veredicto. */
export const DIAS_MINIMOS = 12;

interface Caja {
    estado?: string; fechaApertura?: string; fechaCierre?: string; deletedAt?: string;
    montoApertura?: number; montoCierre?: number; totalVentas?: number; totalCreditos?: number;
    movimientos?: { tipo?: string; monto?: number }[];
}
interface VentaDia { fecha: string; total: number; totalCredito?: number }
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
    for (const v of diarias) {
        const d = dia(v.fecha);
        const venta = (Number(v.total) || 0) - (Number(v.totalCredito) || 0);
        if (venta > 0) deCajas.set(d, Math.max(deCajas.get(d) || 0, venta));
    }
    return deCajas;
}

export function calcularUtilidad(p: {
    ventas: Map<number, number>;
    gastos: GastoMin[];
    pagos: Pago[];
    proveedores: { id: string; nombre: string }[];
    /** Lo que se debe pagar por quincena, de «Mi capital». */
    debe: { nomina: number; fijos: number; otros: number };
    hoy: string;
}) {
    const fin = dia(p.hoy); // hoy no entra: la caja todavía está abierta
    const enTramo = (d: number, atras: number) => d >= fin - DIAS * (atras + 1) && d < fin - DIAS * atras;
    const suma = (l: { monto: number }[]) => l.reduce((s, x) => s + (Number(x.monto) || 0), 0);
    const vendido = (atras: number) => {
        const dias = [...p.ventas].filter(([d]) => enTramo(d, atras));
        return { total: Math.round(dias.reduce((s, [, v]) => s + v, 0)), dias: dias.length };
    };
    const gastos = p.gastos.filter((g) => g.estado === 'pagado' && enTramo(dia(g.fecha), 0));
    const de = (...c: string[]) => suma(gastos.filter((g) => c.includes(g.categoria)));
    const anotadoOtros = suma(p.pagos.filter((x) => enTramo(dia(x.fecha), 0)))
        + suma(gastos.filter((g) => !g.proveedorId && ['Materia Prima', 'Mantenimiento', 'Otros'].includes(g.categoria)));
    const costos = {
        nomina: Math.max(de('Nómina'), p.debe.nomina),
        fijos: Math.max(de('Arriendo', 'Servicios'), p.debe.fijos),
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
                : utilidad < actual.total * 0.1 ? 'amarillo' : 'verde';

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
