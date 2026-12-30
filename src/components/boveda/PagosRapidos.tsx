import { useCallback, useEffect, useState } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { InputPesos } from '@/components/ui/input-pesos';
import { db } from '@/lib/database';
import { getBovedas } from '@/lib/boveda-store';
import { cajaQuePaga, dia, pagoParecido, pagosDeProveedores, type Pago } from '@/lib/capital-funcionar';
import { ventasReales } from '@/lib/utilidad';
import { getVentasDiarias } from '@/lib/finanzas-personales';
import { anularPago, deEstaSemana, guardarPago, lunesDe, planPagos, type FilaPago } from '@/lib/pagos-rapidos';
import { hoyLocal } from '@/lib/fecha-local';
import { generateUUID } from '@/lib/safe-utils';
import type { CajaSesion, Gasto, GastoCategoria } from '@/types';

const CASILLA = 'w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-bold text-slate-900 dark:text-white';
const OTROS: { boton: string; categoria: GastoCategoria; ejemplo: string }[] = [
    { boton: 'Familia', categoria: 'Familia', ejemplo: '¿En qué? Ej: mercado de la casa' },
    { boton: 'Mejoras', categoria: 'Mantenimiento', ejemplo: 'Ej: abono mesas de madera' },
    { boton: 'Insumos sueltos', categoria: 'Materia Prima', ejemplo: 'Ej: limón' },
    { boton: 'Otros', categoria: 'Otros', ejemplo: 'Ej: bolsas, transporte' },
];

