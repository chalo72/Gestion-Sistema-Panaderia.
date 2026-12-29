/**
 * «Termómetro del negocio»: cuánto hay que vender por día, cómo va cada día, cuánto se puede
 * guardar y cómo se porta cada mes según la temporada. Solo con lo anotado.
 */
import { dia } from '@/lib/capital-funcionar';

export const DIAS_TERMOMETRO = 14;

/** Temporada alta: diciembre y hasta el 15 de enero (así la definió el dueño). */
export function temporadaDe(fecha: string): 'alta' | 'normal' {
    const mes = Number(fecha.slice(5, 7));
    return mes === 12 || (mes === 1 && Number(fecha.slice(8, 10) || 1) <= 15) ? 'alta' : 'normal';
}

/** Parte de la utilidad que se propone guardar; en alta más, para aguantar la temporada baja. */
export const GUARDAR_SUGERIDO = { alta: 50, normal: 20 };

export interface DiaVenta { fecha: string; venta: number | null; diferencia: number | null }

export function termometro(ventas: Map<number, number>, costosQuincena: number, hoy: string) {
    const fin = dia(hoy); // hoy no entra: la caja sigue abierta
    const porDia = Math.round(costosQuincena / 15);
    const dias: DiaVenta[] = [];
    for (let d = fin - 1; d >= fin - DIAS_TERMOMETRO; d--) {
        const venta = ventas.get(d);
        dias.push({
            fecha: new Date(d * 86400000).toISOString().slice(0, 10),
            venta: venta === undefined ? null : Math.round(venta),
            diferencia: venta === undefined || !porDia ? null : Math.round(venta - porDia),
        });
    }
    const con = dias.filter((x) => x.venta !== null) as (DiaVenta & { venta: number })[];
    const promedio = con.length ? Math.round(con.reduce((s, x) => s + x.venta, 0) / con.length) : 0;
    const orden = [...con].sort((a, b) => a.venta - b.venta);
    return {
        porDia,
        promedio,
        grados: porDia ? Math.round((promedio / porDia) * 100) : null,
        dias,
        conVenta: con.length,
        mejor: orden[orden.length - 1],
        peor: orden[0],
        bajos: porDia ? con.filter((x) => x.venta < porDia).length : 0,
    };
}

export const mesesAtras = (hoy: string, cuantos: number): string[] => {
    const [a, m] = hoy.split('-').map(Number);
    return Array.from({ length: cuantos }, (_, i) => new Date(Date.UTC(a, m - 1 - i, 1)).toISOString().slice(0, 7));
};

/** El veredicto no puede contradecir la cuenta: sin datos completos o sin utilidad nunca es «vas bien». */
export function veredicto(p: { grados: number | null; conVenta: number; minimos: number; utilidad: number; ventas: number; incompleto: boolean }) {
    if (p.conVenta < p.minimos || p.grados === null) return 'faltan-dias' as const;
    if (p.incompleto) return 'faltan-gastos' as const;
    if (p.grados < 90 || p.utilidad <= 0) return 'frio' as const;
    return p.grados < 110 || p.utilidad < p.ventas * 0.1 ? 'tibio' as const : 'caliente' as const;
}
