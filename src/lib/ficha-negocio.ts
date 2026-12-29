/**
 * «Ficha del negocio»: en una sola hoja, cuánto cuesta una quincena, cuánto hay que vender
 * por día, cuánto se vende y cuánto queda. Las cifras de gasto son las de «Mi capital».
 */
import { fijosDeGastos } from '@/lib/capital-funcionar';
import type { Gasto } from '@/types';

export interface Renglon { nombre: string; detalle?: string; monto: number }

/** Si la lista no suma lo mismo que el total de la app, la diferencia se muestra: nada queda escondido. */
export function cuadrar(lista: Renglon[], total: number, resto: string): Renglon[] {
    const dif = Math.round(total - lista.reduce((s, x) => s + x.monto, 0));
    if (!lista.length) return Math.abs(total) >= 100 ? [{ nombre: resto, monto: total }] : [];
    return Math.abs(dif) < 100 ? lista : [...lista, { nombre: resto, monto: dif }];
}

/** Venta por día contando TODOS los días: el que no se abrió (o no se anotó) vale cero. */
export const ventaPorDia = (dias: { venta: number | null }[]) =>
    dias.length ? Math.round(dias.reduce((s, x) => s + (x.venta || 0), 0) / dias.length) : 0;

/** Si lo que de verdad salió pasa de lo normal, la diferencia también es gasto. */
export const salidoDeMas = (salido: number, costoNormal: number) => {
    const dif = Math.round(salido - costoNormal);
    return dif >= 1000 ? dif : 0;
};

/**
 * Lo que salió, visto por quincena. El arriendo, la luz o el banco se pagan una vez al mes:
 * se mira el mes y se toma la mitad, para que el día del pago no parezca un gasto de más.
 */
export const salidoEnQuincena = (costos: { nomina: number; otros: number }, fijosNormal: number, gastos: Gasto[], hoy: string) =>
    costos.nomina + costos.otros + Math.max(fijosNormal, fijosDeGastos(gastos, hoy));

/** Dos proveedores con el mismo nombre comparten presupuesto o valor escrito: se cuentan una vez. */
export function unaVez<T extends { nombre: string; compartido: boolean }>(lista: T[]): T[] {
    const vistos = new Set<string>();
    return lista.filter((x) => {
        const clave = x.nombre.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().trim();
        if (x.compartido && vistos.has(clave)) return false;
        vistos.add(clave);
        return true;
    });
}

export function cuentaFicha(p: { costo: number; promedioDia: number; pct: number; confiable: boolean }) {
    const necesitaDia = Math.round(p.costo / 15);
    const ventaQuincena = p.promedioDia * 15;
    const queda = ventaQuincena - p.costo;
    const ahorro = p.confiable && queda > 0 ? Math.round((queda * p.pct) / 100) : 0;
    return { necesitaDia, ventaQuincena, queda, ahorro, libre: queda - ahorro, diferenciaDia: p.promedioDia - necesitaDia };
}