export function PagosRapidos({ formatCurrency, usuario }: { formatCurrency: (v: number) => string; usuario: { id: string; nombre: string } }) {
    const [abierto, setAbierto] = useState(false);
    const [gastos, setGastos] = useState<Gasto[]>([]);
    const [pagos, setPagos] = useState<Pago[]>([]);
    const [proveedores, setProveedores] = useState<{ id: string; nombre: string }[]>([]);
    const [cajas, setCajas] = useState<CajaSesion[]>([]);
    const [tickets, setTickets] = useState<{ fecha?: string; total?: number }[]>([]);
    const [filas, setFilas] = useState<FilaPago[]>([]);
    const [fecha, setFecha] = useState(hoyLocal);
    const [buscar, setBuscar] = useState('');
    const [guardando, setGuardando] = useState(false);
    const hoy = hoyLocal();

    const cargar = useCallback(() => {
        Promise.all([db.getAllGastos(), db.getAllRecepciones(), db.getAllProveedores(), db.getAllSesionesCaja(), db.getAllVentas()]).then(([g, r, p, c, v]) => {
            setCajas(c as CajaSesion[]);
            setTickets(v as never);
            setGastos(g as Gasto[]);
            setPagos(pagosDeProveedores(g as never, r as never));
            setProveedores(p as { id: string; nombre: string }[]);
        }).catch(() => toast.error('No se pudieron leer los pagos.'));
    }, []);
    useEffect(() => {
        cargar();
        window.addEventListener('nexus-realtime-change', cargar);
        return () => window.removeEventListener('nexus-realtime-change', cargar);
    }, [cargar]);

    const bovedas = getBovedas();
    const cajaPara = (nombre: string) => {
        const n = cajaQuePaga(nombre, bovedas);
        return bovedas.find((b) => b.nombre === n)?.id || '';
    };
    const semana = pagos.filter((x) => deEstaSemana(x.fecha, hoy));
    const otrosSemana = gastos.filter((g) => g.estado !== 'anulado' && !g.proveedorId && g.metadata?.origen === 'rapido' && deEstaSemana(g.fecha, hoy));
    const nombreDe = (id?: string) => proveedores.find((p) => p.id === id)?.nombre || 'Proveedor';
    // Cuánto suele cobrar: el promedio de sus pagos de las últimas 8 semanas.
    const suele = (id: string) => {
        const suyos = pagos.filter((x) => x.proveedorId === id && Date.parse(hoy) - Date.parse(x.fecha.slice(0, 10)) < 56 * 86400000);
        return suyos.length ? Math.round(suyos.reduce((s, x) => s + x.monto, 0) / suyos.length) : 0;
    };
    const lista = proveedores
        .map((p) => ({ ...p, suele: suele(p.id), pagado: semana.filter((x) => x.proveedorId === p.id).reduce((s, x) => s + x.monto, 0) }))
        .sort((a, b) => Number(!!b.suele) - Number(!!a.suele) || a.nombre.localeCompare(b.nombre, 'es'));
    const visibles = lista.filter((p) => p.nombre.toLowerCase().includes(buscar.trim().toLowerCase()));
    const sinVenir = lista.filter((p) => p.suele && !p.pagado);

    const cambiar = (clave: string, c: Partial<FilaPago>) => setFilas((l) => l.map((f) => f.clave === clave ? { ...f, ...c } : f));
    const quitar = (clave: string) => setFilas((l) => l.filter((f) => f.clave !== clave));
    const plan = planPagos(filas, bovedas);
    const total = filas.reduce((s, f) => s + f.monto, 0);
    const repetido = (f: FilaPago) => pagoParecido<{ proveedorId?: string; monto: number; fecha: string; estado: string }>(
        f.proveedorId ? pagos.map((x) => ({ ...x, estado: 'pagado' })) : gastos, f.proveedorId || '', f.monto, fecha);

    const guardar = async () => {
        if (guardando) return;
        if (filas.some((f) => !(f.monto > 0))) { toast.error('Falta escribir cuánto en algún pago.'); return; }
        const sinDato = filas.find((f) => !f.proveedorId && (f.categoria === 'Familia' ? !f.personaFamilia?.trim() : !f.concepto.trim()));
        if (sinDato) { toast.error(sinDato.categoria === 'Familia' ? 'En Familia escribe quién cogió la plata.' : 'Escribe en qué se gastó.'); return; }
        if (plan.some((x) => !x.listo)) { toast.error('A una caja le falta plata: elige quién completa o «Ya la había sacado».', { duration: 7000 }); return; }
        const lineas = filas.map((f) => `• ${f.concepto || f.categoria}: ${formatCurrency(f.monto)} · ${bovedas.find((b) => b.id === f.bovedaId)?.nombre || 'sin descontar'}${repetido(f) ? '  ⚠ PARECE YA ANOTADO' : ''}`);
        if (!window.confirm(`${fecha}\n${lineas.join('\n')}\nTotal: ${formatCurrency(total)}\n\n¿Guardar?`)) return;
        setGuardando(true);
        let hechos = 0;
        try {
            for (const f of filas) {
                await guardarPago({ ...f, concepto: f.concepto.trim() || (f.proveedorId ? `Pago a ${nombreDe(f.proveedorId)}` : f.categoria) }, fecha, usuario);
                quitar(f.clave);
                hechos++;
            }
            toast.success(hechos === 1 ? 'Pago anotado.' : `${hechos} pagos anotados.`);
        } catch (e) {
            toast.error(`Se guardaron ${hechos}. ${e instanceof Error ? e.message : 'Revisa los que quedan.'}`, { duration: 8000 });
        } finally {
            setGuardando(false);
            window.dispatchEvent(new CustomEvent('nexus-realtime-change', { detail: { table: 'gastos' } }));
            cargar();
        }
    };

    const anular = async (id: string, nombre: string, monto: number) => {
        if (!window.confirm(`¿Quitar el pago de ${nombre} por ${formatCurrency(monto)}? Si salió de una caja en este aparato, la plata vuelve.`)) return;
        try {
            const r = await anularPago(id, usuario.nombre);
            if (r === 'devuelto') toast.success('Pago quitado y plata devuelta a la caja.');
            if (r === 'sin-mover') toast.warning('Pago quitado. No constaba salida de caja en este aparato: no se movió plata.', { duration: 8000 });
        } catch {
            toast.error('No se pudo quitar.');
        }
        window.dispatchEvent(new CustomEvent('nexus-realtime-change', { detail: { table: 'gastos' } }));
        cargar();
    };

    const campos = (f: FilaPago) => {
        const x = plan.find((y) => y.clave === f.clave)!;
        const ya = f.monto > 0 ? repetido(f) : undefined;
        return (
            <div className="space-y-2 pt-2">
                <InputPesos className={CASILLA} value={f.monto} onValor={(monto) => cambiar(f.clave, { monto })} placeholder="¿Cuánto pagaste?" aria-label="Cuánto pagaste" />
                <select className={CASILLA} aria-label="De qué caja salió" value={f.bovedaId} onChange={(e) => cambiar(f.clave, { bovedaId: e.target.value, prestaId: '' })}>
                    {bovedas.map((b) => <option key={b.id} value={b.id}>{b.nombre} — {formatCurrency(b.saldo)}</option>)}
                    <option value="">Ya la había sacado (no descontar)</option>
                </select>
                {x.faltante > 0 && (
                    <select className={CASILLA} aria-label="Qué caja completa" value={f.prestaId || ''} onChange={(e) => cambiar(f.clave, { prestaId: e.target.value })}>
                        <option value="">Faltan {formatCurrency(x.faltante)}: {x.prestan.length ? '¿quién completa?' : 'ninguna alcanza'}</option>
                        {x.prestan.map((b) => <option key={b.id} value={b.id}>{b.nombre} — {formatCurrency(b.saldo)}</option>)}
                    </select>
                )}
                {ya && <p role="alert" className="rounded-xl bg-amber-100 dark:bg-amber-900/40 p-2 text-xs font-bold text-amber-800 dark:text-amber-300">Ojo: ya hay {formatCurrency(ya.monto)} anotado el {ya.fecha.slice(0, 10)}. Si es el mismo, desmárcalo.</p>}
            </div>
        );
    };

    const linea = (id: string, nombre: string, monto: number, cuando: string, deAqui: boolean) => (
        <label key={id} className="flex items-center gap-3 text-sm py-2">
            {deAqui
                ? <input type="checkbox" checked onChange={() => anular(id, nombre, monto)} aria-label={`Quitar el pago de ${nombre}`} className="w-7 h-7 shrink-0 accent-emerald-600" />
                : <span aria-hidden className="w-7 shrink-0 text-center font-black">✓</span>}
            <span className="min-w-0 flex-1">{nombre} · {cuando.slice(8, 10)}/{cuando.slice(5, 7)}</span>
            <span className="font-black shrink-0">{formatCurrency(monto)}</span>
        </label>
    );
    // Semana (lunes a hoy) y quincena (1–15 o 16 en adelante) con la misma cuenta.
    const inicioQuincena = `${hoy.slice(0, 8)}${Number(hoy.slice(8, 10)) <= 15 ? '01' : '16'}`;
    const ventas = [...ventasReales(cajas as never, getVentasDiarias(), tickets)];
    const corte = (desde: string) => {
        const entra = (f: string) => dia(f) >= dia(desde) && dia(f) <= dia(hoy);
        const dias = ventas.filter(([d]) => d >= dia(desde) && d <= dia(hoy));
        const entro = Math.round(dias.reduce((s, [, v]) => s + v, 0));
        // Todo lo anotado como pagado: proveedores y los demás gastos, de cualquier pantalla.
        const salio = Math.round(pagos.filter((x) => entra(x.fecha)).reduce((s, x) => s + x.monto, 0)
            + gastos.filter((g) => g.estado !== 'anulado' && !g.proveedorId && entra(g.fecha)).reduce((s, g) => s + (Number(g.monto) || 0), 0));
        return { entro, salio, queda: entro - salio, dias: dias.length };
    };
    const cortes = [corte(lunesDe(hoy)), corte(inicioQuincena)];
    const rojo = (n: number) => (n < 0 ? 'text-red-600 dark:text-red-400' : '');

    return (
        <Card className="rounded-3xl">
            <CardContent className="p-5 space-y-3 text-slate-900 dark:text-white">
                <div>
                    <h3 className="font-black text-lg">Anotar lo que salió</h3>
                    <p className="text-xs">Marca quién llegó y cuánto pagaste. No mueve inventario.</p>
                    <div className="mt-2 grid grid-cols-[auto_1fr_1fr] gap-x-2 gap-y-1 text-sm font-black tabular-nums" data-semana-quincena>
                        <span />
                        <span className="text-right text-xs">Esta semana</span>
                        <span className="text-right text-xs">Esta quincena</span>
                        <span>Entró</span>
                        {cortes.map((c, i) => <span key={i} className="text-right text-emerald-700 dark:text-emerald-400">{formatCurrency(c.entro)}</span>)}
                        <span>Se pagó</span>
                        {cortes.map((c, i) => <span key={i} className="text-right">{formatCurrency(c.salio)}</span>)}
                        <span className="border-t border-slate-200 dark:border-slate-700 pt-1">Queda</span>
                        {cortes.map((c, i) => <span key={i} className={`text-right border-t border-slate-200 dark:border-slate-700 pt-1 ${rojo(c.queda)}`}>{formatCurrency(c.queda)}</span>)}
                    </div>
                    <p className="text-xs">Semana desde el lunes; quincena desde el {Number(inicioQuincena.slice(8, 10))}. Días con venta en este aparato: {cortes[0].dias} y {cortes[1].dias}.</p>
                </div>
                <Button onClick={() => setAbierto(!abierto)} className="w-full h-12 rounded-xl font-black">{abierto ? 'Cerrar' : 'Marcar pagos'}</Button>
                {abierto && (
                    <>
                        <label className="block text-xs font-black">¿Qué día se pagó?
                            <input type="date" className={CASILLA} value={fecha} max={hoy} onChange={(e) => setFecha(e.target.value || hoy)} />
                        </label>
                        {fecha !== hoy && <p className="rounded-xl bg-amber-100 dark:bg-amber-900/40 p-2 text-xs font-bold text-amber-800 dark:text-amber-300">Día pasado: si después de pagar ya contaste la caja, elige «Ya la había sacado» para no restarla dos veces.</p>}
                        <p className="font-black">Proveedores</p>
                        <input className={CASILLA} value={buscar} onChange={(e) => setBuscar(e.target.value)} placeholder="Buscar proveedor" />
                        <div className="max-h-96 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
                            {visibles.map((p) => {
                                const f = filas.find((x) => x.clave === p.id);
                                return (
                                    <div key={p.id} className="py-2">
                                        <label className="flex items-center gap-3 text-sm">
                                            <input type="checkbox" checked={!!f} className="w-7 h-7 shrink-0 accent-emerald-600"
                                                onChange={() => f ? quitar(p.id) : setFilas((l) => [...l, { clave: p.id, proveedorId: p.id, concepto: `Pago a ${p.nombre}`, monto: p.suele, categoria: 'Materia Prima', bovedaId: cajaPara(p.nombre) }])} />
                                            <span className="min-w-0 flex-1 font-bold">{p.nombre}{p.pagado > 0 && <span className="block text-xs text-emerald-700 dark:text-emerald-400">ya pagado esta semana {formatCurrency(p.pagado)}</span>}</span>
                                            {!!p.suele && <span className="text-xs shrink-0">suele {formatCurrency(p.suele)}</span>}
                                        </label>
                                        {f && campos(f)}
                                    </div>
                                );
                            })}
                        </div>
                        <p className="font-black">Otros que salieron</p>
                        <div className="grid grid-cols-2 gap-2">
                            {OTROS.map((o) => (
                                <Button key={o.boton} variant="outline" className="h-11 rounded-xl font-black"
                                    onClick={() => setFilas((l) => [...l, { clave: generateUUID(), concepto: '', monto: 0, categoria: o.categoria, bovedaId: cajaPara('Principal') }])}>+ {o.boton}</Button>
                            ))}
                        </div>
                        {filas.filter((f) => !f.proveedorId).map((f) => {
                            const o = OTROS.find((x) => x.categoria === f.categoria)!;
                            return (
                                <div key={f.clave} className="rounded-xl bg-slate-100 dark:bg-slate-900 p-3 space-y-2">
                                    <div className="flex justify-between items-center"><span className="font-black text-sm">{o.boton}</span><button type="button" onClick={() => quitar(f.clave)} className="text-xs font-bold underline p-2">Quitar</button></div>
                                    <input className={CASILLA} value={f.concepto} onChange={(e) => cambiar(f.clave, { concepto: e.target.value })} placeholder={o.ejemplo} aria-label="En qué" />
                                    {f.categoria === 'Familia' && <input className={CASILLA} value={f.personaFamilia || ''} onChange={(e) => cambiar(f.clave, { personaFamilia: e.target.value })} placeholder="¿Quién la cogió?" aria-label="Quién la cogió" />}
                                    {campos(f)}
                                </div>
                            );
                        })}
                        {filas.length > 0 && (
                            <Button onClick={guardar} disabled={guardando} className="w-full h-12 rounded-xl font-black bg-emerald-600 hover:bg-emerald-700 text-white">
                                {guardando ? 'Guardando…' : `Guardar ${filas.length} · ${formatCurrency(total)}`}
                            </Button>
                        )}
                        <div className="rounded-xl bg-emerald-50 dark:bg-emerald-950 p-3">
                            <p className="text-sm font-black">Pagado esta semana</p>
                            {!semana.length && !otrosSemana.length && <p className="text-xs">Todavía nada.</p>}
                            {semana.map((x) => linea(x.id, nombreDe(x.proveedorId), x.monto, x.fecha, gastos.find((g) => g.id === x.id)?.metadata?.origen === 'rapido'))}
                            {otrosSemana.map((g) => linea(g.id, g.descripcion, g.monto, g.fecha, true))}
                        </div>
                        {sinVenir.length > 0 && (
                            <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                                Sin marcar esta semana: {sinVenir.map((p) => p.nombre).join(', ')}. Si vienen, serían cerca de {formatCurrency(sinVenir.reduce((s, p) => s + p.suele, 0))}.
                            </p>
                        )}
                    </>
                )}
            </CardContent>
        </Card>
    );
}
