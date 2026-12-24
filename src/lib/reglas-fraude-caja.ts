/**
 * Reglas del vigilante de caja SOBRE LOS DATOS (ventas + cajas). No miran video.
 *
 * Son funciones puras: reciben ventas y cajas, devuelven "hallazgos" para que
 * Gonzalo los revise. Un hallazgo NUNCA acusa a nadie: dice qué patrón se ve,
 * con qué números, y siempre hay que cruzarlo con el cuadre y (si hay) el video.
 *
 * Las situaciones salen de listas abiertas de fraude de cajeros (policía, auditoría
 * de EE. UU.) y de lo que enseñó Gonzalo. Ver catalogo-situaciones-caja.ts.
 */
import { ymdLocal } from '@/lib/fecha-local';

export type GravedadHallazgo = 'ojo' | 'alta';

export type Hallazgo = {
    regla: ReglaId;
    gravedad: GravedadHallazgo;
    quien: string;
    titulo: string;
    detalle: string;
    /** Días (AAAA-MM-DD) o cajas involucradas, para poder abrir el clip/cuadre de ese momento. */
    dias: string[];
};

export type ReglaId = 'faltantes_repetidos' | 'retiros_sospechosos' | 'ventas_en_cero' | 'ventas_fuera_de_horario';

export type VentaMin = {
    id: string;
    cajaId?: string;
    total: number;
    items?: unknown[];
    metodoPago?: string;
    vendedoraNombre?: string;
    usuarioId?: string;
    fecha: string;
};

export type MovimientoMin = { tipo?: string; monto?: number; motivo?: string; fecha?: string };

export type CajaMin = {
    id: string;
    fechaApertura: string;
    fechaCierre?: string;
    montoApertura?: number;
    montoCierre?: number | null;
    estado?: string;
    vendedoraNombre?: string;
    usuarioId?: string;
    cajaNombre?: string;
    movimientos?: MovimientoMin[];
};

export type OpcionesReglas = {
    /** Faltante pequeño que se perdona (monedas, redondeos). */
    tolerancia: number;
    /** Cuántos días hacia atrás mirar los faltantes repetidos. */
    ventanaDias: number;
    /** Cuántos faltantes en la ventana para avisar. */
    faltantesParaAvisar: number;
    /** Retiros de una misma persona en un día que, sumados, ya merecen mirarse. */
    retirosSumaDia: number;
    /** Un retiro más chico que esto cuenta como "fraccionado". */
    retiroChico: number;
    /** Hora local en que abre y cierra la panadería (0-23). */
    horaApertura: number;
    horaCierre: number;
    /** Fecha de referencia (AAAA-MM-DD). Por defecto, hoy. */
    hoy?: string;
};

export const OPCIONES_DEFAULT: OpcionesReglas = {
    tolerancia: 1000,
    ventanaDias: 14,
    faltantesParaAvisar: 3,
    retirosSumaDia: 50000,
    retiroChico: 30000,
    horaApertura: 4,
    horaCierre: 22,
};

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;
const quienDe = (c: CajaMin) => (c.vendedoraNombre || c.usuarioId || 'Sin nombre').trim();
const num = (x: unknown) => (Number.isFinite(Number(x)) ? Number(x) : 0);

/** Diferencia de un cierre = lo contado − lo que debía haber (apertura + ventas en efectivo + entradas − retiros). */
export function diferenciaDeCierre(caja: CajaMin, ventas: VentaMin[]): number | null {
    if (caja.estado !== 'cerrada' || caja.montoCierre == null) return null;
    const efectivo = ventas
        .filter(v => v.cajaId === caja.id && (v.metodoPago || 'efectivo') === 'efectivo')
        .reduce((a, v) => a + num(v.total), 0);
    const movs = Array.isArray(caja.movimientos) ? caja.movimientos : [];
    const entradas = movs.filter(m => m.tipo === 'entrada').reduce((a, m) => a + num(m.monto), 0);
    const salidas = movs.filter(m => m.tipo === 'salida').reduce((a, m) => a + num(m.monto), 0);
    const esperado = num(caja.montoApertura) + efectivo + entradas - salidas;
    return Math.round(num(caja.montoCierre) - esperado);
}

