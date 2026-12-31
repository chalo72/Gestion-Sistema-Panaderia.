/**
 * «Por pagar con fecha» y «Cierre del mes», con lo que ya está anotado.
 */
import { dia, estaPagado, repiteNomina, type Pago } from '@/lib/capital-funcionar';
import { claveCicloCompromiso, diasObjetivoCompromiso, esCompromisoYaEnNomina } from '@/lib/finanzas-personales';
import { normalizarCategoriaGasto } from '@/lib/gasto-categoria-inferencia';
import { leerChulos } from '@/lib/chulo';
import { limiteDe, proveedorDe, proximosPagos, type Presupuesto } from '@/lib/presupuesto';
import type { CompromisoFijo } from '@/types';

interface GastoMin {
    id: string; descripcion?: string; monto: number; fecha: string;
    estado?: string; categoria: string; proveedorId?: string;
}

export interface PorPagar {
    id: string;
    nombre: string;
    monto: number;
    /** AAAA-MM-DD */
    fecha: string;
    tipo: 'deuda' | 'fijo' | 'presupuesto' | 'costumbre';
    /** Solo en los fijos: con qué se marca como pagado. */
    compromisoId?: string;
    ciclo?: string;
    /** Deuda con un pago posterior igual: no se suma, se avisa. */
    pagadaEl?: string;
}

// Una fecha mal escrita (viene de fotos de facturas) da '' en vez de tumbar la pantalla.
const aDia = (n: number) => (Number.isFinite(n) ? new Date(n * 86400000).toISOString().slice(0, 10) : '');
const categoriaDe = (c: string) => normalizarCategoriaGasto(c as never) as string;
const APARTE = ['Nómina', 'Arriendo', 'Servicios', 'Familia'];

