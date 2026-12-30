import { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { db } from '@/lib/database';
import { leerCapital, nominaQuincena, pagosDeProveedores, dia } from '@/lib/capital-funcionar';
import { cierreDelMes, fijosDeQuincena, porPagar, quincenaAnterior, rangoQuincena, DIAS_ADELANTE, type PorPagar, type Quincena } from '@/lib/cierre-mes';
import { GUARDAR_SUGERIDO, temporadaDe } from '@/lib/termometro';
import { Input } from '@/components/ui/input';
import { getCompromisos, getVentasDiarias, updateCompromiso } from '@/lib/finanzas-personales';
import { enTemporadaBaja, leerPresupuestos } from '@/lib/presupuesto';
import { conSalidas, salidasSinAnotar, ventasReales } from '@/lib/utilidad';
import { salidasDeCaja } from '@/lib/reporte-periodo';
import { categoriaDelChulo, conChulo, fechaDelChulo, leerChulos, sinChulo, type Chulo } from '@/lib/chulo';
import { generateUUID } from '@/lib/safe-utils';
import { toast } from 'sonner';
import { hoyLocal } from '@/lib/fecha-local';
import type { Gasto, Trabajador } from '@/types';

const corta = (f: string) => !f ? '(sin fecha)' : new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { day: 'numeric', month: 'short' });

const CLAVE_PCT = 'dp_guardar_pct';

