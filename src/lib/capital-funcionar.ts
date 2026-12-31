/**
 * «Mi capital para funcionar»: lo que el negocio necesita por quincena frente a lo que hay
 * en la Bóveda. Lo que sobre de ahí es ganancia.
 */
import { ymdLocal } from '@/lib/fecha-local';
import { claveCaja } from '@/lib/boveda-pos-sync';
import { compromisoAMensual, esCompromisoYaEnNomina } from '@/lib/finanzas-personales';
import type { CompromisoFijo, Trabajador } from '@/types';

export interface GastoQuincena {
    id: string;
    concepto: string;
    /** Lo que se paga cada vez. */
    monto: number;
    /** Cada cuánto se paga; sin dato es quincenal. */
    cada?: 'semana' | 'quincena' | 'mes';
    /** Caja de la bóveda que lo paga. */
    caja: string;
}

export interface CapitalGuardado {
    /** Si está vacío, se calcula con los trabajadores activos. */
    nomina?: number;
    /** Si está vacío, se calcula con los compromisos fijos. */
    fijos?: number;
    filas: GastoQuincena[];
}

const CLAVE = 'dp_capital_funcionar';

export function leerCapital(): CapitalGuardado {
    try {
        const g = JSON.parse(localStorage.getItem(CLAVE) || '{}');
        return { ...g, filas: Array.isArray(g.filas) ? g.filas : [] };
    } catch {
        return { filas: [] };
    }
}

export const guardarCapital = (datos: CapitalGuardado): void =>
    localStorage.setItem(CLAVE, JSON.stringify(datos));

/** Gastos que no son de un proveedor, para agregarlos con un toque. */
export const GASTOS_SUGERIDOS = ['Hacienda', 'Mantenimiento', 'Colchón'];

export const mismoNombre = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

/** La caja con el mismo nombre paga lo suyo; si no hay, paga la Principal. */
export function cajaQuePaga(concepto: string, bovedas: { nombre: string }[]): string {
    const buscar = (n: string) => bovedas.find((b) => claveCaja(b.nombre) === claveCaja(n))?.nombre;
    return buscar(concepto) || buscar('Principal') || 'Principal';
}

const VECES_POR_QUINCENA = { semana: 2, quincena: 1, mes: 0.5 };

export const porQuincena = (f: Pick<GastoQuincena, 'monto' | 'cada'>): number =>
    Math.round(f.monto * VECES_POR_QUINCENA[f.cada || 'quincena']);

export const nominaQuincena = (trabajadores: Pick<Trabajador, 'estado' | 'salarioBase'>[]): number =>
    Math.round(trabajadores.filter((t) => t.estado !== 'inactivo').reduce((s, t) => s + (Number(t.salarioBase) || 0), 0) / 2);

const sinTildes = (t: string) => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/**
 * Compromisos viejos que son sueldos («Vendedor semana 3», «Ayudante panadero», el nombre de alguien):
 * si hay personas en Nómina, mandan ellas y esto no se suma otra vez.
 */
export function repiteNomina(c: Pick<CompromisoFijo, 'nombre' | 'persona' | 'categoria' | 'esDeNomina'>, trabajadores: { nombre: string; estado?: string }[]): boolean {
    if (esCompromisoYaEnNomina(c)) return true;
    const activos = trabajadores.filter((t) => t.estado !== 'inactivo');
    if (!activos.length) return false;
    // Ante la duda se suma: es peor borrar un gasto de verdad que contar un sueldo de más.
    if (c.categoria === 'Arriendo') return false;
    if (c.categoria === 'Nómina') return true;
    const texto = sinTildes(c.nombre || '').trim();
    if (/^(vendedor[ae]?s?|panader[oa]s?|ayudantes?|nomina|sueldos?|salarios?)\b/.test(texto)) return true;
    if (/^fin de semana( \d+)?$/.test(texto)) return true;
    // El nombre de alguien solo cuenta si el renglón es básicamente ese nombre («Angela semana 2»).
    const base = texto.replace(/\b(semana|quincena)\b|\d+/g, ' ').replace(/\s+/g, ' ').trim();
    if (!base || /^(luz|agua|gas|internet)$/.test(base)) return false;
    return activos.some((t) => {
        const nombre = sinTildes(t.nombre || '').trim();
        return !!nombre && (base === nombre || base === nombre.split(/\s+/)[0]);
    });
}

export const fijosQuincena = (compromisos: CompromisoFijo[]): number =>
    Math.round(
        compromisos
            .filter((c) => c.activo && !esCompromisoYaEnNomina(c) && !c.esPropietario)
            .reduce((s, c) => s + compromisoAMensual(c), 0) / 2
    );

