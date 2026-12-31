import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { Card, CardContent } from '@/components/ui/card';
import { db } from '@/lib/database';
import { conSalidas, ventasReales } from '@/lib/utilidad';
import { getVentasDiarias } from '@/lib/finanzas-personales';
import { getBovedas } from '@/lib/boveda-store';
import { irARegistrarAtrasado } from '@/lib/atrasado';
import { hoyLocal } from '@/lib/fecha-local';
import { detalleDe, inicioDe, pagadoPorCaja, reportePeriodo, ritmo, salidas, salidasDeCaja, type Periodo } from '@/lib/reporte-periodo';

const PERIODOS: [Periodo, string][] = [['dia', 'Día'], ['semana', 'Semana'], ['quincena', 'Quincena'], ['tres', '3 semanas'], ['mes', 'Mes']];
const corta = (f: string) => `${Number(f.slice(8, 10))}/${Number(f.slice(5, 7))}`;

export function ReportePeriodo({ formatCurrency }: { formatCurrency: (v: number) => string }) {
    const hoy = hoyLocal();
    const [periodo, setPeriodo] = useState<Periodo>('semana');
    const [hasta, setHasta] = useState(hoyLocal);
    const [datos, setDatos] = useState<{ ventas: Map<number, number>; pagos: ReturnType<typeof salidas>; nombres: Map<string, string> } | null>(null);
    const [abierto, setAbierto] = useState('');

    const cargar = useCallback(() => {
        Promise.all([db.getAllGastos(), db.getAllRecepciones(), db.getAllSesionesCaja(), db.getAllVentas(), db.getAllProveedores()])
            .then(([g, r, c, v, prov]) => setDatos({
                nombres: new Map((prov as { id: string; nombre: string }[]).map((p) => [p.id, p.nombre])),
                // Venta completa: lo pagado se resta aparte.
                ventas: ventasReales(c as never, conSalidas(getVentasDiarias()), v as never),
                pagos: salidas(g as never, r as never),
            }))
            .catch(() => toast.error('No se pudo armar el reporte.'));
    }, []);
    useEffect(() => {
        cargar();
        const eventos = ['nexus-realtime-change', 'dp_sesiones_caja_changed', 'dp_ventas_diarias_changed', 'dp_boveda_changed'];
        eventos.forEach((e) => window.addEventListener(e, cargar));
        return () => eventos.forEach((e) => window.removeEventListener(e, cargar));
    }, [cargar]);

    if (!datos) return null;
    const desde = inicioDe(periodo, hasta);
    const r = reportePeriodo(datos.ventas, datos.pagos, desde, hasta);
    const va = ritmo(datos.ventas, datos.pagos, hoy);
    // Hoy todavía no se ha cerrado: no cuenta como faltante.
    const faltan = r.faltan.filter((f) => f < hoy);
    const sinNomina = (periodo === 'quincena' || periodo === 'mes') && !r.grupos.find((g) => g.grupo === 'Nómina')?.total;
    const deCaja = salidasDeCaja(getVentasDiarias(), desde, hasta);
    // Se paga de lo acumulado en cada caja, no solo de lo vendido en el periodo.
    const bovedas = getBovedas();
    const nombreCaja = (id: string) => bovedas.find((b) => b.id === id)?.nombre || 'Otros pagos (sin caja de la Bóveda)';
    const porCaja = pagadoPorCaja(datos.pagos, desde, hasta);
    const conPlata = bovedas.filter((b) => b.saldo).sort((a, b) => b.saldo - a.saldo);
    const acumulado = conPlata.reduce((s, b) => s + b.saldo, 0);

    return (
        <Card className="rounded-3xl" data-reporte-periodo>
            <CardContent className="p-5 space-y-3 text-slate-900 dark:text-white">
                <div>
                    <h3 className="font-black text-lg">Cómo voy</h3>
                    <p className="text-xs">Lo vendido y lo pagado que está anotado. Se paga de lo acumulado en las cajas.</p>
                </div>
                <div className="flex flex-wrap gap-1.5">
                    {PERIODOS.map(([id, nombre]) => (
                        <button key={id} type="button" aria-pressed={periodo === id} onClick={() => setPeriodo(id)}
                            className={`h-10 px-3 rounded-xl border-2 text-sm font-black ${periodo === id ? 'bg-slate-900 text-white border-slate-900 dark:bg-white dark:text-slate-900' : 'border-slate-200 dark:border-slate-700'}`}>
                            {nombre}
                        </button>
                    ))}
                </div>
                <label className="flex items-center gap-2 text-xs font-black">
                    Del {corta(desde)} al
                    <input type="date" value={hasta} max={hoy} onChange={(e) => setHasta(e.target.value || hoy)}
                        className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-2 text-sm font-bold text-slate-900 dark:text-white" />
                </label>

                <div className="space-y-1 font-black tabular-nums">
                    <p className="flex justify-between gap-2"><span>Vendido</span><span className="text-emerald-700 dark:text-emerald-400">{formatCurrency(r.vendido)}</span></p>
                    {r.grupos.filter((g) => g.total > 0).map((g) => (
                        <div key={g.grupo}>
                            <button type="button" aria-expanded={abierto === g.grupo} onClick={() => setAbierto(abierto === g.grupo ? '' : g.grupo)}
                                className="w-full flex justify-between gap-2 py-1.5 text-sm font-bold pl-3 text-left">
                                <span>{abierto === g.grupo ? '▾' : '▸'} {g.grupo} <span className="text-xs underline">ver cuáles</span></span><span>{formatCurrency(g.total)}</span>
                            </button>
                            {abierto === g.grupo && (
                                <ul className="ml-3 mb-2 rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 space-y-2 text-xs font-bold" data-detalle-pagado>
                                    {detalleDe(datos.pagos, g.grupo, desde, hasta).map((p) => (
                                        <li key={p.id}>
                                            <p className="flex justify-between gap-2 text-sm">
                                                <span>{corta(p.fecha)} · {datos.nombres.get(p.proveedorId) || p.detalle || 'Sin nombre'}</span><span>{formatCurrency(p.monto)}</span>
                                            </p>
                                            {datos.nombres.has(p.proveedorId) && p.detalle && <p className="font-medium break-words">{p.detalle}</p>}
                                            {p.soloFactura && <p className="text-amber-700 dark:text-amber-400">Viene de «Entrada de Mercancía»: no tiene gasto anotado ni salió de ninguna caja.</p>}
                                            {p.repetido && <p className="text-red-700 dark:text-red-400">Ojo: hay otro igual cerca. Puede estar dos veces.</p>}
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    ))}
                    <p className="flex justify-between gap-2"><span>Se pagó</span><span>{formatCurrency(r.pagado)}</span></p>
                    <p className="flex justify-between gap-2 border-t-2 border-slate-200 dark:border-slate-700 pt-1 text-lg">
                        <span>{r.queda < 0 ? 'Salió de lo acumulado' : 'Quedó de lo vendido'}</span><span>{formatCurrency(Math.abs(r.queda))}</span>
                    </p>
                </div>

                {porCaja.length > 0 && (
                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 text-sm font-bold tabular-nums">
                        <p className="font-black">De qué caja salió lo pagado</p>
                        {porCaja.map(([id, total]) => (
                            <p key={id} className="flex justify-between gap-2"><span>{nombreCaja(id)}</span><span>{formatCurrency(total)}</span></p>
                        ))}
                    </div>
                )}

                <div className="rounded-2xl border-2 border-emerald-500 p-3 text-sm font-bold tabular-nums">
                    <p className="flex justify-between gap-2 text-base font-black"><span>Hoy hay en las cajas</span><span>{formatCurrency(acumulado)}</span></p>
                    {conPlata.map((b) => (
                        <p key={b.id} className="flex justify-between gap-2"><span>{b.nombre}</span><span className={b.saldo < 0 ? 'text-red-600' : ''}>{formatCurrency(b.saldo)}</span></p>
                    ))}
                    <p className="text-xs font-medium">Según la app. Si salió plata y no se anotó, aquí se ve más de lo que hay.</p>
                </div>

                {deCaja > 0 && (
                    <p className="rounded-xl bg-amber-50 dark:bg-amber-950 p-2 text-xs font-bold">
                        En Venta del Día anotaste {formatCurrency(deCaja)} en «Gastos/Salidas». Solo se restan aquí si también están anotados como pagados.
                    </p>
                )}

                {r.dias.length > 1 && (r.vendido > 0 || r.pagado > 0) && (
                    <div className="h-52 -ml-2">
                        <ResponsiveContainer width="100%" height="100%">
                            <BarChart data={r.dias.map((d) => ({ dia: corta(d.fecha), Vendido: d.vendido, Pagado: d.pagado }))}>
                                <CartesianGrid strokeDasharray="3 3" vertical={false} />
                                <XAxis dataKey="dia" tick={{ fontSize: 10 }} />
                                <YAxis width={44} tick={{ fontSize: 10 }} tickFormatter={(v: number) => (v >= 1e6 ? `${Math.round(v / 1e5) / 10}M` : `${Math.round(v / 1000)}k`)} />
                                <Tooltip formatter={(v) => formatCurrency(Number(v))} />
                                <Legend wrapperStyle={{ fontSize: 12 }} />
                                <Bar dataKey="Vendido" fill="#059669" />
                                <Bar dataKey="Pagado" fill="#ea580c" />
                            </BarChart>
                        </ResponsiveContainer>
                    </div>
                )}

                {(faltan.length > 0 || sinNomina) && (
                    <div className="rounded-2xl border-2 border-amber-400 bg-amber-50 dark:bg-amber-950 p-3 space-y-2">
                        <p className="text-sm font-black">Te falta por anotar</p>
                        {faltan.length > 0 && (
                            <>
                                <p className="text-xs font-bold">Venta de {faltan.length} {faltan.length === 1 ? 'día' : 'días'} (toca uno):</p>
                                <div className="flex flex-wrap gap-1.5">
                                    {faltan.map((f) => (
                                        <button key={f} type="button" onClick={() => irARegistrarAtrasado({ fecha: f })}
                                            className="h-10 min-w-12 px-2 rounded-xl border-2 border-amber-500 bg-white dark:bg-slate-900 text-xs font-black">
                                            {corta(f)}
                                        </button>
                                    ))}
                                </div>
                            </>
                        )}
                        {sinNomina && <p className="text-xs font-bold">No hay nómina anotada en este periodo.</p>}
                        <p className="text-xs">Mientras falte algo, las cifras de arriba no están completas.</p>
                    </div>
                )}

                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/60 p-3 text-sm font-bold">
                    {va ? (
                        <>
                            <p className="flex justify-between gap-2"><span>En 15 días quedarían</span><span className="font-black">{formatCurrency(va.quincena)}</span></p>
                            <p className="flex justify-between gap-2"><span>En un mes quedarían</span><span className="font-black">{formatCurrency(va.mes)}</span></p>
                            <p className="text-xs font-medium">Aproximado, al ritmo de las últimas 4 semanas ({va.diasConVenta} días anotados). Solo resta los pagos anotados: si faltan, sale más alto de lo real.</p>
                        </>
                    ) : (
                        <p>Con 7 días de venta anotados te digo cuánto puedes acumular en 15 días y en un mes.</p>
                    )}
                </div>
            </CardContent>
        </Card>
    );
}
