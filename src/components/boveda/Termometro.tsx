import { useEffect, useState } from 'react';
import { Input } from '@/components/ui/input';
import { db } from '@/lib/database';
import { getVentasDiarias } from '@/lib/finanzas-personales';
import { hoyLocal } from '@/lib/fecha-local';
import type { Pago } from '@/lib/capital-funcionar';
import { cierreDelMes } from '@/lib/cierre-mes';
import { calcularUtilidad, salidasSinAnotar, ventasPorDia, DIAS_MINIMOS } from '@/lib/utilidad';
import { GUARDAR_SUGERIDO, mesesAtras, temporadaDe, termometro, veredicto } from '@/lib/termometro';
import type { Gasto } from '@/types';

const fechaCorta = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'short', day: 'numeric', month: 'short' });
const nombreMes = (m: string) => new Date(`${m}-15T12:00:00`).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
const CLAVE = 'dp_guardar_pct';

const VEREDICTO = {
    'faltan-dias': ['Faltan días por anotar', 'bg-slate-400'],
    'faltan-gastos': ['Faltan gastos por anotar', 'bg-slate-400'],
    frio: ['Frío: no alcanza', 'bg-rose-500'],
    tibio: ['Tibio: vas justo', 'bg-amber-500'],
    caliente: ['Caliente: vas bien', 'bg-emerald-500'],
} as const;