export function calcularCapital(params: {
    datos: CapitalGuardado;
    nominaAuto: number;
    fijosAuto: number;
    bovedas: { nombre: string; saldo: number }[];
    /** Promedios sacados de lo ya pagado; lo escrito a mano con el mismo nombre manda. */
    promedios?: { nombre: string; porSemana: number | null }[];
    /** Presupuestos: lo que se piensa gastar manda sobre el promedio y sobre las filas de aquí. */
    topes?: { nombre: string; quincena: number }[];
}) {
    const { datos, nominaAuto, fijosAuto, bovedas, promedios = [], topes = [] } = params;
    const conTope = (nombre: string) => topes.some((t) => mismoNombre(t.nombre, nombre));
    const filas = datos.filas.filter((f) => !conTope(f.concepto));
    const sinEscribir = promedios.filter((p) => !conTope(p.nombre) && !datos.filas.some((f) => mismoNombre(f.concepto, p.nombre)));
    const automaticos = sinEscribir
        .filter((p) => p.porSemana)
        .map((p) => ({ monto: (p.porSemana as number) * 2, caja: cajaQuePaga(p.nombre, bovedas) }));
    const sinPromedio = sinEscribir.filter((p) => p.porSemana === null).length;
    const nomina = datos.nomina ?? nominaAuto;
    const fijos = datos.fijos ?? fijosAuto;
    // Nómina y fijos los paga la Principal.
    const gastos = [
        { monto: nomina, caja: 'Principal' },
        { monto: fijos, caja: 'Principal' },
        ...filas.map((f) => ({ monto: porQuincena(f), caja: f.caja })),
        ...automaticos,
        ...topes.map((t) => ({ monto: t.quincena, caja: datos.filas.find((f) => mismoNombre(f.concepto, t.nombre))?.caja || cajaQuePaga(t.nombre, bovedas) })),
    ].filter((g) => g.monto > 0);

    const cajas = new Map<string, { caja: string; necesita: number; tiene: number }>();
    for (const g of gastos) {
        const clave = claveCaja(g.caja) || claveCaja('Principal');
        const fila = cajas.get(clave) || {
            caja: g.caja || 'Principal',
            necesita: 0,
            tiene: bovedas.filter((b) => claveCaja(b.nombre) === clave).reduce((s, b) => s + b.saldo, 0),
        };
        fila.necesita += g.monto;
        cajas.set(clave, fila);
    }
    // Mientras falte algo, lo que sobre no se puede llamar ganancia.
    const faltan = [
        datos.nomina === undefined && !nominaAuto && 'la nómina',
        datos.fijos === undefined && !fijosAuto && 'arriendo y servicios',
        !filas.some((f) => f.monto > 0) && !automaticos.length && !topes.length && 'insumos y mercancía',
        sinPromedio > 0 && `cuánto pagas de ${sinPromedio} proveedor${sinPromedio === 1 ? '' : 'es'}`,
        ...filas.filter((f) => f.concepto && !f.monto).map((f) => `cuánto pagas de ${f.concepto}`),
    ].filter(Boolean) as string[];
    const necesito = gastos.reduce((s, g) => s + g.monto, 0);
    const tengo = bovedas.reduce((s, b) => s + b.saldo, 0);
    return { nomina, fijos, necesito, tengo, diferencia: tengo - necesito, faltan, cajas: [...cajas.values()] };
}

const SEMANAS_QUE_SE_MIRAN = 8;
// Una fecha con hora se pasa al día de aquí; en UTC, de noche ya sería "mañana".
/** Los pagos hechos desde Nómina se guardan sin estado: sin estado también es pagado. */
export const estaPagado = (g: { estado?: string | null }): boolean => (g.estado ?? 'pagado') === 'pagado';

export const dia = (fecha: string) =>
    Date.parse(`${(fecha || '').length > 10 ? ymdLocal(new Date(fecha)) : fecha}T00:00:00Z`) / 86400000;

export interface PagadoProveedor { id: string; nombre: string; pagos: number; total: number; porSemana: number | null }

/**
 * Lo que de verdad se ha pagado a cada proveedor en las últimas 8 semanas.
 * El promedio supone que cada pago cubre hasta el siguiente: con menos de una semana entre pagos no hay cifra.
 */