/** ¿Este gasto es el pago de este fijo? Por nombre (palabra completa) o mismo valor en la misma categoría. */
function pagaElFijo(g: GastoMin, c: CompromisoFijo): boolean {
    const nombre = plano(c.nombre || '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const cat = categoriaDe(c.categoria);
    const suCategoria = categoriaDe(g.categoria);
    // «Agua cristal» comprada a un proveedor no es el recibo del agua.
    if (nombre && new RegExp(`(^|[^a-z0-9])${nombre}($|[^a-z0-9])`).test(plano(g.descripcion || ''))
        && (suCategoria === cat || (!g.proveedorId && suCategoria !== 'Materia Prima' && suCategoria !== 'Productos'))) return true;
    return Number(g.monto) === Number(c.monto) && suCategoria === cat
        && (cat === 'Arriendo' || cat === 'Servicios' || !g.proveedorId);
}
const plano = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
export const DIAS_ADELANTE = 15;
const mismaQuincena = (a: string, b: string) => a.slice(0, 7) === b.slice(0, 7) && (Number(a.slice(8)) <= 15) === (Number(b.slice(8)) <= 15);

export function porPagar(p: {
    gastos: GastoMin[];
    pagos: Pago[];
    proveedores: { id: string; nombre: string }[];
    compromisos: CompromisoFijo[];
    trabajadores: { nombre: string; estado?: string }[];
    hoy: string;
    presupuestos?: Presupuesto[];
    temporadaBaja?: boolean;
    /** Cuánto mirar hacia adelante. */
    dias?: number;
}): PorPagar[] {
    const hoy = dia(p.hoy);
    const fin = hoy + (p.dias ?? DIAS_ADELANTE);
    const nombreProveedor = (id?: string) => p.proveedores.find((x) => x.id === id)?.nombre;

    // 1. Lo anotado como pendiente (compras a crédito). No se sabe el plazo: la fecha es desde cuándo se debe.
    // Pagar desde Gastos crea otro registro y deja el pendiente: ese pago se reconoce por proveedor y valor.
    const usados = new Set<string>();
    const deudas: PorPagar[] = p.gastos
        .filter((g) => g.estado === 'pendiente' && Number(g.monto) > 0)
        .map((g) => {
            const pago = p.pagos.find((x) => !usados.has(x.id) && !!g.proveedorId && x.proveedorId === g.proveedorId
                && Math.abs(x.monto - Number(g.monto)) < 1 && dia(x.fecha) >= dia(g.fecha));
            if (pago) usados.add(pago.id);
            return {
                id: g.id, tipo: 'deuda', monto: Number(g.monto), fecha: aDia(dia(g.fecha)),
                nombre: nombreProveedor(g.proveedorId) || g.descripcion || 'Sin nombre',
                pagadaEl: pago ? aDia(dia(pago.fecha)) : undefined,
            };
        });

    // 2. Arriendo, servicios y cuotas: este mes (vencidos incluidos) y el que viene.
    const fijos: PorPagar[] = [];
    // El gasto de un chulito paga solo el vencimiento que se marcó, no otro por parecido.
    const chulos = leerChulos(p.compromisos);
    const deChulo = new Set(chulos.map((x) => x.gastoId));
    const base = new Date(`${p.hoy}T12:00:00`);
    for (const c of p.compromisos) {
        if (!c.activo || c.esPropietario || esCompromisoYaEnNomina(c) || repiteNomina(c, p.trabajadores)) continue;
        const pagados = new Set(c.ciclosPagados || []);
        for (const mes of [0, 1]) {
            const cuando = new Date(base.getFullYear(), base.getMonth() + mes, 1, 12);
            const dias = diasObjetivoCompromiso(c, cuando.getFullYear(), cuando.getMonth());
            for (const d of dias) {
                const fecha = `${cuando.getFullYear()}-${String(cuando.getMonth() + 1).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
                const ciclo = claveCicloCompromiso(c, cuando, d);
                if (dia(fecha) > fin || pagados.has(ciclo)) continue;
                const anotado = p.gastos.some((g) => estaPagado(g) && (deChulo.has(g.id)
                    ? chulos.some((x) => x.gastoId === g.id && x.compromisoId === c.id && x.vence === fecha)
                    // A mano: a 7 días del vencimiento, o en su quincena si ahí vence una sola vez.
                    : (Math.abs(dia(g.fecha) - dia(fecha)) <= 7 || (dias.filter((o) => (o <= 15) === (d <= 15)).length === 1 && mismaQuincena(aDia(dia(g.fecha)), fecha)))
                        && pagaElFijo(g, c)));
                if (!anotado) fijos.push({ id: `${c.id}-${ciclo}`, tipo: 'fijo', nombre: c.nombre, monto: Number(c.monto) || 0, fecha, compromisoId: c.id, ciclo });
            }
        }
    }

    // 3. Lo presupuestado con día de llegada. Una compra a crédito del MISMO periodo ya lo cubre:
    //    se descuenta para no sumarlo dos veces. Las deudas de otros periodos no tocan lo que viene.
    const porDescontar = deudas
        .filter((d) => !d.pagadaEl)
        .map((d) => ({ prov: p.gastos.find((g) => g.id === d.id)?.proveedorId, fecha: dia(d.fecha), queda: d.monto }));
    const planeado: PorPagar[] = [];
    for (const x of proximosPagos(p.presupuestos || [], p.pagos, p.proveedores, p.hoy, !!p.temporadaBaja, fin).sort((a, b) => a.fecha.localeCompare(b.fecha))) {
        let monto = x.monto;
        for (const d of porDescontar) {
            if (!x.proveedorId || d.prov !== x.proveedorId || !Number.isFinite(d.fecha) || d.fecha < x.periodo.desde || d.fecha > x.periodo.hasta) continue;
            const usa = Math.min(d.queda, monto);
            d.queda -= usa;
            monto -= usa;
        }
        if (monto > 0) planeado.push({ id: x.id, tipo: 'presupuesto', nombre: x.nombre, monto, fecha: x.fecha });
    }
    const conDia = new Set((p.presupuestos || []).filter((x) => x.diaPago && limiteDe(x, !!p.temporadaBaja)).map((x) => proveedorDe(x, p.proveedores)?.id));

    // 4. Proveedores que cobran seguido: cuándo suele tocar, según lo pagado en 8 semanas.
    const costumbre: PorPagar[] = [];
    for (const prov of p.proveedores) {
        if (conDia.has(prov.id) || p.gastos.some((g) => g.estado === 'pendiente' && g.proveedorId === prov.id)) continue;
        const porDia = new Map<number, number>();
        for (const x of p.pagos) {
            const d = dia(x.fecha);
            if (x.proveedorId === prov.id && d <= hoy && d > hoy - 56) porDia.set(d, (porDia.get(d) || 0) + x.monto);
        }
        const dias = [...porDia.keys()].sort((a, b) => a - b);
        if (dias.length < 3) continue;
        const ultimo = dias[dias.length - 1];
        const cada = Math.round((ultimo - dias[0]) / (dias.length - 1));
        const toca = ultimo + cada;
        // Menos de 5 días no es una costumbre; si ya pasó más de un ciclo, dejó de venir.
        if (cada < 5 || toca > fin || toca < hoy - cada) continue;
        const promedio = Math.round([...porDia.values()].reduce((s, v) => s + v, 0) / dias.length);
        costumbre.push({ id: prov.id, tipo: 'costumbre', nombre: prov.nombre, monto: promedio, fecha: aDia(Math.max(toca, hoy)) });
    }

    return [...deudas, ...fijos, ...planeado, ...costumbre].sort((a, b) => a.fecha.localeCompare(b.fecha));
}

/**
 * Arriendo, servicios y cuotas que vencen en una quincena (también de meses pasados).
 * `falta`: sin pagar. `enOtra`: pagado fuera de la quincena o marcado sin anotar el gasto.
 */
export function fijosDeQuincena(p: Parameters<typeof porPagar>[0] & { mes: string; desde: number; hasta: number }) {
    const vencen = (gastos: GastoMin[], compromisos: CompromisoFijo[]) =>
        porPagar({ ...p, gastos, compromisos, hoy: `${p.mes}-01`, dias: 31, presupuestos: [] })
            .filter((x) => x.tipo === 'fijo' && x.fecha.startsWith(p.mes) && Number(x.fecha.slice(8)) >= p.desde && Number(x.fecha.slice(8)) <= p.hasta);
    const aqui = p.gastos.filter((g) => {
        const f = aDia(dia(g.fecha));
        return f.startsWith(p.mes) && Number(f.slice(8)) >= p.desde && Number(f.slice(8)) <= p.hasta;
    });
    const sinPagar = vencen(p.gastos, p.compromisos);
    const sinSuGasto = vencen(aqui, p.compromisos.map((c) => ({ ...c, ciclosPagados: [] })));
    const deChulo = new Set(leerChulos(p.compromisos).map((x) => x.gastoId));
    // Pagado tarde (o temprano) pero dentro de la misma quincena: ya está restado aquí.
    // Solo cuando el fijo vence una vez en la quincena, para que un pago no cubra dos.
    const pagadoAqui = (x: PorPagar) => {
        const c = p.compromisos.find((k) => k.id === x.compromisoId);
        return !!c && sinSuGasto.filter((y) => y.compromisoId === x.compromisoId).length === 1
            && aqui.some((g) => estaPagado(g) && !deChulo.has(g.id) && pagaElFijo(g, c));
    };
    const falta = sinPagar.filter((x) => !pagadoAqui(x));
    const enOtra = sinSuGasto.filter((x) => !pagadoAqui(x) && !sinPagar.some((f) => f.id === x.id));
    return { falta, enOtra };
}

export interface ResumenMes {
    ventas: number;
    diasConVenta: number;
    nomina: number;
    fijos: number;
    proveedores: number;
    otros: number;
    mejoras: number;
    gastado: number;
    resultado: number;
    casa: number;
    /** Registros con la fecha mal escrita: no entran en ningún mes. */
    sinFecha: number;
}

export type Quincena = 1 | 2;

/** Días que cubre cada quincena: 1 al 15 y 16 a fin de mes. */
export function rangoQuincena(mes: string, q: Quincena): { desde: number; hasta: number } {
    const [a, m] = mes.split('-').map(Number);
    return q === 1 ? { desde: 1, hasta: 15 } : { desde: 16, hasta: new Date(Date.UTC(a, m, 0)).getUTCDate() };
}

export function quincenaAnterior(mes: string, q: Quincena): { mes: string; q: Quincena } {
    if (q === 2) return { mes, q: 1 };
    const [a, m] = mes.split('-').map(Number);
    return { mes: new Date(Date.UTC(a, m - 2, 1)).toISOString().slice(0, 7), q: 2 };
}

/** El mes AAAA-MM (o una parte), solo con lo anotado. */
export function cierreDelMes(p: {
    mes: string;
    ventas: Map<number, number>;
    gastos: GastoMin[];
    pagos: Pago[];
    desdeDia?: number;
    hastaDia?: number;
}): ResumenMes {
    const desde = p.desdeDia ?? 1;
    const hasta = p.hastaDia ?? 31;
    const enMes = (fecha: string) => {
        const d = aDia(dia(fecha));
        return d.startsWith(p.mes) && Number(d.slice(8)) >= desde && Number(d.slice(8)) <= hasta;
    };
    const delMes = [...p.ventas].filter(([d]) => enMes(aDia(d)));
    const suma = (l: { monto: number }[]) => Math.round(l.reduce((s, x) => s + (Number(x.monto) || 0), 0));
    const gastos = p.gastos.filter((g) => estaPagado(g) && g.fecha && enMes(g.fecha) && g.categoria !== 'Venta');
    const de = (...c: string[]) => suma(gastos.filter((g) => c.includes(categoriaDe(g.categoria))));
    // Un gasto viejo («nomina») con proveedor ya cuenta arriba: aquí no se repite.
    const apartados = new Set(p.gastos.filter((g) => APARTE.includes(categoriaDe(g.categoria))).map((g) => g.id));
    const sinFecha = new Set([...p.gastos.filter(estaPagado), ...p.pagos].filter((x) => !Number.isFinite(dia(x.fecha))).map((x) => x.id)).size;
    const ventas = Math.round(delMes.reduce((s, [, v]) => s + v, 0));
    const nomina = de('Nómina');
    const fijos = de('Arriendo', 'Servicios');
    const proveedores = suma(p.pagos.filter((x) => !apartados.has(x.id) && enMes(x.fecha)));
    const sueltos = gastos.filter((g) => !g.proveedorId && !APARTE.includes(categoriaDe(g.categoria)));
    const mejoras = suma(sueltos.filter((g) => categoriaDe(g.categoria) === 'Mantenimiento'));
    const otros = suma(sueltos) - mejoras;
    const gastado = nomina + fijos + proveedores + mejoras + otros;
    return { ventas, diasConVenta: delMes.length, nomina, fijos, proveedores, mejoras, otros, gastado, resultado: ventas - gastado, casa: de('Familia'), sinFecha };
}
