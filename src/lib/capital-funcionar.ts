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

/** Lo que Gonzalo paga cada quincena, para agregarlo con un toque. */
export const GASTOS_SUGERIDOS = ['Coca-Cola', 'Mecato', 'Insumos la 36', 'Hacienda', 'Mantenimiento', 'Piñatería', 'Colchón'];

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
}) {
    const { datos, nominaAuto, fijosAuto, bovedas } = params;
    const nomina = datos.nomina ?? nominaAuto;
    const fijos = datos.fijos ?? fijosAuto;
    // Nómina y fijos los paga la Principal.
    const gastos = [
        { monto: nomina, caja: 'Principal' },
        { monto: fijos, caja: 'Principal' },
        ...datos.filas.map((f) => ({ monto: porQuincena(f), caja: f.caja })),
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
        !datos.filas.some((f) => f.monto > 0) && 'insumos y mercancía',
        ...datos.filas.filter((f) => f.concepto && !f.monto).map((f) => `cuánto pagas de ${f.concepto}`),
    ].filter(Boolean) as string[];
    const necesito = gastos.reduce((s, g) => s + g.monto, 0);
    const tengo = bovedas.reduce((s, b) => s + b.saldo, 0);
    return { nomina, fijos, necesito, tengo, diferencia: tengo - necesito, faltan, cajas: [...cajas.values()] };
}

const SEMANAS_QUE_SE_MIRAN = 8;
// Una fecha con hora se pasa al día de aquí; en UTC, de noche ya sería "mañana".
const dia = (fecha: string) =>
    Date.parse(`${fecha.length > 10 ? ymdLocal(new Date(fecha)) : fecha}T00:00:00Z`) / 86400000;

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
        if (g.estado !== 'pagado' || !g.proveedorId || !(hace >= 0 && hace < SEMANAS_QUE_SE_MIRAN * 7)) continue;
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
