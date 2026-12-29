import { useEffect, useState } from 'react';
import { db } from '@/lib/database';
import { getVentasDiarias } from '@/lib/finanzas-personales';
import { hoyLocal } from '@/lib/fecha-local';
import { calcularUtilidad, ventasPorDia, DIAS_MINIMOS } from '@/lib/utilidad';
import type { Pago } from '@/lib/capital-funcionar';
import type { Gasto } from '@/types';
import { GUARDAR_SUGERIDO, temporadaDe, termometro } from '@/lib/termometro';
import { cuentaFicha, salidoDeMas, salidoEnQuincena, ventaPorDia, type Renglon } from '@/lib/ficha-negocio';

export function FichaNegocio({ nomina, compromisos, proveedores, otros, gastos, pagos, listaProveedores, debe, faltan, formatCurrency }: {
    nomina: Renglon[];
    compromisos: Renglon[];
    proveedores: Renglon[];
    otros: Renglon[];
    gastos: Gasto[];
    pagos: Pago[];
    listaProveedores: { id: string; nombre: string }[];
    debe: { nomina: number; fijos: number; otros: number };
    /** Lo que «Mi capital» todavía no sabe. */
    faltan: string[];
    formatCurrency: (v: number) => string;
}) {
    const [ventas, setVentas] = useState<Map<number, number> | null>(null);
    const [abiertos, setAbiertos] = useState<Record<string, boolean>>({});

    useEffect(() => {
        const cargar = () => {
            db.getAllSesionesCaja().then((c) => setVentas(ventasPorDia(c as never, getVentasDiarias()))).catch(() => {});
        };
        cargar();
        const eventos = ['nexus-realtime-change', 'dp_ventas_diarias_changed', 'dp_sesiones_caja_changed'];
        eventos.forEach((e) => window.addEventListener(e, cargar));
        return () => eventos.forEach((e) => window.removeEventListener(e, cargar));
    }, []);

    if (!ventas) return null;

    const hoy = hoyLocal();
    const suma = (l: Renglon[]) => l.reduce((s, x) => s + x.monto, 0);
    const grupos: [string, string, Renglon[]][] = [
        ['n', 'Nómina', nomina],
        ['c', 'Compromisos (arriendo, luz, agua, banco)', compromisos],
        ['p', 'Proveedores', proveedores],
        ['o', 'Otros gastos', otros],
    ];
    // Lo anotado en los últimos 14 días manda si fue más que lo normal (igual que el semáforo).
    const u = calcularUtilidad({ ventas, gastos, pagos, proveedores: listaProveedores, debe, hoy });
    const deMas = salidoDeMas(salidoEnQuincena(u.costos, debe.fijos, gastos, hoy), grupos.reduce((s, [, , l]) => s + suma(l), 0));
    if (deMas) grupos.push(['x', 'Salió de más (según lo anotado)', [{ nombre: 'Por encima de lo normal, en los últimos 14 días', monto: deMas }]]);
    const costo = grupos.reduce((s, [, , l]) => s + suma(l), 0);
    const t = termometro(ventas, costo, hoy);
    const promedio = ventaPorDia(t.dias);
    const sinDatos = faltan.filter((f) => /n[oó]mina|arriendo|insumos/i.test(f));
    // Falta el valor de algún proveedor: la cuenta sale, avisando que el gasto real es mayor.
    const sinValor = faltan.filter((f) => /cuánto pagas/i.test(f));
    const confiable = t.conVenta >= DIAS_MINIMOS && !sinDatos.length;
    const temporada = temporadaDe(hoy);
    let pct = GUARDAR_SUGERIDO[temporada];
    try { pct = JSON.parse(localStorage.getItem('dp_guardar_pct') || '{}')[temporada] ?? pct; } catch { /* queda la propuesta */ }
    const c = cuentaFicha({ costo, promedioDia: promedio, pct, confiable });
    const rojo = 'text-rose-600 dark:text-rose-400';
    const verde = 'text-emerald-600 dark:text-emerald-400';

    const fila = (nombre: string, valor: string, fuerte = false, color = '') => (
        <div className={`flex justify-between gap-2 py-1 ${fuerte ? 'font-black text-base' : 'text-sm'}`}>
            <span className="min-w-0">{nombre}</span>
            <span className={`shrink-0 font-black text-right ${color}`}>{valor}</span>
        </div>
    );
    const titulo = (texto: string) => <p className="text-xs font-black uppercase tracking-widest text-slate-500 pt-2">{texto}</p>;

    return (
        <div className="space-y-1 rounded-2xl border-2 border-slate-300 dark:border-slate-600 p-3 text-slate-900 dark:text-white">
            <h3 className="font-black text-lg">Tu negocio en una quincena</h3>
            <p className="text-xs text-slate-500">Lo que cuesta una quincena normal contra lo que vendes. Sin tu sueldo ni el colchón.</p>

            {titulo('1. Lo que gastas cada quincena')}
            {grupos.map(([clave, nombre, lista]) => (
                <div key={clave} className="border-b border-slate-100 dark:border-slate-800">
                    <button type="button" className="w-full flex justify-between gap-2 py-2 text-sm text-left" aria-expanded={!!abiertos[clave]} onClick={() => setAbiertos({ ...abiertos, [clave]: !abiertos[clave] })}>
                        <span className="font-bold min-w-0">{abiertos[clave] ? '▾' : '▸'} {nombre}</span>
                        <span className="font-black shrink-0">{formatCurrency(suma(lista))}</span>
                    </button>
                    {abiertos[clave] && (
                        <div className="pl-4 pb-2">
                            {!lista.length && <p className="text-xs text-slate-500">No hay nada anotado.</p>}
                            {lista.map((x, i) => (
                                <div key={`${x.nombre}-${i}`} className="flex justify-between gap-2 py-1 text-sm">
                                    <span className="min-w-0">
                                        <span className="block truncate">{x.nombre}</span>
                                        {x.detalle && <span className="block text-xs text-slate-500">{x.detalle}</span>}
                                    </span>
                                    <span className="font-bold shrink-0">{formatCurrency(x.monto)}</span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            ))}
            {fila('Total que necesitas', formatCurrency(costo), true)}

            {titulo('2. Lo que vendes')}
            {fila(`Al día (14 días; ${t.conVenta} con venta)`, formatCurrency(promedio))}
            {fila('En una quincena sería', formatCurrency(c.ventaQuincena))}

            {titulo('3. Para que funcione')}
            {fila('Tienes que vender al día', formatCurrency(c.necesitaDia), true)}
            {t.conVenta > 0 && fila(c.diferenciaDia < 0 ? 'Te faltan cada día' : 'Te sobran cada día', formatCurrency(Math.abs(c.diferenciaDia)), true, c.diferenciaDia < 0 ? rojo : confiable && !sinValor.length ? verde : '')}

            {titulo('4. Lo que te queda')}
            {!confiable ? (
                <p className="text-sm font-bold text-amber-700 dark:text-amber-400">
                    Todavía no se puede decir. Falta anotar {[t.conVenta < DIAS_MINIMOS && `ventas (hay ${t.conVenta} de 14 días)`, ...sinDatos].filter(Boolean).join(', ')}.
                </p>
            ) : c.queda <= 0 ? (
                <p className={`text-base font-black ${rojo}`}>No queda para ahorrar: faltan {formatCurrency(-c.queda)} por quincena.</p>
            ) : (
                <>
                    {fila('Queda por quincena', formatCurrency(c.queda), true, verde)}
                    {fila(`Para ahorrar (${pct} de cada 100)`, formatCurrency(c.ahorro), true, verde)}
                    {fila('Queda libre', formatCurrency(c.libre))}
                </>
            )}
            {sinValor.length > 0 && (
                <p className="text-xs font-bold text-amber-700 dark:text-amber-400">Ojo: falta anotar {sinValor.join(', ')}. El gasto real es mayor y queda menos.</p>
            )}
            {t.conVenta < DIAS_MINIMOS && <p className="text-xs text-slate-500">Con pocos días anotados el promedio puede engañar.</p>}
        </div>
    );
}