const diasAtras = (desde: string, dias: number): string => {
    const d = new Date(`${desde}T12:00:00`);
    d.setDate(d.getDate() - dias);
    return ymdLocal(d);
};

/** Regla 1: la misma persona cierra con faltante varias veces en pocos días (robo hormiga). */
export function faltantesRepetidos(cajas: CajaMin[], ventas: VentaMin[], o: OpcionesReglas): Hallazgo[] {
    const hoy = o.hoy || ymdLocal(new Date());
    const desde = diasAtras(hoy, o.ventanaDias);
    const porPersona = new Map<string, { dia: string; falta: number }[]>();
    for (const c of cajas) {
        const dif = diferenciaDeCierre(c, ventas);
        if (dif == null || dif >= -o.tolerancia) continue;
        const dia = ymdLocal(c.fechaApertura);
        if (dia < desde || dia > hoy) continue;
        const k = quienDe(c);
        porPersona.set(k, [...(porPersona.get(k) || []), { dia, falta: Math.abs(dif) }]);
    }
    const out: Hallazgo[] = [];
    for (const [quien, lista] of porPersona) {
        if (lista.length < o.faltantesParaAvisar) continue;
        const total = lista.reduce((a, x) => a + x.falta, 0);
        out.push({
            regla: 'faltantes_repetidos',
            gravedad: lista.length >= o.faltantesParaAvisar + 1 || total >= 50000 ? 'alta' : 'ojo',
            quien,
            titulo: `${lista.length} cierres con faltante en ${o.ventanaDias} días`,
            detalle: `Con ${quien} faltaron ${pesos(total)} en total, repartidos en ${lista.length} cierres. Puede ser descuido o robo pequeño y constante: revise esos días con el video.`,
            dias: lista.map(x => x.dia).sort(),
        });
    }
    return out;
}

/** Regla 2: retiros de efectivo sin motivo, o varios chicos que sumados son grandes. */
export function retirosSospechosos(cajas: CajaMin[], o: OpcionesReglas): Hallazgo[] {
    const porPersonaDia = new Map<string, { quien: string; dia: string; montos: number[]; sinMotivo: number }>();
    for (const c of cajas) {
        const movs = Array.isArray(c.movimientos) ? c.movimientos : [];
        for (const m of movs) {
            if (m.tipo !== 'salida') continue;
            const dia = ymdLocal(m.fecha || c.fechaApertura);
            const quien = quienDe(c);
            const k = `${quien}|${dia}`;
            const reg = porPersonaDia.get(k) || { quien, dia, montos: [], sinMotivo: 0 };
            reg.montos.push(num(m.monto));
            if ((m.motivo || '').trim().length < 3) reg.sinMotivo += 1;
            porPersonaDia.set(k, reg);
        }
    }
    const out: Hallazgo[] = [];
    for (const r of porPersonaDia.values()) {
        const suma = r.montos.reduce((a, x) => a + x, 0);
        const fraccionado = r.montos.length >= 3 && r.montos.every(x => x < o.retiroChico) && suma >= o.retirosSumaDia;
        if (r.sinMotivo >= 2) {
            out.push({
                regla: 'retiros_sospechosos', gravedad: 'ojo', quien: r.quien,
                titulo: `${r.sinMotivo} retiros sin motivo el ${r.dia}`,
                detalle: `${r.quien} sacó plata de la caja ${r.sinMotivo} veces sin escribir para qué (suma del día ${pesos(suma)}).`,
                dias: [r.dia],
            });
        } else if (fraccionado) {
            out.push({
                regla: 'retiros_sospechosos', gravedad: 'alta', quien: r.quien,
                titulo: `Retiros chicos que suman ${pesos(suma)} el ${r.dia}`,
                detalle: `${r.quien} hizo ${r.montos.length} retiros, ninguno llega a ${pesos(o.retiroChico)}, pero juntos suman ${pesos(suma)}. Partir un retiro grande en varios chicos es una forma de no hacer sonar la alerta.`,
                dias: [r.dia],
            });
        }
    }
    return out;
}