export function Termometro({ gastos, pagos, proveedores, debe, faltan, tengo, formatCurrency }: {
    gastos: Gasto[];
    pagos: Pago[];
    proveedores: { id: string; nombre: string }[];
    debe: { nomina: number; fijos: number; otros: number };
    /** Lo que «Mi capital» todavía no sabe. */
    faltan: string[];
    tengo: number;
    formatCurrency: (v: number) => string;
}) {
    const hoy = hoyLocal();
    const temporada = temporadaDe(hoy);
    const [ventas, setVentas] = useState<Map<number, number> | null>(null);
    const [sinAnotar, setSinAnotar] = useState(0);
    const [verDias, setVerDias] = useState(false);
    const [verMeses, setVerMeses] = useState(false);
    const [pcts, setPcts] = useState<Record<string, number>>(() => {
        try { return { ...GUARDAR_SUGERIDO, ...JSON.parse(localStorage.getItem(CLAVE) || '{}') }; } catch { return { ...GUARDAR_SUGERIDO }; }
    });

    useEffect(() => {
        const cargar = () => {
            db.getAllSesionesCaja().then((c) => {
                setVentas(ventasPorDia(c as never, getVentasDiarias()));
                setSinAnotar(salidasSinAnotar(c as never, hoyLocal()));
            }).catch(() => {});
        };
        cargar();
        window.addEventListener('nexus-realtime-change', cargar);
        return () => window.removeEventListener('nexus-realtime-change', cargar);
    }, []);

    if (!ventas) return null;

    const t = termometro(ventas, debe.nomina + debe.fijos + debe.otros, hoy);
    const u = calcularUtilidad({ ventas, gastos, pagos, proveedores, debe, hoy });
    const incompleto = faltan.some((f) => /n[oó]mina|arriendo|insumos/i.test(f));
    const juicio = veredicto({ grados: t.grados, conVenta: t.conVenta, minimos: DIAS_MINIMOS, utilidad: u.utilidad, ventas: u.ventas, incompleto });
    const confiable = juicio !== 'faltan-dias' && juicio !== 'faltan-gastos';
    const [estado, color] = VEREDICTO[juicio];
    // Lo que ya se sacó para la casa no se puede guardar otra vez.
    const libre = u.utilidad - u.casa;
    const pct = pcts[temporada];
    const guardar = confiable && libre > 0 ? Math.round((libre * pct) / 100) : 0;
    const cambiarPct = (texto: string) => {
        const nuevo = { ...pcts, [temporada]: Math.min(100, Math.max(0, Number(texto.replace(/\D/g, '')) || 0)) };
        setPcts(nuevo);
        localStorage.setItem(CLAVE, JSON.stringify(nuevo));
    };
    const meses = mesesAtras(hoy, 8)
        .map((mes) => ({ mes, ...cierreDelMes({ mes, ventas, gastos, pagos }) }))
        .filter((m) => m.ventas > 0 || m.gastado > 0);

    const fila = (nombre: string, valor: string, clase = '') => (
        <div className="flex justify-between gap-2 py-1 text-sm">
            <span>{nombre}</span>
            <span className={`shrink-0 font-black text-right ${clase}`}>{valor}</span>
        </div>
    );
    const enlace = 'text-xs font-bold underline text-slate-600 dark:text-slate-300';

    return (
        <div className="space-y-2 rounded-2xl border border-slate-200 dark:border-slate-700 p-3 text-slate-900 dark:text-white">
            <p className="text-xs font-black uppercase tracking-widest text-slate-500">Termómetro del negocio</p>
            <p className="text-sm font-black">{temporada === 'alta' ? '🔥 Temporada alta (hasta el 15 de enero)' : '🌤️ Temporada media o baja'}</p>
            <div className="flex justify-between gap-2 text-sm font-black">
                <span>{estado}</span>
                {confiable && <span>{t.grados} %</span>}
            </div>
            <div className="h-3 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                <div className={`h-full ${color}`} style={{ width: `${Math.min(100, ((t.grados || 0) / 150) * 100)}%` }} />
            </div>
            <div>
                {fila('Necesitas vender por día', formatCurrency(t.porDia))}
                {fila(`Vendes por día (${t.conVenta} de 14 anotados)`, formatCurrency(t.promedio))}
                {t.mejor && fila(`Mejor día: ${fechaCorta(t.mejor.fecha)}`, formatCurrency(t.mejor.venta), 'text-emerald-700 dark:text-emerald-400')}
                {t.peor && fila(`Peor día: ${fechaCorta(t.peor.fecha)}`, formatCurrency(t.peor.venta), 'text-rose-600 dark:text-rose-400')}
                {t.porDia > 0 && t.conVenta > 0 && fila('Días por debajo de lo necesario', `${t.bajos} de ${t.conVenta}`)}
            </div>
            <button type="button" className={enlace} onClick={() => setVerDias(!verDias)}>{verDias ? 'Ocultar los días' : 'Ver día por día'}</button>
            {verDias && (
                <div>
                    {t.dias.map((d) => (
                        <div key={d.fecha} className="grid grid-cols-[1fr_auto] gap-x-2 py-1 border-b border-slate-100 dark:border-slate-800 text-sm">
                            <span>{fechaCorta(d.fecha)}</span>
                            <span className="font-black text-right">{d.venta === null ? 'sin anotar' : formatCurrency(d.venta)}</span>
                            {d.diferencia !== null && (
                                <span className={`col-span-2 text-right text-xs font-bold ${d.diferencia < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400'}`}>
                                    {d.diferencia < 0 ? '▼ faltaron' : '▲ sobraron'} {formatCurrency(Math.abs(d.diferencia))}
                                </span>
                            )}
                        </div>
                    ))}
                </div>
            )}

            <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 space-y-1">
                <p className="text-xs font-black uppercase tracking-widest text-slate-500">Para guardar (últimos 14 días)</p>
                {!confiable ? (
                    <p className="text-sm">
                        {juicio === 'faltan-dias' ? 'Todavía no se puede saber: cierra las cajas todos los días.' : `Todavía no se puede saber: falta anotar ${faltan.join(', ')}.`}
                    </p>
                ) : libre <= 0 ? (
                    <p className="text-sm font-black text-rose-600 dark:text-rose-400">
                        No queda para guardar: {u.utilidad <= 0 ? `faltaron ${formatCurrency(-u.utilidad)}` : 'la utilidad ya se sacó para la casa'}.
                    </p>
                ) : (
                    <>
                        {fila('Utilidad', formatCurrency(u.utilidad))}
                        {u.casa > 0 && fila('Sacaste para la casa', formatCurrency(-u.casa))}
                        {sinAnotar > 0 && (
                            <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                                Ojo: salieron {formatCurrency(sinAnotar)} de las cajas sin anotar. Si fueron pagos, guarda menos.
                            </p>
                        )}
                        <label className="flex items-center justify-between gap-2 text-sm">
                            Guardar de cada 100
                            <Input className="w-20 h-9 rounded-xl text-right font-black" inputMode="numeric" value={pct || ''} onChange={(e) => cambiarPct(e.target.value)} />
                        </label>
                        {fila('Guarda', formatCurrency(guardar), 'text-emerald-700 dark:text-emerald-400 text-base')}
                        {fila('Queda libre', formatCurrency(libre - guardar))}
                        {tengo < debe.nomina + debe.fijos + debe.otros && (
                            <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                                Ojo: en las cajas hay menos de lo que necesita la quincena. Primero completa eso y después guarda.
                            </p>
                        )}
                        <p className="text-xs text-slate-500">El porcentaje es una propuesta: cámbialo. La app no mueve plata sola.</p>
                    </>
                )}
            </div>

            <button type="button" className={enlace} onClick={() => setVerMeses(!verMeses)}>{verMeses ? 'Ocultar los meses' : 'Ver mes por mes y temporada'}</button>
            {verMeses && (
                <div className="space-y-2">
                    {meses.map((m) => (
                        <div key={m.mes} className="border-b border-slate-100 dark:border-slate-800 pb-1">
                            <p className="text-sm font-black">{nombreMes(m.mes)} {m.mes.endsWith('-12') ? '🔥' : m.mes.endsWith('-01') ? '🔥 hasta el 15' : ''}{m.mes === hoy.slice(0, 7) ? ' (va a medias)' : ''}</p>
                            {fila(`Vendí (${m.diasConVenta} días anotados)`, formatCurrency(m.ventas))}
                            {fila('Gasté', formatCurrency(m.gastado))}
                            {fila(m.resultado < 0 ? 'Faltó' : 'Quedó', formatCurrency(Math.abs(m.resultado)), m.resultado < 0 ? 'text-rose-600 dark:text-rose-400' : 'text-emerald-700 dark:text-emerald-400')}
                            {(m.diasConVenta < 20 || !m.nomina) && <p className="text-xs text-amber-700 dark:text-amber-400">Incompleto: no sirve para comparar.</p>}
                        </div>
                    ))}
                </div>
            )}
        </div>
    );
}
