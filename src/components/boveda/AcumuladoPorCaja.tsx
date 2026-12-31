import { useEffect, useState } from 'react';
import type { Boveda, MovimientoBoveda } from '@/lib/boveda-store';
import { porCajaBoveda } from '@/lib/boveda-periodo';
import { pendientePorCaja } from '@/lib/pendiente-por-caja';
import { inicioDe, type Periodo } from '@/lib/reporte-periodo';
import { pagosDeProveedores } from '@/lib/capital-funcionar';
import { DIAS_ADELANTE } from '@/lib/cierre-mes';
import { getCompromisos } from '@/lib/finanzas-personales';
import { enTemporadaBaja, leerPresupuestos } from '@/lib/presupuesto';
import { hoyLocal } from '@/lib/fecha-local';
import { db } from '@/lib/database';

const PERIODOS: [Periodo, string][] = [['dia', 'Día'], ['semana', 'Semana'], ['quincena', 'Quincena'], ['mes', 'Mes']];
const corta = (f: string) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`;

/** El periodo escogido y lo de cada caja en ese periodo. */
export function usePeriodoCajas(bovedas: Boveda[], movimientos: MovimientoBoveda[]) {
    const [periodo, setPeriodo] = useState<Periodo>('semana');
    const [hasta, setHasta] = useState(hoyLocal);
    const [datos, setDatos] = useState<{ gastos: any[]; recepciones: any[]; proveedores: any[]; trabajadores: any[] } | null>(null);

    useEffect(() => {
        const d = db as any;
        Promise.all([d.getAllGastos(), d.getAllRecepciones(), d.getAllProveedores(), d.getAllTrabajadores()])
            .then(([gastos, recepciones, proveedores, trabajadores]) => setDatos({ gastos, recepciones, proveedores, trabajadores }))
            // Sin datos leídos no se muestra «falta por pagar»: un $0 en falso sería peor.
            .catch(() => setDatos(null));
    }, [movimientos]);

    const desde = inicioDe(periodo, hasta);
    const mov = porCajaBoveda(movimientos, desde, hasta);
    const falta = datos && pendientePorCaja({
        ...datos, pagos: pagosDeProveedores(datos.gastos, datos.recepciones), compromisos: getCompromisos(),
        hoy: hoyLocal(), presupuestos: leerPresupuestos(), temporadaBaja: enTemporadaBaja(),
    }, bovedas);

    return { periodo, setPeriodo, hasta, setHasta, desde, mov, falta };
}

type Estado = ReturnType<typeof usePeriodoCajas>;

export function SelectorPeriodoCajas({ e, movimientos, formatCurrency }: {
    e: Estado; movimientos: MovimientoBoveda[]; formatCurrency: (v: number) => string;
}) {
    // En el total, pasar plata de una caja a otra no es plata que entra ni sale.
    const total = [...porCajaBoveda(movimientos.filter((m) => m.tipo !== 'Transferencia'), e.desde, e.hasta).values()];
    const falta = e.falta ? [...e.falta.values()].reduce((s, v) => s + v, 0) : null;
    return (
        <div className="space-y-2 mb-4 text-slate-900 dark:text-white" data-acumulado-caja>
            <div className="flex flex-wrap items-center gap-1.5">
                {PERIODOS.map(([id, nombre]) => (
                    <button key={id} type="button" aria-pressed={e.periodo === id} onClick={() => e.setPeriodo(id)}
                        className={`h-10 px-3 rounded-xl border-2 text-sm font-black ${e.periodo === id ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900' : 'border-slate-300 bg-white dark:bg-slate-800 dark:border-slate-700'}`}>
                        {nombre}
                    </button>
                ))}
                <input type="date" aria-label="Hasta qué día" value={e.hasta} max={hoyLocal()} onChange={(ev) => e.setHasta(ev.target.value || hoyLocal())}
                    className="h-10 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-sm font-bold text-slate-900 dark:text-white" />
            </div>
            <p className="text-sm font-bold">Del {corta(e.desde)} al {corta(e.hasta)}, por el día en que se anotó en la app.</p>
            {falta != null && (
                <p className="text-sm font-bold">«Falta por pagar» no cambia con estos botones: es lo vencido y lo de los próximos {DIAS_ADELANTE} días, sin nómina, con valores aproximados en algunos.</p>
            )}
            <p className="text-sm font-black tabular-nums">
                Todas: entró {formatCurrency(total.reduce((s, f) => s + f.entro, 0))} · salió {formatCurrency(total.reduce((s, f) => s + f.salio, 0))}
                {falta != null && ` · falta por pagar ${formatCurrency(falta)}`}
            </p>
        </div>
    );
}

export function PeriodoDeCaja({ e, id, formatCurrency }: { e: Estado; id: string; formatCurrency: (v: number) => string }) {
    const { entro, salio } = e.mov.get(id) || { entro: 0, salio: 0 };
    return (
        <div className="rounded-2xl bg-slate-100 dark:bg-slate-800/60 p-3 text-sm font-bold tabular-nums text-slate-900 dark:text-white" data-periodo-caja={id}>
            <p className="flex justify-between gap-2"><span>Entró</span><span className="font-black text-emerald-700 dark:text-emerald-400">{formatCurrency(entro)}</span></p>
            <p className="flex justify-between gap-2"><span>Salió</span><span className="font-black">{formatCurrency(salio)}</span></p>
            {e.falta && (
                <p className="flex justify-between gap-2 border-t border-slate-300 dark:border-slate-700" title={`Vencido y lo de los próximos ${DIAS_ADELANTE} días`}>
                    <span>Falta por pagar</span><span className="font-black text-rose-700 dark:text-rose-400">{formatCurrency(e.falta.get(id) || 0)}</span>
                </p>
            )}
        </div>
    );
}