export function pagadoPorProveedor(
    gastos: { proveedorId?: string; monto: number; fecha: string; estado: string }[],
    proveedores: { id: string; nombre: string }[],
    hoy: string,
): PagadoProveedor[] {
    const grupos = new Map<string, { hace: number; monto: number }[]>();
    for (const g of gastos) {
        const hace = dia(hoy) - dia(g.fecha);
        if (!estaPagado(g) || !g.proveedorId || !(hace >= 0 && hace < SEMANAS_QUE_SE_MIRAN * 7)) continue;
        grupos.set(g.proveedorId, [...(grupos.get(g.proveedorId) || []), { hace, monto: Number(g.monto) || 0 }]);
    }
    return [...grupos]
        .map(([id, l]) => {
            const ultimo = Math.min(...l.map((x) => x.hace));
            const dias = Math.max(...l.map((x) => x.hace)) - ultimo;
            const total = l.reduce((s, x) => s + x.monto, 0);
            const cubierto = l.filter((x) => x.hace !== ultimo).reduce((s, x) => s + x.monto, 0);
            const nombre = proveedores.find((p) => p.id === id)?.nombre || 'Proveedor borrado';
            return { id, nombre, pagos: l.length, total, porSemana: dias >= 7 ? Math.round((cubierto * 7) / dias) : null };
        })
        .sort((a, b) => b.total - a.total);
}

export interface Pago {
    id: string;
    origen: 'gasto' | 'recepcion';
    proveedorId: string;
    monto: number;
    fecha: string;
    estado: 'pagado';
    /** Lo que salió de una caja del POS se corrige allá, no aquí. */
    editable: boolean;
}

/** Todo lo pagado a proveedores: los gastos, más las facturas recibidas que no tengan su gasto. */
export function pagosDeProveedores(
    gastos: { id: string; proveedorId?: string; monto: number; fecha: string; estado: string; descripcion?: string; categoria?: string; cajaId?: string; metadata?: { origenTipo?: string } }[],
    recepciones: { id: string; proveedorId?: string; totalFactura: number; fechaFactura?: string; fechaRecepcion?: string; metodoPago?: string; numeroFactura?: string }[],
): Pago[] {
    const pagos: Pago[] = gastos
        // Arriendo y servicios ya cuentan en los gastos fijos: aquí contarían dos veces.
        .filter((g) => estaPagado(g) && g.proveedorId && !['Arriendo', 'Servicios', 'Familia', 'Nómina'].includes(g.categoria || ''))
        .map((g) => ({ id: g.id, origen: 'gasto', proveedorId: g.proveedorId as string, monto: Number(g.monto) || 0, fecha: g.fecha, estado: 'pagado', editable: !g.cajaId && g.metadata?.origenTipo !== 'pos' }));
    for (const r of recepciones) {
        // La fecha de factura se guarda a medianoche UTC: en Colombia se leería un día antes.
        const fecha = (r.fechaFactura || r.fechaRecepcion)?.replace(/T00:00:00(\.000)?Z$/, '');
        if (!r.proveedorId || !fecha || !(r.totalFactura > 0) || r.metodoPago === 'credito') continue;
        const yaEsta = gastos.some((g) => g.proveedorId === r.proveedorId && (
            g.descripcion === `Compra Mercancía: Factura #${r.numeroFactura}` ||
            (Math.abs(Number(g.monto) - r.totalFactura) < 1 && Math.abs(dia(g.fecha) - dia(fecha)) <= 3)
        ));
        if (!yaEsta) pagos.push({ id: r.id, origen: 'recepcion', proveedorId: r.proveedorId, monto: r.totalFactura, fecha, estado: 'pagado', editable: false });
    }
    return pagos.sort((a, b) => dia(b.fecha) - dia(a.fecha));
}

/** Arriendo y servicios pagados en los últimos 30 días. */
export function pagosFijos<T extends { categoria: string; monto: number; fecha: string; estado: string }>(gastos: T[], hoy: string): T[] {
    return gastos
        .filter((g) => estaPagado(g) && (g.categoria === 'Arriendo' || g.categoria === 'Servicios'))
        .filter((g) => { const hace = dia(hoy) - dia(g.fecha); return hace >= 0 && hace < 30; });
}

/** Lo pagado de arriendo y servicios, llevado a quincena. */
export function fijosDeGastos(gastos: { categoria: string; monto: number; fecha: string; estado: string }[], hoy: string): number {
    const total = pagosFijos(gastos, hoy).reduce((t, g) => t + (Number(g.monto) || 0), 0);
    return Math.round(total / 2);
}

/**
 * Un pago ya anotado que parece el mismo: mismo proveedor en los 3 días cercanos,
 * o sin proveedor el mismo valor ese día.
 */
export function pagoParecido<T extends { proveedorId?: string; monto: number; fecha: string; estado: string }>(
    gastos: T[], proveedorId: string, monto: number, fecha: string,
): T | undefined {
    return gastos.find((g) => {
        const dias = Math.abs(dia(fecha) - dia(g.fecha));
        if (g.estado === 'anulado') return false;
        return proveedorId
            ? g.proveedorId === proveedorId && dias <= 3
            : monto > 0 && Number(g.monto) === monto && dias === 0;
    });
}