/** Regla 3: ventas en $0 o sin productos (se abre el cajón o se anota "venta" para ocultar algo). */
export function ventasEnCero(ventas: VentaMin[]): Hallazgo[] {
    const porPersonaDia = new Map<string, { quien: string; dia: string; n: number }>();
    for (const v of ventas) {
        const vacia = num(v.total) <= 0 || (Array.isArray(v.items) && v.items.length === 0);
        if (!vacia) continue;
        const quien = (v.vendedoraNombre || v.usuarioId || 'Sin nombre').trim();
        const dia = ymdLocal(v.fecha);
        const k = `${quien}|${dia}`;
        const r = porPersonaDia.get(k) || { quien, dia, n: 0 };
        r.n += 1;
        porPersonaDia.set(k, r);
    }
    return [...porPersonaDia.values()]
        .filter(r => r.n >= 2)
        .map(r => ({
            regla: 'ventas_en_cero' as const, gravedad: 'ojo' as const, quien: r.quien,
            titulo: `${r.n} ventas en $0 o sin productos el ${r.dia}`,
            detalle: `${r.quien} registró ${r.n} ventas vacías o en cero. Pueden ser errores, pero también sirven para abrir el cajón sin vender.`,
            dias: [r.dia],
        }));
}

/** Regla 4: ventas registradas cuando la panadería está cerrada. */
export function ventasFueraDeHorario(ventas: VentaMin[], o: OpcionesReglas): Hallazgo[] {
    const porPersonaDia = new Map<string, { quien: string; dia: string; n: number; suma: number }>();
    for (const v of ventas) {
        const h = new Date(v.fecha).getHours();
        if (Number.isNaN(h) || (h >= o.horaApertura && h < o.horaCierre)) continue;
        const quien = (v.vendedoraNombre || v.usuarioId || 'Sin nombre').trim();
        const dia = ymdLocal(v.fecha);
        const k = `${quien}|${dia}`;
        const r = porPersonaDia.get(k) || { quien, dia, n: 0, suma: 0 };
        r.n += 1; r.suma += num(v.total);
        porPersonaDia.set(k, r);
    }
    return [...porPersonaDia.values()].map(r => ({
        regla: 'ventas_fuera_de_horario' as const, gravedad: 'ojo' as const, quien: r.quien,
        titulo: `${r.n} venta(s) fuera de horario el ${r.dia}`,
        detalle: `${r.quien} registró ${r.n} venta(s) por ${pesos(r.suma)} entre las ${o.horaCierre}:00 y las ${o.horaApertura}:00, con la panadería cerrada. Puede ser horneada o trabajo tarde; revise si había alguien.`,
        dias: [r.dia],
    }));
}

/** Corre todas las reglas y devuelve los hallazgos, los más graves primero. */
export function revisarCajaYVentas(
    cajas: CajaMin[] | null | undefined,
    ventas: VentaMin[] | null | undefined,
    opciones: Partial<OpcionesReglas> = {},
): Hallazgo[] {
    const o = { ...OPCIONES_DEFAULT, ...opciones };
    const c = Array.isArray(cajas) ? cajas : [];
    const v = Array.isArray(ventas) ? ventas : [];
    const todos = [
        ...faltantesRepetidos(c, v, o),
        ...retirosSospechosos(c, o),
        ...ventasEnCero(v),
        ...ventasFueraDeHorario(v, o),
    ];
    const peso = (g: GravedadHallazgo) => (g === 'alta' ? 0 : 1);
    return todos.sort((a, b) => peso(a.gravedad) - peso(b.gravedad));
}
