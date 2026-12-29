/**
 * «Ficha del negocio»: en una sola hoja, cuánto cuesta una quincena, cuánto hay que vender
 * por día, cuánto se vende y cuánto queda. Las cifras de gasto son las de «Mi capital».
 */
export interface Renglon { nombre: string; detalle?: string; monto: number }

/** Si la lista no suma lo mismo que el total de la app, la diferencia se muestra: nada queda escondido. */
export function cuadrar(lista: Renglon[], total: number, resto: string): Renglon[] {
    const dif = Math.round(total - lista.reduce((s, x) => s + x.monto, 0));
    if (!lista.length) return total > 0 ? [{ nombre: resto, monto: total }] : [];
    return Math.abs(dif) < 100 ? lista : [...lista, { nombre: resto, monto: dif }];
}

export function cuentaFicha(p: { costo: number; promedioDia: number; pct: number; confiable: boolean }) {
    const necesitaDia = Math.round(p.costo / 15);
    const ventaQuincena = p.promedioDia * 15;
    const queda = ventaQuincena - p.costo;
    const ahorro = p.confiable && queda > 0 ? Math.round((queda * p.pct) / 100) : 0;
    return { necesitaDia, ventaQuincena, queda, ahorro, libre: queda - ahorro, diferenciaDia: p.promedioDia - necesitaDia };
}