export function PorPagarYCierre({ parte, tengo = 0, formatCurrency }: { parte: 'quincena' | 'porpagar'; tengo?: number; formatCurrency: (v: number) => string }) {
    const [datos, setDatos] = useState({
        gastos: [] as Gasto[], recepciones: [] as never[], proveedores: [] as { id: string; nombre: string }[],
        trabajadores: [] as Trabajador[], cajas: [] as never[], tickets: [] as never[],
    });
    const [listo, setListo] = useState(false);
    const [guardando, setGuardando] = useState(false);
    const [verPagar, setVerPagar] = useState(false);
    const [verMes, setVerMes] = useState(false);
    const [mes, setMes] = useState(() => hoyLocal().slice(0, 7));
    const [q, setQ] = useState<Quincena>(() => (Number(hoyLocal().slice(8)) <= 15 ? 1 : 2));
    const [pcts, setPcts] = useState<Record<string, number>>(() => {
        try { return { ...GUARDAR_SUGERIDO, ...JSON.parse(localStorage.getItem(CLAVE_PCT) || '{}') }; } catch { return { ...GUARDAR_SUGERIDO }; }
    });

    const cargar = useCallback(() => {
        Promise.all([db.getAllGastos(), db.getAllRecepciones(), db.getAllProveedores(), db.getAllTrabajadores(), db.getAllSesionesCaja(), db.getAllVentas()])
            .then(([gastos, recepciones, proveedores, trabajadores, cajas, tickets]) => {
                setDatos({ gastos, recepciones, proveedores, trabajadores, cajas, tickets } as never);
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

    const ventas = ventasReales(datos.cajas, conSalidas(getVentasDiarias()), datos.tickets);
    const actual = mes === hoy.slice(0, 7);
    const rango = rangoQuincena(mes, q);
    const diaHoy = Number(hoy.slice(8));
    const porVenir = actual && diaHoy < rango.desde;
    const enCurso = actual && !porVenir && diaHoy <= rango.hasta;
    const transcurridos = porVenir ? 0 : (enCurso ? diaHoy : rango.hasta) - rango.desde + 1;
    const m = cierreDelMes({ mes, ventas, gastos: datos.gastos, pagos, desdeDia: rango.desde, hastaDia: rango.hasta });
    // Una quincena a medias se compara con los mismos días de la anterior.
    const prev = quincenaAnterior(mes, q);
    const rangoPrev = rangoQuincena(prev.mes, prev.q);
    const antes = cierreDelMes({
        mes: prev.mes, ventas, gastos: datos.gastos, pagos,
        desdeDia: rangoPrev.desde, hastaDia: enCurso ? Math.min(rangoPrev.desde + transcurridos - 1, rangoPrev.hasta) : rangoPrev.hasta,
    });
    // Arriendo, servicios y cuotas caen en la quincena de su fecha de pago.
    const { falta: faltaPagar, enOtra } = fijosDeQuincena({
        ...datos, pagos, compromisos: getCompromisos(), hoy, mes, desde: rango.desde, hasta: rango.hasta,
    });
    const totalEnOtra = enOtra.reduce((s, x) => s + x.monto, 0);
    const totalFalta = faltaPagar.reduce((s, x) => s + x.monto, 0);
    const vencidos = faltaPagar.filter((x) => dia(x.fecha) < dia(hoy));
    const sinFijos = !cierreDelMes({ mes, ventas, gastos: datos.gastos, pagos }).fijos && !faltaPagar.length && !enOtra.length;
    const falta = [
        m.diasConVenta < transcurridos - 2 && `ventas (hay ${m.diasConVenta} de ${transcurridos} días)`,
        !m.nomina && 'nómina',
        sinFijos && 'arriendo y servicios',
        vencidos.length > 0 && vencidos.map((x) => x.nombre).join(', '),
        !m.proveedores && 'pagos a proveedores',
    ].filter(Boolean);
    // Lo que vencía aquí y no salió de esta cuenta tampoco se puede guardar.
    const libre = m.resultado - m.casa - totalEnOtra;
    const temporada = temporadaDe(`${mes}-${String(rango.desde).padStart(2, '0')}`);
    const pct = pcts[temporada];
    const guardar = !enCurso && !porVenir && !falta.length && libre > 0 ? Math.round((libre * pct) / 100) : 0;
    const cambiarPct = (texto: string) => {
        const nuevo = { ...pcts, [temporada]: Math.min(100, Math.max(0, Number(texto.replace(/\D/g, '')) || 0)) };
        setPcts(nuevo);
        localStorage.setItem(CLAVE_PCT, JSON.stringify(nuevo));
    };
    const sinAnotar = salidasSinAnotar(datos.cajas, hoy);
    const nombreMes = new Date(`${mes}-15T12:00:00`).toLocaleDateString('es-CO', { month: 'long', year: 'numeric' });
    // Días ya pasados de la quincena sin ninguna venta anotada.
    let sinAbrir: string[] = [];
    try { sinAbrir = JSON.parse(localStorage.getItem('dp_dias_sin_abrir') || '[]'); } catch { /* sin lista */ }
    const diasSinVenta: number[] = [];
    for (let d = rango.desde; d <= rango.hasta; d++) {
        const fecha = `${mes}-${String(d).padStart(2, '0')}`;
        if (fecha < hoy && !ventas.has(dia(fecha)) && !sinAbrir.includes(fecha)) diasSinVenta.push(d);
    }

    const refrescar = () => { cargar(); window.dispatchEvent(new CustomEvent('nexus-realtime-change', { detail: { table: 'gastos' } })); };

    const marcar = async (x: PorPagar) => {
        const c = getCompromisos().find((k) => k.id === x.compromisoId);
        if (!c || !x.ciclo || guardando) return;
        setGuardando(true);
        try {
            // Puede que ya se haya anotado en Gastos mientras esta pantalla estaba abierta.
            const frescos = await db.getAllGastos();
            const sigue = porPagar({ ...datos, gastos: frescos as never, pagos, compromisos: getCompromisos(), hoy: `${x.fecha.slice(0, 7)}-01`, dias: 31, presupuestos: [] });
            if (!sigue.some((y) => y.id === x.id)) { toast.info(`${c.nombre} ya estaba anotado en Gastos.`); return; }
            const gasto = {
                id: generateUUID(), descripcion: c.nombre, monto: Number(c.monto) || 0, categoria: categoriaDelChulo(c),
                fecha: fechaDelChulo(x.fecha, hoy), estado: 'pagado', metodoPago: 'efectivo',
            };
            await db.addGasto(gasto);
            updateCompromiso(c.id, conChulo(c, { ciclo: x.ciclo, vence: x.fecha, gastoId: gasto.id, hoy }));
            toast.success(`${c.nombre} quedó pagado.`);
        } catch {
            toast.error('No se pudo guardar. Vuelve a marcarlo.');
        } finally {
            setGuardando(false);
            refrescar();
        }
    };

    const desmarcar = async (x: Chulo) => {
        const c = getCompromisos().find((k) => k.id === x.compromisoId);
        if (!c || guardando || !window.confirm(`¿Quitar el chulito de ${x.nombre}? Vuelve a quedar pendiente.`)) return;
        setGuardando(true);
        try {
            const gasto = datos.gastos.find((g) => g.id === x.gastoId);
            // En cero además de anulado: hay pantallas que suman sin mirar el estado.
            if (gasto) await db.updateGasto({ ...gasto, estado: 'anulado', monto: 0 } as never);
            updateCompromiso(c.id, sinChulo(c, x.gastoId));
        } catch {
            toast.error('No se pudo quitar. Inténtalo otra vez.');
        } finally {
            setGuardando(false);
            refrescar();
        }
    };
    const casilla = (marcado: boolean, nombre: string, alTocar: () => void) => (
        <input type="checkbox" checked={marcado} disabled={guardando} onChange={alTocar} aria-label={marcado ? `Quitar pago de ${nombre}` : `Marcar ${nombre} como pagado`}
            className="h-7 w-7 shrink-0 accent-emerald-600" />
    );
    const chulos = leerChulos(getCompromisos());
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

    if (parte === 'porpagar') return (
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
                                    <label className="flex items-center gap-1 text-xs font-bold shrink-0 py-1">Pagado {casilla(false, x.nombre, () => marcar(x))}</label>
                                )}
                            </div>
                        </div>
                    )))}
                </CardContent>
            </Card>
    );

    return (
            <Card className="rounded-3xl">
                <CardContent className="p-5 space-y-3">
                    <div>
                        <h3 className="font-black text-lg text-slate-900 dark:text-white">Quincena {q} de {nombreMes}</h3>
                        <p className="text-xs text-slate-500">
                            Solo lo que está anotado{enCurso ? '. Va a medias: se compara con los mismos días de la anterior' : ', comparado con la quincena anterior'}.
                        </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                        <input type="month" aria-label="Mes" value={mes} max={hoy.slice(0, 7)} onChange={(e) => e.target.value && setMes(e.target.value)}
                            className="h-10 rounded-xl border border-slate-200 dark:border-slate-700 bg-transparent px-3 text-sm font-bold" />
                        {([1, 2] as const).map((n) => (
                            <Button key={n} variant={q === n ? 'default' : 'outline'} aria-pressed={q === n} onClick={() => setQ(n)} className="h-10 rounded-xl font-black">
                                Quincena {n}
                            </Button>
                        ))}
                    </div>
                    {porVenir ? (
                        <p className="text-sm font-bold">Esta quincena todavía no empieza.</p>
                    ) : (
                        <div>
                            <p className="text-xs font-bold text-slate-500">
                                {falta.length ? 'Ventas menos lo anotado: no es tu ganancia' : m.resultado >= 0 ? (enCurso ? 'Va quedando' : 'Quedó') : (enCurso ? 'Va faltando' : 'Faltó')}
                            </p>
                            <p className={`text-2xl font-black ${falta.length ? 'text-slate-500' : m.resultado >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
                                {formatCurrency(falta.length ? m.resultado : Math.abs(m.resultado))}
                            </p>
                            {falta.length > 0 && <p className="text-xs font-bold text-amber-700 dark:text-amber-400">Falta anotar: {falta.join(', ')}.</p>}
                            {diasSinVenta.length > 0 && <p className="text-xs font-bold text-amber-700 dark:text-amber-400">Días sin venta anotada: {diasSinVenta.join(', ')}.</p>}
                        </div>
                    )}
                    {chulos.filter((x) => x.vence.startsWith(mes) && Number(x.vence.slice(8)) >= rango.desde && Number(x.vence.slice(8)) <= rango.hasta).map((x) => (
                        <label key={x.gastoId} className="flex items-center gap-3 rounded-xl bg-emerald-50 dark:bg-emerald-950 px-3 py-2 text-sm text-slate-900 dark:text-white">
                            {casilla(true, x.nombre, () => desmarcar(x))}
                            <span className="min-w-0 flex-1">{x.nombre} · pagado</span>
                            <span className="font-black shrink-0">{formatCurrency(x.monto)}</span>
                        </label>
                    ))}
                    {faltaPagar.length > 0 && (
                        <div className="rounded-xl bg-amber-50 dark:bg-amber-950 p-3 text-slate-900 dark:text-white">
                            <p className="text-sm font-black">Falta pagar en esta quincena: {formatCurrency(totalFalta)}</p>
                            {faltaPagar.map((x) => (
                                <label key={x.id} className="flex items-center gap-3 text-sm py-2">
                                    {casilla(false, x.nombre, () => marcar(x))}
                                    <span className="min-w-0 flex-1">{x.nombre} · {dia(x.fecha) < dia(hoy) ? 'venció' : 'el'} {corta(x.fecha)}</span>
                                    <span className="font-black shrink-0">{formatCurrency(x.monto)}</span>
                                </label>
                            ))}
                            <p className="text-xs">Marca lo que ya pagaste: queda anotado como gasto, no lo anotes otra vez. No descuenta plata de las cajas.</p>
                            {!porVenir && <p className="text-xs">Si ya estuviera pagado, quedaría {formatCurrency(m.resultado - totalFalta)}.</p>}
                        </div>
                    )}
                    {enOtra.length > 0 && !porVenir && (
                        <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                            {enOtra.map((x) => x.nombre).join(', ')} vencía en esta quincena y su pago no está anotado en ella: se descuentan {formatCurrency(totalEnOtra)} de lo que guardas.
                        </p>
                    )}
                    {!porVenir && (enCurso ? (
                        <p className="text-xs text-slate-500">Cuánto guardar sale al cerrar la quincena. Mira la anterior.</p>
                    ) : guardar > 0 || (!falta.length && libre > 0) ? (
                        <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 space-y-1 text-slate-900 dark:text-white">
                            <label className="flex items-center justify-between gap-2 text-sm font-bold">
                                Guardar de cada 100
                                <Input className="w-20 h-9 rounded-xl text-right font-black" inputMode="numeric" value={pct || ''} onChange={(e) => cambiarPct(e.target.value)} />
                            </label>
                            <div className="flex justify-between gap-2 font-black"><span>Guarda</span><span className="text-emerald-700 dark:text-emerald-400">{formatCurrency(guardar)}</span></div>
                            <p className="text-xs">{temporada === 'alta' ? 'Temporada alta: se guarda más.' : 'Temporada media o baja.'} La app no mueve plata.</p>
                        </div>
                    ) : null)}
                    {m.sinFecha > 0 && <p className="text-xs font-bold text-amber-700 dark:text-amber-400">Hay {m.sinFecha} {m.sinFecha === 1 ? 'registro' : 'registros'} con la fecha mal escrita: no entran en la cuenta.</p>}
                    {salidasDeCaja(getVentasDiarias(), `${mes}-${String(rango.desde).padStart(2, '0')}`, `${mes}-${String(rango.hasta).padStart(2, '0')}`) > 0 && <p className="text-xs font-bold text-amber-700 dark:text-amber-400">En Venta del Día hay {formatCurrency(salidasDeCaja(getVentasDiarias(), `${mes}-${String(rango.desde).padStart(2, '0')}`, `${mes}-${String(rango.hasta).padStart(2, '0')}`))} en «Gastos/Salidas» de esta quincena: solo se restan si también están anotados como gasto.</p>}
                    {sinAnotar > 0 && <p className="text-xs font-bold text-amber-700 dark:text-amber-400">En los últimos 14 días salieron {formatCurrency(sinAnotar)} de las cajas sin anotar en qué.</p>}
                    <Button variant="outline" onClick={() => setVerMes(!verMes)} className="w-full h-11 rounded-xl font-black">
                        {verMes ? 'Cerrar' : 'Ver la cuenta'}
                    </Button>
                    {verMes && !porVenir && (
                        <div>
                            {fila('Vendí', m.ventas, antes.ventas, true)}
                            {fila('Nómina', m.nomina, antes.nomina)}
                            {fila('Arriendo y servicios', m.fijos, antes.fijos)}
                            {fila('Proveedores', m.proveedores, antes.proveedores)}
                            {fila('Mejoras y mantenimiento', m.mejoras, antes.mejoras)}
                            {fila('Otros gastos', m.otros, antes.otros)}
                            {fila('Resultado', m.resultado, antes.resultado, true)}
                            {fila('Para la casa', m.casa, antes.casa)}
                            {fila('Después de la casa', m.resultado - m.casa, antes.resultado - antes.casa, true)}
                        </div>
                    )}
                </CardContent>
            </Card>
    );
}
