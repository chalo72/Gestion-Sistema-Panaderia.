import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { db } from '@/lib/database';
import { compromisoAMensual, esCompromisoYaEnNomina, getCompromisos } from '@/lib/finanzas-personales';
import { generateUUID } from '@/lib/safe-utils';
import { corregirPago } from '@/lib/corregir-pago';
import { toast } from 'sonner';
import { hoyLocal } from '@/lib/fecha-local';
import {
    cajaQuePaga, calcularCapital, fijosDeGastos, fijosQuincena, GASTOS_SUGERIDOS, guardarCapital, leerCapital,
    mismoNombre, nominaQuincena, pagadoPorProveedor, pagosDeProveedores, pagosFijos, porQuincena,
    type CapitalGuardado, type GastoQuincena, type Pago,
} from '@/lib/capital-funcionar';
import type { Gasto, Trabajador } from '@/types';

const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;
const escrito = (n?: number) => (n === undefined ? '' : n.toLocaleString('es-CO'));

export function CapitalFuncionar({ bovedas, formatCurrency, onPagar, onCambio, usuario }: {
    onPagar: () => void;
    onCambio: () => void;
    usuario: string;
    bovedas: { id: string; nombre: string; saldo: number }[];
    formatCurrency: (v: number) => string;
}) {
    const [datos, setDatos] = useState<CapitalGuardado>(leerCapital);
    const [trabajadores, setTrabajadores] = useState<Trabajador[]>([]);
    const [abierto, setAbierto] = useState(false);
    const [proveedores, setProveedores] = useState<{ id: string; nombre: string }[]>([]);
    const [gastos, setGastos] = useState<Gasto[]>([]);
    const [pagos, setPagos] = useState<Pago[]>([]);
    const [verPagos, setVerPagos] = useState('');
    const [verTodos, setVerTodos] = useState(false);

    // Se vuelve a leer cada vez que se guarda un pago o una factura.
    useEffect(() => {
        const cargar = () => {
            db.getAllTrabajadores().then((l) => setTrabajadores(l as Trabajador[])).catch(() => {});
            Promise.all([db.getAllProveedores(), db.getAllGastos(), db.getAllRecepciones()])
                .then(([p, g, r]) => {
                    setProveedores(p as never);
                    setGastos(g as Gasto[]);
                    setPagos(pagosDeProveedores(g as never, r as never));
                })
                .catch(() => {});
        };
        cargar();
        window.addEventListener('nexus-realtime-change', cargar);
        return () => window.removeEventListener('nexus-realtime-change', cargar);
    }, []);

    const activos = trabajadores.filter((t) => t.estado !== 'inactivo');
    const nominaAuto = nominaQuincena(activos);
    const compromisos = getCompromisos().filter((c) => c.activo && !esCompromisoYaEnNomina(c) && !c.esPropietario);
    const fijosPagados = pagosFijos(gastos, hoyLocal());
    const fijosAuto = Math.max(fijosQuincena(compromisos), fijosDeGastos(gastos, hoyLocal()));
    const promedios = pagadoPorProveedor(pagos, proveedores, hoyLocal());
    const r = calcularCapital({ datos, nominaAuto, fijosAuto, bovedas, promedios });

    const cambiar = (nuevo: CapitalGuardado) => { setDatos(nuevo); guardarCapital(nuevo); };
    const cambiarFila = (id: string, cambio: Partial<GastoQuincena>) =>
        cambiar({ ...datos, filas: datos.filas.map((f) => (f.id === id ? { ...f, ...cambio } : f)) });

    const agregar = (concepto: string) =>
        cambiar({ ...datos, filas: [...datos.filas, { id: generateUUID(), concepto, monto: 0, caja: cajaQuePaga(concepto, bovedas) }] });
    const sinPoner = (nombre: string) => !datos.filas.some((f) => mismoNombre(f.concepto, nombre));
    const esProveedor = (concepto: string) => proveedores.some((p) => mismoNombre(p.nombre, concepto));

    // Escribir en un proveedor crea su fila; borrarlo vuelve al promedio de la app.
    const escribirProveedor = (nombre: string, texto: string) => {
        const fila = datos.filas.find((f) => mismoNombre(f.concepto, nombre));
        const otras = datos.filas.filter((f) => f !== fila);
        const monto = num(texto);
        cambiar({ ...datos, filas: monto ? [...otras, { ...(fila || { id: generateUUID(), concepto: nombre, caja: cajaQuePaga(nombre, bovedas) }), monto }] : otras });
    };

    const corregir = async (pago: Pago, texto: string) => {
        const gasto = gastos.find((g) => g.id === pago.id);
        const monto = num(texto);
        if (!gasto || !monto || monto === gasto.monto) return;
        if (!window.confirm(`Cambiar ${formatCurrency(gasto.monto)} por ${formatCurrency(monto)}. ¿Cambiar?`)) return;
        try {
            const ajusto = await corregirPago(gasto as never, monto, usuario);
            toast.success(ajusto ? 'Pago corregido y bóveda ajustada' : 'Pago corregido. La bóveda no se movió.');
            onCambio();
        } catch {
            toast.error('No se pudo corregir el pago');
        }
    };

    const selectCorto = 'w-full min-w-0 h-10 rounded-xl border border-input bg-background px-2 text-sm';
    const selects = (f: GastoQuincena) => (
        <div className="grid grid-cols-2 gap-2">
            <select className={selectCorto} aria-label="Cada cuánto se paga" value={f.cada || 'quincena'} onChange={(e) => cambiarFila(f.id, { cada: e.target.value as GastoQuincena['cada'] })}>
                <option value="semana">Cada semana</option>
                <option value="quincena">Cada quincena</option>
                <option value="mes">Cada mes</option>
            </select>
            <select className={selectCorto} aria-label="Caja que paga" value={f.caja} onChange={(e) => cambiarFila(f.id, { caja: e.target.value })}>
                {!bovedas.some((b) => b.nombre === f.caja) && <option value={f.caja}>{f.caja}</option>}
                {bovedas.map((b) => <option key={b.id} value={b.nombre}>{b.nombre}</option>)}
            </select>
        </div>
    );

    // Todos los proveedores del sistema; primero los que ya tienen plata anotada.
    const conDatos = proveedores
        .map((p) => {
            const fila = datos.filas.find((f) => mismoNombre(f.concepto, p.nombre));
            const promedio = promedios.find((x) => x.id === p.id);
            const suyos = pagos.filter((x) => x.proveedorId === p.id);
            const quincena = fila ? porQuincena(fila) : (promedio?.porSemana || 0) * 2;
            return { ...p, fila, promedio, suyos, quincena };
        })
        .sort((a, b) => b.quincena - a.quincena || b.suyos.length - a.suyos.length || a.nombre.localeCompare(b.nombre, 'es'));
    const sinNada = conDatos.filter((p) => !p.fila && !p.suyos.length).length;
    const visibles = verTodos ? conDatos : conDatos.filter((p) => p.fila || p.suyos.length);

    const cifra = (titulo: string, valor: number, color = 'text-slate-900 dark:text-white') => (
        <div className="min-w-0 flex sm:block items-baseline justify-between gap-2">
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">{titulo}</p>
            <p className={`text-xl sm:text-2xl font-black ${color}`}>{formatCurrency(valor)}</p>
        </div>
    );
    const color = (n: number) => (n >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400');
    const campo = 'h-10 rounded-xl text-sm';

    const linea = (nombre: string, detalle: string, valor: number, clave: string) => (
        <div key={clave} className="flex justify-between gap-2 text-sm py-1 border-b border-slate-100 dark:border-slate-800">
            <span className="min-w-0">
                <span className="block font-bold truncate">{nombre}</span>
                {detalle && <span className="block text-xs text-slate-500">{detalle}</span>}
            </span>
            <span className="font-black shrink-0">{formatCurrency(valor)}</span>
        </div>
    );
    const CADA: Record<string, string> = { mensual: 'al mes', quincenal: 'cada quincena', solo_q1: 'en la 1ra quincena', solo_q2: 'en la 2da quincena' };
    const casilla = (clave: 'nomina' | 'fijos', titulo: string, auto: number) => (
        <>
        {datos[clave] !== undefined && (
            <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                Está escrito a mano. La app calcula {formatCurrency(auto)}; borra la casilla para volver a eso.
            </p>
        )}
        <Input
            inputMode="numeric"
            aria-label={titulo}
            className={campo}
            value={escrito(datos[clave])}
            placeholder="Escribe aquí solo si quieres cambiarlo"
            onChange={(e) => cambiar({ ...datos, [clave]: e.target.value ? num(e.target.value) : undefined })}
        />
        </>
    );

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

                <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 px-3 py-1">
                    {linea('Nómina', datos.nomina !== undefined ? 'escrito a mano' : `${activos.length} ${activos.length === 1 ? 'persona' : 'personas'}`, r.nomina, 'n')}
                    {linea('Arriendo, servicios y cuotas', datos.fijos !== undefined ? 'escrito a mano' : '', r.fijos, 'f')}
                    {linea('Proveedores y otros', '', r.necesito - r.nomina - r.fijos, 'p')}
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
                        <div className="space-y-2">
                            <p className="text-xs font-black text-slate-600 dark:text-slate-300">Nómina por quincena: {formatCurrency(r.nomina)}</p>
                            {activos.length === 0 && <p className="text-xs text-slate-500">En este aparato no hay trabajadores registrados.</p>}
                            {activos.map((t) => linea(t.nombre, t.salarioBase ? `${formatCurrency(t.salarioBase)} al mes` : 'sin sueldo registrado', Math.round((Number(t.salarioBase) || 0) / 2), t.id))}
                            {casilla('nomina', 'Nómina (quincena)', nominaAuto)}
                            <p className="text-xs text-slate-500">Los sueldos se cambian en Nómina.</p>
                        </div>

                        <div className="space-y-2">
                            <p className="text-xs font-black text-slate-600 dark:text-slate-300">Arriendo y servicios por quincena: {formatCurrency(r.fijos)}</p>
                            {compromisos.length > 0 && <p className="text-xs text-slate-500">Compromisos fijos (se cambian en Reportes):</p>}
                            {compromisos.map((c) => linea(c.nombre, `${formatCurrency(c.monto)} ${CADA[c.frecuencia || 'mensual'] || 'al mes'}`, Math.round(compromisoAMensual(c) / 2), c.id))}
                            {fijosPagados.length > 0 && <p className="text-xs text-slate-500">Pagado en los últimos 30 días (cuenta la mitad):</p>}
                            {fijosPagados.map((g) => linea(g.descripcion, new Date(g.fecha.length > 10 ? g.fecha : `${g.fecha}T12:00:00`).toLocaleDateString('es-CO'), g.monto, g.id))}
                            {!compromisos.length && !fijosPagados.length && (
                                <p className="text-xs text-slate-500">En este aparato no hay compromisos ni pagos de arriendo o servicios.</p>
                            )}
                            {datos.fijos === undefined && compromisos.length > 0 && fijosPagados.length > 0 && (
                                <p className="text-xs text-slate-500">Se usa el mayor de los dos, para no contar doble.</p>
                            )}
                            {casilla('fijos', 'Arriendo, servicios y cuotas', fijosAuto)}
                        </div>

                        <div className="space-y-3">
                            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                Proveedores ({proveedores.length}): lo que la app promedia. Escribe encima para corregirlo.
                            </p>
                            {visibles.map((p) => (
                                <div key={p.id} className="space-y-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                                    <div className="flex justify-between gap-2 text-sm">
                                        <span className="font-black min-w-0 truncate">{p.nombre}</span>
                                        <span className="shrink-0 text-xs text-slate-500">
                                            {p.quincena ? `${formatCurrency(Math.round(p.quincena / 2))} / semana` : p.suyos.length ? 'falta otro pago' : 'sin pagos'}
                                        </span>
                                    </div>
                                    <Input
                                        className={campo}
                                        inputMode="numeric"
                                        aria-label={`Cuánto pagas a ${p.nombre}`}
                                        placeholder={p.quincena && !p.fila ? `${escrito(p.quincena)} por quincena (app)` : 'Cuánto pagas cada vez'}
                                        value={escrito(p.fila?.monto || undefined)}
                                        onChange={(e) => escribirProveedor(p.nombre, e.target.value)}
                                    />
                                    {p.fila && selects(p.fila)}
                                    {p.suyos.length > 0 && (
                                        <button type="button" className="text-xs font-bold underline text-slate-600 dark:text-slate-300" onClick={() => setVerPagos(verPagos === p.id ? '' : p.id)}>
                                            {verPagos === p.id ? 'Ocultar pagos' : `Ver pagos por fecha (${p.suyos.length})`}
                                        </button>
                                    )}
                                    {verPagos === p.id && p.suyos.slice(0, 20).map((x) => (
                                        <div key={x.id} className="grid grid-cols-[6rem_1fr] items-center gap-2 text-sm">
                                            <span className="text-xs text-slate-500">{(x.fecha || 'sin fecha').slice(0, 10)}</span>
                                            {x.editable ? (
                                                <Input
                                                    key={x.monto}
                                                    className={campo}
                                                    inputMode="numeric"
                                                    aria-label={`Pago del ${(x.fecha || '').slice(0, 10)}`}
                                                    defaultValue={escrito(x.monto)}
                                                    onBlur={(e) => { const t = e.target; corregir(x, t.value).finally(() => { t.value = escrito(x.monto); }); }}
                                                />
                                            ) : (
                                                <span className="font-bold">{formatCurrency(x.monto)} <span className="text-xs font-normal text-slate-500">({x.origen === 'gasto' ? 'salió de una caja' : 'factura: se corrige en Recibir'})</span></span>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            ))}
                            {sinNada > 0 && (
                                <Button variant="outline" size="sm" className="w-full rounded-xl text-xs font-black" onClick={() => setVerTodos(!verTodos)}>
                                    {verTodos ? 'Ocultar los que no tienen pagos' : `Ver los ${sinNada} sin pagos anotados`}
                                </Button>
                            )}
                        </div>

                        <div className="space-y-2">
                            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">Otros gastos (no son de un proveedor)</p>
                            {datos.filas.filter((f) => !esProveedor(f.concepto)).map((f) => (
                                <div key={f.id} className="space-y-2">
                                    <div className="grid grid-cols-[1fr_2.5rem] gap-2">
                                        <Input className={campo} aria-label="Qué es" placeholder="Qué es" value={f.concepto} onChange={(e) => cambiarFila(f.id, { concepto: e.target.value })} />
                                        <Button variant="ghost" size="icon" aria-label="Quitar" onClick={() => cambiar({ ...datos, filas: datos.filas.filter((x) => x.id !== f.id) })}>
                                            <Trash2 className="w-4 h-4" />
                                        </Button>
                                    </div>
                                    <Input className={campo} aria-label="Cuánto" inputMode="numeric" placeholder="Cuánto" value={escrito(f.monto || undefined)} onChange={(e) => cambiarFila(f.id, { monto: num(e.target.value) })} />
                                    {selects(f)}
                                </div>
                            ))}
                            <div className="flex flex-wrap gap-2">
                                {GASTOS_SUGERIDOS.filter(sinPoner).map((g) => (
                                    <Button key={g} variant="outline" size="sm" className="rounded-full text-xs font-bold" onClick={() => agregar(g)}>+ {g}</Button>
                                ))}
                                <Button variant="outline" size="sm" className="rounded-full text-xs font-black" onClick={() => agregar('')}>+ Otro gasto</Button>
                            </div>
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
