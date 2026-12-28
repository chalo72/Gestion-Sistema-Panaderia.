import { useEffect, useState } from 'react';
import { db } from '@/lib/database';
import { getVentasDiarias } from '@/lib/finanzas-personales';
import { hoyLocal } from '@/lib/fecha-local';
import type { Pago } from '@/lib/capital-funcionar';
import { calcularUtilidad, salidasSinAnotar, ventasPorDia, DIAS, DIAS_MINIMOS } from '@/lib/utilidad';
import type { Gasto } from '@/types';

const VEREDICTO = {
    verde: ['Vas bien', 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-300'],
    amarillo: ['Vas justo', 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300'],
    rojo: ['Vas perdiendo', 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-300'],
    'sin-datos': ['Todavía no se puede saber', 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'],
} as const;

export function UtilidadSemaforo({ gastos, pagos, proveedores, debe, faltan, formatCurrency }: {
    gastos: Gasto[];
    pagos: Pago[];
    proveedores: { id: string; nombre: string }[];
    debe: { nomina: number; fijos: number; otros: number };
    /** Lo que «Mi capital» todavía no sabe. */
    faltan: string[];
    formatCurrency: (v: number) => string;
}) {
    const [ventas, setVentas] = useState(() => new Map<number, number>());

    const [sinAnotar, setSinAnotar] = useState(0);

    useEffect(() => {
        const cargar = () => {
            db.getAllSesionesCaja()
                .then((c) => {
                    setVentas(ventasPorDia(c as never, getVentasDiarias()));
                    setSinAnotar(salidasSinAnotar(c as never, hoyLocal()));
                })
                .catch(() => {});
        };
        cargar();
        window.addEventListener('nexus-realtime-change', cargar);
        return () => window.removeEventListener('nexus-realtime-change', cargar);
    }, []);

    const u = calcularUtilidad({ ventas, gastos, pagos, proveedores, debe, hoy: hoyLocal(), incompleto: faltan.some((f) => /n[oó]mina|arriendo|insumos/i.test(f)) });
    const [titulo, clase] = VEREDICTO[u.color];
    const fila = (nombre: string, valor: number, fuerte = false) => (
        <div className={`flex justify-between gap-2 py-1 ${fuerte ? 'font-black text-base' : 'text-sm'}`}>
            <span>{nombre}</span>
            <span className={`shrink-0 font-black ${valor < 0 ? 'text-rose-600 dark:text-rose-400' : ''}`}>{formatCurrency(valor)}</span>
        </div>
    );

    return (
        <div className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-700 p-3">
            <p className="text-xs font-black uppercase tracking-widest text-slate-500">Cuánto me queda (últimos {DIAS} días)</p>
            <p className={`rounded-xl px-3 py-2 text-sm font-black ${clase}`}>{titulo}</p>
            {u.color === 'sin-datos' ? (
                <p className="text-xs text-slate-500">
                    Hay ventas anotadas de {u.diasConVenta} de {DIAS} días y se necesitan {DIAS_MINIMOS}. Cierra las cajas todos los días.
                </p>
            ) : (
                <>
                    <div>
                        {fila('Vendí', u.ventas)}
                        {fila('Nómina', -u.costos.nomina)}
                        {fila('Arriendo y servicios', -u.costos.fijos)}
                        {fila('Proveedores y otros', -u.costos.otros)}
                        {fila('Utilidad', u.utilidad, true)}
                        {u.casa > 0 && fila('Sacaste para la casa', -u.casa)}
                    </div>
                    {sinAnotar > 0 && (
                        <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                            Ojo: salieron {formatCurrency(sinAnotar)} de las cajas sin anotar como gasto. Si fueron pagos, la utilidad es menor.
                        </p>
                    )}
                    {faltan.length > 0 && (
                        <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                            Ojo: falta anotar {faltan.join(', ')}. La utilidad puede ser menor.
                        </p>
                    )}
                    <p className="text-xs text-slate-500">Bien: quedan 10 o más de cada 100 pesos. Justo: menos de 10. Perdiendo: gastas más de lo que vendes.</p>
                </>
            )}
            {u.mejorar.length > 0 && (
                <div className="space-y-1">
                    <p className="text-xs font-black text-slate-600 dark:text-slate-300">Dónde mirar</p>
                    <ul className="list-disc pl-4 text-sm">
                        {u.mejorar.slice(0, 5).map((m) => <li key={m}>{m}</li>)}
                    </ul>
                </div>
            )}
        </div>
    );
}
