import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { db } from '@/lib/database';
import { leerCapital, nominaQuincena, pagosDeProveedores, dia } from '@/lib/capital-funcionar';
import { cierreDelMes, porPagar, DIAS_ADELANTE, type PorPagar } from '@/lib/cierre-mes';
import { getCompromisos, getVentasDiarias, updateCompromiso } from '@/lib/finanzas-personales';
import { enTemporadaBaja, leerPresupuestos } from '@/lib/presupuesto';
import { salidasSinAnotar, ventasPorDia } from '@/lib/utilidad';
import { hoyLocal } from '@/lib/fecha-local';
import type { Gasto, Trabajador } from '@/types';

const corta = (f: string) => !f ? '(sin fecha)' : new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });
const mesAnterior = (mes: string) => {
    const [a, m] = mes.split('-').map(Number);
    return m === 1 ? `${a - 1}-12` : `${a}-${String(m - 1).padStart(2, '0')}`;
};
const nombreMes = (mes: string) => new Date(`${mes}-15T12:00:00`).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });

export function PorPagarYCierre({ tengo, formatCurrency }: { tengo: number; formatCurrency: (v: number) => string }) {
    const [datos, setDatos] = useState({
        gastos: [] as Gasto[], recepciones: [] as never[], proveedores: [] as { id: string; nombre: string }[],
        trabajadores: [] as Trabajador[], cajas: [] as never[],
    });
    const [listo, setListo] = useState(false);
    const [, setMarcados] = useState(0);
    const [verPagar, setVerPagar] = useState(false);
    const [verMes, setVerMes] = useState(false);
    const [mes, setMes] = useState(() => hoyLocal().slice(0, 7));

    const cargar = useCallback(() => {
        Promise.all([db.getAllGastos(), db.getAllRecepciones(), db.getAllProveedores(), db.getAllTrabajadores(), db.getAllSesionesCaja()])
            .then(([gastos, recepciones, proveedores, trabajadores, cajas]) => {
                setDatos({ gastos, recepciones, proveedores, trabajadores, cajas } as never);
                setListo(true);
            })
            .catch(() => {});
    }, []);
    useEffect(() => {
        cargar();
        window.addEventListener('nexus-realtime-change', cargar);
        return () => window.removeEventListener('nexus-realtime-change', cargar);
    }, [cargar]);

    // Sin datos leídos no se muestra nada: un «no debes nada» en falso sería peor.
    if (!listo) return null;

    const hoy = hoyLocal();
    const pagos = pagosDeProveedores(datos.gastos, datos.recepciones);
    const lista = porPagar({ ...datos, pagos, compromisos: getCompromisos(), hoy, presupuestos: leerPresupuestos(), temporadaBaja: enTemporadaBaja() });
    const nomina = leerCapital().nomina ?? nominaQuincena(datos.trabajadores);
    const semana = lista.filter((x) => !x.pagadaEl && (x.tipo === 'deuda' || dia(x.fecha) <= dia(hoy) + 7));
    const totalSemana = semana.reduce((s, x) => s + x.monto, 0);

    const ventas = ventasPorDia(datos.cajas, getVentasDiarias());
    const actual = mes === hoy.slice(0, 7);
    const m = cierreDelMes({ mes, ventas, gastos: datos.gastos, pagos });
    // Un mes a medias se compara con los mismos días del anterior.
    const antes = cierreDelMes({ mes: mesAnterior(mes), ventas, gastos: datos.gastos, pagos, hastaDia: actual ? Number(hoy.slice(8)) : undefined });
    const diasDelMes = actual ? Number(hoy.slice(8)) : new Date(Number(mes.slice(0, 4)), Number(mes.slice(5)), 0).getDate();
    const sinAnotar = actual ? salidasSinAnotar(datos.cajas, hoy) : 0;

    const marcar = (x: PorPagar) => {
        const c = getCompromisos().find((k) => k.id === x.compromisoId);
        if (!c || !x.ciclo || !window.confirm(`¿Marcar ${x.nombre} como pagado? No mueve plata de ninguna caja.`)) return;
        updateCompromiso(c.id, { ciclosPagados: [...new Set([...(c.ciclosPagados || []), x.ciclo])] });
        setMarcados((n) => n + 1);
    };
    const detalle = (x: PorPagar) =>
        x.pagadaEl ? `Parece pagada el ${corta(x.pagadaEl)}: no se suma. Cámbiale la forma de pago en Recibir.`
            : x.tipo === 'deuda' ? `Se debe desde el ${corta(x.fecha)}`
            : x.tipo === 'presupuesto' ? `${dia(x.fecha) < dia(hoy) ? 'Debía llegar' : 'Llega'} el ${corta(x.fecha)} (presupuesto)`
            : x.tipo === 'costumbre' ? `Suele cobrar hacia el ${corta(x.fecha)} (promedio)`
                : dia(x.fecha) < dia(hoy) ? `Venció el ${corta(x.fecha)}` : `El ${corta(x.fecha)}`;

    const fila = (nombre: string, valor: number, previo: number, fuerte = false) => (
        <div className={`grid grid-cols-[1fr_auto] gap-x-2 py-1 border-b border-slate-100 dark:border-slate-800 ${fuerte ? 'font-black' : ''}`}>
            <span className="text-sm font-bold">{nombre}</span>
            <span className={`text-sm font-black text-right ${valor < 0 ? 'text-rose-600 dark:text-rose-400' : ''}`}>{formatCurrency(valor)}</span>
            <span className="col-span-2 text-right text-xs font-normal text-slate-500">antes {formatCurrency(previo)}</span>
        </div>
    );

    return (
        <>
            <Card className="rounded-3xl">
                <CardContent className="p-5 space-y-3">
                    <div>
                        <h3 className="font-black text-slate-900 dark:text-white">Por pagar</h3>
                        <p className="text-xs text-slate-500">Lo que se debe y lo que toca en los próximos 7 días, sin la nómina.</p>
                    </div>
                    <p className="text-2xl font-black">{formatCurrency(totalSemana)}</p>
                    <p className={`text-xs font-bold ${tengo >= totalSemana ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                        {tengo >= totalSemana ? 'Alcanza' : 'No alcanza'}: en las cajas hay {formatCurrency(tengo)}.
                    </p>
                    {lista.some((x) => x.pagadaEl) && <p className="text-xs font-bold text-amber-700 dark:text-amber-400">Hay deudas que parecen ya pagadas y no se suman. Revísalas en la lista.</p>}
                    {nomina > 0 && <p className="text-xs text-slate-500">Aparte, la nómina de la quincena: {formatCurrency(nomina)} (no tiene día fijo anotado).</p>}
                    <Button variant="outline" onClick={() => setVerPagar(!verPagar)} className="w-full h-11 rounded-xl font-black">
                        {verPagar ? 'Cerrar' : `Ver por fecha (${DIAS_ADELANTE} días)`}
                    </Button>
                    {verPagar && (lista.length === 0 ? (
                        <p className="text-xs text-slate-500">No hay nada pendiente anotado.</p>
                    ) : lista.map((x) => (
                        <div key={x.id} className="border-b border-slate-100 dark:border-slate-800 py-1">
                            <div className="flex justify-between gap-2 text-sm">
                                <span className="font-bold truncate min-w-0">{x.nombre}</span>
                                <span className="font-black shrink-0">{formatCurrency(x.monto)}</span>
                            </div>
                            <div className="flex justify-between items-center gap-2">
                                <span className={`text-xs ${x.tipo === 'fijo' && dia(x.fecha) < dia(hoy) ? 'font-bold text-rose-600 dark:text-rose-400' : 'text-slate-500'}`}>{detalle(x)}</span>
                                {x.tipo === 'fijo' && (
                                    <button type="button" className="text-xs font-bold underline shrink-0 py-1" onClick={() => marcar(x)}>Ya lo pagué</button>
                                )}
                            </div>
                        </div>
                    )))}
                </CardContent>
            </Card>

            <Card className="rounded-3xl">
                <CardContent className="p-5 space-y-3">
                    <div>
                        <h3 className="font-black text-slate-900 dark:text-white">Cierre del mes</h3>
                        <p className="text-xs text-slate-500">Solo lo que está anotado{actual ? ', comparado con los mismos días del mes anterior' : ''}.</p>
                    </div>
                    <input type="month" aria-label="Mes" value={mes} max={hoy.slice(0, 7)} onChange={(e) => e.target.value && setMes(e.target.value)}
                        className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent px-3 text-sm font-bold" />
                    {(() => {
                        const falta = [
                            m.diasConVenta < diasDelMes - 3 && `ventas (hay ${m.diasConVenta} de ${diasDelMes} días)`,
                            !m.nomina && 'nómina',
                            !m.fijos && 'arriendo y servicios',
                            !m.proveedores && 'pagos a proveedores',
                        ].filter(Boolean);
                        // Incompleto: ni verde ni «quedó», para que no se lea como ganancia.
                        const color = falta.length ? 'text-slate-500' : m.resultado >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400';
                        return (
                            <>
                                <p className="text-xs font-bold text-slate-500">
                                    {falta.length ? `Ventas menos lo anotado en ${nombreMes(mes)}: no es tu ganancia` : `${m.resultado >= 0 ? 'Quedó' : 'Faltó'} en ${nombreMes(mes)}`}
                                </p>
                                <p className={`text-2xl font-black ${color}`}>{formatCurrency(falta.length ? m.resultado : Math.abs(m.resultado))}</p>
                                {falta.length > 0 && <p className="text-xs font-bold text-amber-700 dark:text-amber-400">Falta anotar: {falta.join(', ')}.</p>}
                            </>
                        );
                    })()}
                    {m.sinFecha > 0 && <p className="text-xs font-bold text-amber-700 dark:text-amber-400">Hay {m.sinFecha} {m.sinFecha === 1 ? 'registro' : 'registros'} con la fecha mal escrita: no entran en la cuenta.</p>}
                    {sinAnotar > 0 && <p className="text-xs font-bold text-amber-700 dark:text-amber-400">En los últimos 14 días salieron {formatCurrency(sinAnotar)} de las cajas sin anotar en qué.</p>}
                    <Button variant="outline" onClick={() => setVerMes(!verMes)} className="w-full h-11 rounded-xl font-black">
                        {verMes ? 'Cerrar' : 'Ver la cuenta'}
                    </Button>
                    {verMes && (
                        <div>
                            {fila('Vendí', m.ventas, antes.ventas, true)}
                            {fila('Nómina', m.nomina, antes.nomina)}
                            {fila('Arriendo y servicios', m.fijos, antes.fijos)}
                            {fila('Proveedores', m.proveedores, antes.proveedores)}
                            {fila('Otros gastos', m.otros, antes.otros)}
                            {fila('Resultado', m.resultado, antes.resultado, true)}
                            {fila('Para la casa', m.casa, antes.casa)}
                            {fila('Después de la casa', m.resultado - m.casa, antes.resultado - antes.casa, true)}
                        </div>
                    )}
                </CardContent>
            </Card>
        </>
    );
}
