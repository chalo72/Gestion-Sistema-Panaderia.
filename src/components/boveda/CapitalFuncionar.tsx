import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { db } from '@/lib/database';
import { getCompromisos } from '@/lib/finanzas-personales';
import { generateUUID } from '@/lib/safe-utils';
import { hoyLocal } from '@/lib/fecha-local';
import {
    cajaQuePaga, calcularCapital, fijosQuincena, GASTOS_SUGERIDOS, porQuincena, pagadoPorProveedor, type PagadoProveedor, guardarCapital, leerCapital, nominaQuincena,
    type CapitalGuardado, type GastoQuincena,
} from '@/lib/capital-funcionar';

const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;
const escrito = (n?: number) => (n === undefined ? '' : n.toLocaleString('es-CO'));

export function CapitalFuncionar({ bovedas, formatCurrency, onPagar }: {
    onPagar: () => void;
    bovedas: { id: string; nombre: string; saldo: number }[];
    formatCurrency: (v: number) => string;
}) {
    const [datos, setDatos] = useState<CapitalGuardado>(leerCapital);
    const [nominaAuto, setNominaAuto] = useState(0);
    const [abierto, setAbierto] = useState(false);
    const [proveedores, setProveedores] = useState<string[]>([]);
    const [pagado, setPagado] = useState<PagadoProveedor[]>([]);

    useEffect(() => {
        db.getAllTrabajadores().then((l) => setNominaAuto(nominaQuincena(l as never))).catch(() => {});
        db.getAllProveedores()
            .then((l) => setProveedores([...new Set((l as { nombre: string }[]).map((p) => p.nombre.trim()).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'))))
            .catch(() => {});
    }, []);

    // Se vuelve a calcular cada vez que se guarda un pago.
    useEffect(() => {
        const cargar = () => Promise.all([db.getAllGastos(), db.getAllProveedores()])
            .then(([g, p]) => setPagado(pagadoPorProveedor(g as never, p as never, hoyLocal())))
            .catch(() => {});
        cargar();
        window.addEventListener('nexus-realtime-change', cargar);
        return () => window.removeEventListener('nexus-realtime-change', cargar);
    }, []);

    const fijosAuto = fijosQuincena(getCompromisos());
    const r = calcularCapital({ datos, nominaAuto, fijosAuto, bovedas });

    const cambiar = (nuevo: CapitalGuardado) => { setDatos(nuevo); guardarCapital(nuevo); };
    const cambiarFila = (id: string, cambio: Partial<GastoQuincena>) =>
        cambiar({ ...datos, filas: datos.filas.map((f) => (f.id === id ? { ...f, ...cambio } : f)) });

    const agregar = (concepto: string) =>
        cambiar({ ...datos, filas: [...datos.filas, { id: generateUUID(), concepto, monto: 0, caja: cajaQuePaga(concepto, bovedas) }] });
    const sinPoner = (nombre: string) => !datos.filas.some((f) => f.concepto.toLowerCase() === nombre.toLowerCase());

    const cifra = (titulo: string, valor: number, color = 'text-slate-900 dark:text-white') => (
        <div className="min-w-0 flex sm:block items-baseline justify-between gap-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">{titulo}</p>
            <p className={`text-xl sm:text-2xl font-black ${color}`}>{formatCurrency(valor)}</p>
        </div>
    );
    const color = (n: number) => (n >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');
    const campo = 'h-10 rounded-xl text-sm';

    return (
        <Card className="rounded-3xl">
            <CardContent className="p-5 space-y-4">
                <div className="flex items-center justify-between gap-2">
                    <div>
                        <h3 className="font-black text-slate-900 dark:text-white">Mi capital para funcionar</h3>
                        <p className="text-xs text-slate-500">Por quincena, sin contar tu sueldo.</p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => setAbierto(!abierto)} className="rounded-xl font-black text-xs shrink-0">
                        {abierto ? 'Cerrar' : 'Ver y editar'}
                    </Button>
                </div>

                <div className="grid sm:grid-cols-3 gap-1 sm:gap-2">
                    {cifra('Necesito', r.necesito)}
                    {cifra('Tengo', r.tengo)}
                    {r.diferencia < 0
                        ? cifra('Me falta', -r.diferencia, color(r.diferencia))
                        : r.faltan.length === 0 && cifra('Me sobra', r.diferencia, color(r.diferencia))}
                </div>

                {r.faltan.length > 0 && (
                    <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                        Falta anotar {r.faltan.join(', ')}. Todavía no se sabe cuánto es ganancia.
                    </p>
                )}
                {!abierto && r.cajas.filter((c) => c.tiene < c.necesita).map((c) => (
                    <p key={c.caja} className={`text-xs font-bold ${color(-1)}`}>
                        A {c.caja} le falta {formatCurrency(c.necesita - c.tiene)}
                    </p>
                ))}

                <Button onClick={onPagar} className="w-full h-11 rounded-xl font-black uppercase">
                    Llegó y pagué
                </Button>

                {abierto && (
                    <div className="space-y-4">
                        <div className="space-y-1">
                            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">Lo que has pagado de verdad (últimas 8 semanas)</p>
                            {pagado.length === 0 && (
                                <p className="text-xs text-slate-500">Todavía no hay pagos con proveedor. Anota cada uno con «Llegó y pagué».</p>
                            )}
                            {pagado.map((p) => (
                                <div key={p.id} className="flex justify-between gap-2 text-sm border-b border-slate-100 dark:border-slate-800 py-1">
                                    <span className="min-w-0">
                                        <span className="block font-bold truncate">{p.nombre}</span>
                                        <span className="block text-xs text-slate-500">{formatCurrency(p.total)} en {p.pagos} {p.pagos === 1 ? 'pago' : 'pagos'}</span>
                                    </span>
                                    {p.porSemana === null
                                        ? <span className="text-xs text-slate-500 shrink-0">falta otro pago</span>
                                        : <span className="font-black shrink-0">{formatCurrency(p.porSemana)} / semana</span>}
                                </div>
                            ))}
                        </div>

                        <div className="grid sm:grid-cols-2 gap-3">
                            {([['nomina', 'Nómina (quincena)', nominaAuto], ['fijos', 'Arriendo, servicios y cuotas', fijosAuto]] as const).map(([clave, titulo, auto]) => (
                                <label key={clave} className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                    {titulo}
                                    <Input
                                        inputMode="numeric"
                                        aria-label={titulo}
                                        className={campo}
                                        value={escrito(datos[clave])}
                                        placeholder={`${escrito(auto)} (lo que dice la app)`}
                                        onChange={(e) => cambiar({ ...datos, [clave]: e.target.value ? num(e.target.value) : undefined })}
                                    />
                                </label>
                            ))}
                        </div>

                        <div className="space-y-2">
                            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                Proveedores, insumos y demás: cuánto pagas cada vez, cada cuánto y de qué caja
                            </p>
                            {datos.filas.map((f) => (
                                <div key={f.id} className="grid grid-cols-[1fr_2.5rem] sm:grid-cols-[2fr_1fr_1fr_1fr_2.5rem] gap-2">
                                    <Input className={campo} aria-label="Qué es" placeholder="Harina, gaseosas, helados, colchón…" value={f.concepto} onChange={(e) => cambiarFila(f.id, { concepto: e.target.value })} />
                                    <Button variant="ghost" size="icon" aria-label="Quitar" className="sm:order-last" onClick={() => cambiar({ ...datos, filas: datos.filas.filter((x) => x.id !== f.id) })}>
                                        <Trash2 className="w-4 h-4" />
                                    </Button>
                                    <Input className={`${campo} col-span-2 sm:col-span-1`} aria-label="Cuánto" inputMode="numeric" placeholder="Cuánto" value={escrito(f.monto || undefined)} onChange={(e) => cambiarFila(f.id, { monto: num(e.target.value) })} />
                                    <select className="col-span-2 sm:col-span-1 w-full min-w-0 h-10 rounded-xl border border-input bg-background px-2 text-sm" aria-label="Cada cuánto se paga" value={f.cada || 'quincena'} onChange={(e) => cambiarFila(f.id, { cada: e.target.value as GastoQuincena['cada'] })}>
                                        <option value="semana">Cada semana</option>
                                        <option value="quincena">Cada quincena</option>
                                        <option value="mes">Cada mes</option>
                                    </select>
                                    <select className="col-span-2 sm:col-span-1 w-full min-w-0 h-10 rounded-xl border border-input bg-background px-2 text-sm" aria-label="Caja que paga" value={f.caja} onChange={(e) => cambiarFila(f.id, { caja: e.target.value })}>
                                        {!bovedas.some((b) => b.nombre === f.caja) && <option value={f.caja}>{f.caja}</option>}
                                        {bovedas.map((b) => <option key={b.id} value={b.nombre}>{b.nombre}</option>)}
                                    </select>
                                    {f.monto > 0 && (
                                        <p className="col-span-full text-xs text-slate-500">
                                            Promedio por semana: {formatCurrency(Math.round(porQuincena(f) / 2))}
                                        </p>
                                    )}
                                </div>
                            ))}
                            <div className="flex flex-wrap gap-2">
                                {GASTOS_SUGERIDOS.filter(sinPoner).map((g) => (
                                    <Button key={g} variant="outline" size="sm" className="rounded-full text-xs font-bold" onClick={() => agregar(g)}>+ {g}</Button>
                                ))}
                                <Button variant="outline" size="sm" className="rounded-full text-xs font-black" onClick={() => agregar('')}>+ Otro gasto</Button>
                            </div>
                            {proveedores.length > 0 && (
                                <select className="w-full min-w-0 h-10 rounded-xl border border-input bg-background px-2 text-sm" aria-label="Agregar un proveedor" value="" onChange={(e) => e.target.value && agregar(e.target.value)}>
                                    <option value="">+ Agregar un proveedor…</option>
                                    {proveedores.filter(sinPoner).map((p) => <option key={p} value={p}>{p}</option>)}
                                </select>
                            )}
                        </div>

                        {r.cajas.length > 0 && (
                            <div className="space-y-1">
                                <p className="text-xs font-bold text-slate-600 dark:text-slate-300">Por caja</p>
                                {r.cajas.map((c) => (
                                    <div key={c.caja} className="flex justify-between gap-2 text-sm border-b border-slate-100 dark:border-slate-800 py-1">
                                        <span className="font-bold truncate">{c.caja}</span>
                                        <span className={`font-black shrink-0 ${color(c.tiene - c.necesita)}`}>
                                            {c.tiene >= c.necesita ? 'sobra' : 'falta'} {formatCurrency(Math.abs(c.tiene - c.necesita))}
                                        </span>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
