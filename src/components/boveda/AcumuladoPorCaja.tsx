import { useState } from 'react';
import { Card, CardContent } from '@/components/ui/card';
import type { Boveda, MovimientoBoveda } from '@/lib/boveda-store';
import { porCajaBoveda } from '@/lib/boveda-periodo';
import { inicioDe, type Periodo } from '@/lib/reporte-periodo';
import { hoyLocal } from '@/lib/fecha-local';

const PERIODOS: [Periodo, string][] = [['dia', 'Día'], ['semana', 'Semana'], ['quincena', 'Quincena']];

export function AcumuladoPorCaja({ bovedas, movimientos, formatCurrency }: {
    bovedas: Boveda[]; movimientos: MovimientoBoveda[]; formatCurrency: (v: number) => string;
}) {
    const [periodo, setPeriodo] = useState<Periodo>('semana');
    const [hasta, setHasta] = useState(hoyLocal);
    const desde = inicioDe(periodo, hasta);
    const mov = porCajaBoveda(movimientos, desde, hasta);
    const filas = bovedas.map((b) => ({ b, ...(mov.get(b.id) || { entro: 0, salio: 0 }) }))
        .filter((f) => f.entro || f.salio || f.b.saldo)
        .sort((x, y) => y.entro - x.entro || y.b.saldo - x.b.saldo);
    // En el total, pasar plata de una caja a otra no es plata que entra ni sale.
    const total = [...porCajaBoveda(movimientos.filter((m) => m.tipo !== 'Transferencia'), desde, hasta).values()];
    const corta = (f: string) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`;

    return (
        <Card className="rounded-3xl" data-acumulado-caja>
            <CardContent className="p-5 space-y-3 text-slate-900 dark:text-white">
                <h3 className="font-black text-lg">Acumulado por caja</h3>
                <div className="flex flex-wrap items-center gap-1.5">
                    {PERIODOS.map(([id, nombre]) => (
                        <button key={id} type="button" aria-pressed={periodo === id} onClick={() => setPeriodo(id)}
                            className={`h-10 px-3 rounded-xl border-2 text-sm font-black ${periodo === id ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900' : 'border-slate-200 dark:border-slate-700'}`}>
                            {nombre}
                        </button>
                    ))}
                    <input type="date" aria-label="Hasta qué día" value={hasta} max={hoyLocal()} onChange={(e) => setHasta(e.target.value || hoyLocal())}
                        className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-sm font-bold text-slate-900 dark:text-white" />
                </div>
                <p className="text-xs font-bold">Del {corta(desde)} al {corta(hasta)}. Cuenta por el día en que se anotó en la app.</p>

                {filas.map(({ b, entro, salio }) => (
                    <div key={b.id} className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 text-sm tabular-nums">
                        <p className="font-black">{b.nombre}</p>
                        <p className="flex justify-between gap-2"><span>Entró</span><span className="font-black text-emerald-700 dark:text-emerald-400">{formatCurrency(entro)}</span></p>
                        <p className="flex justify-between gap-2"><span>Salió</span><span className="font-black">{formatCurrency(salio)}</span></p>
                        <p className="flex justify-between gap-2 border-t border-slate-200 dark:border-slate-700"><span>Tiene hoy</span><span className="font-black">{formatCurrency(b.saldo)}</span></p>
                    </div>
                ))}
                {filas.length === 0 && <p className="text-sm font-bold">Todavía no hay movimientos en las cajas.</p>}
                <p className="flex justify-between gap-2 font-black tabular-nums border-t-2 border-slate-200 dark:border-slate-700 pt-2">
                    <span>Todas: entró / salió</span>
                    <span>{formatCurrency(total.reduce((s, f) => s + f.entro, 0))} / {formatCurrency(total.reduce((s, f) => s + f.salio, 0))}</span>
                </p>
            </CardContent>
        </Card>
    );
}
