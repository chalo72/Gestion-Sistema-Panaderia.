import { useEffect, useState } from 'react';
import { Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { db } from '@/lib/database';
import { addCompromiso, compromisoAMensual, getCompromisos, updateCompromiso } from '@/lib/finanzas-personales';
import { generateUUID } from '@/lib/safe-utils';
import { corregirPago } from '@/lib/corregir-pago';
import { toast } from 'sonner';
import { hoyLocal } from '@/lib/fecha-local';
import {
    cajaQuePaga, calcularCapital, fijosDeGastos, fijosQuincena, GASTOS_SUGERIDOS, guardarCapital, leerCapital,
    mismoNombre, nominaQuincena, pagadoPorProveedor, pagosDeProveedores, pagosFijos, porQuincena, repiteNomina,
    type CapitalGuardado, type GastoQuincena, type Pago,
} from '@/lib/capital-funcionar';
import { enTemporadaBaja, leerPresupuestos, proveedorDe, quincenaDe } from '@/lib/presupuesto';
import { UtilidadSemaforo } from '@/components/boveda/UtilidadSemaforo';
import { Termometro } from '@/components/boveda/Termometro';
import { FichaNegocio } from '@/components/boveda/FichaNegocio';
import { cuadrar, unaVez } from '@/lib/ficha-negocio';
import type { Gasto, Trabajador } from '@/types';

const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;
const escrito = (n?: number) => (n === undefined ? '' : n.toLocaleString('es-CO'));

export function CapitalFuncionar({ modo, bovedas, formatCurrency, onCambio, usuario }: {
    /** «plata» va en Bóveda; «analisis» en Análisis Financiero. */
    modo: 'plata' | 'analisis';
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
    const [verCajas, setVerCajas] = useState(false);
    const [verMas, setVerMas] = useState(false);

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

    const [nuevoFijo, setNuevoFijo] = useState({ nombre: '', monto: '' });

    const activos = trabajadores.filter((t) => t.estado !== 'inactivo');
    const nominaAuto = nominaQuincena(activos);
    const fijosActivos = getCompromisos().filter((c) => c.activo && !c.esPropietario);
    const compromisos = fijosActivos.filter((c) => !repiteNomina(c, activos));
    const repetidos = fijosActivos.filter((c) => repiteNomina(c, activos));
    const fijosPagados = pagosFijos(gastos, hoyLocal());
    const fijosAuto = Math.max(fijosQuincena(compromisos), fijosDeGastos(gastos, hoyLocal()));
    const promedios = pagadoPorProveedor(pagos, proveedores, hoyLocal());
    const baja = enTemporadaBaja();
    // Dos renglones del mismo proveedor en Presupuestos se suman.
    const porNombre = new Map<string, number>();
    for (const x of leerPresupuestos()) {
        const nombre = proveedorDe(x, proveedores)?.nombre || x.proveedor;
        const quincena = quincenaDe(x, baja);
        if (quincena) porNombre.set(nombre, (porNombre.get(nombre) || 0) + quincena);
    }
    const topes = [...porNombre].map(([nombre, quincena]) => ({ nombre, quincena }));
    const topeDe = (nombre: string) => topes.find((t) => mismoNombre(t.nombre, nombre))?.quincena;
    const r = calcularCapital({ datos, nominaAuto, fijosAuto, bovedas, promedios, topes });

    // El colchón es ahorro: hay que tenerlo, pero no es un gasto que baje la ganancia.
    const ahorro = datos.filas.filter((f) => mismoNombre(f.concepto, 'Colchón')).reduce((s, f) => s + porQuincena(f), 0);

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
            const tope = topeDe(p.nombre);
            const quincena = tope ?? (fila ? porQuincena(fila) : (promedio?.porSemana || 0) * 2);
            return { ...p, fila, promedio, suyos, quincena, tope };
        })
        .sort((a, b) => b.quincena - a.quincena || b.suyos.length - a.suyos.length || a.nombre.localeCompare(b.nombre, 'es'));
    const sinNada = conDatos.filter((p) => !p.fila && !p.tope && !p.suyos.length).length;
    const visibles = verTodos ? conDatos : conDatos.filter((p) => p.fila || p.tope || p.suyos.length);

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
    const OFICIO: Record<string, string> = { panadero: 'Panadero', vendedor: 'Vendedor', cajero: 'Cajero/a', repartidor: 'Repartidor', administrador: 'Administrador', otro: 'Otro' };
    const CADA: Record<string, string> = { mensual: 'al mes', quincenal: 'cada quincena', solo_q1: 'en la 1ra quincena', solo_q2: 'en la 2da quincena' };
    // Lo escrito a mano de antes: solo se ofrece quitarlo, para que mande el detalle.
    const aMano = (clave: 'nomina' | 'fijos', auto: number) => datos[clave] !== undefined && (
        <div className="rounded-xl bg-amber-50 dark:bg-amber-900/30 p-2 space-y-1">
            <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                Hay una cifra puesta a mano. El detalle suma {formatCurrency(auto)}.
            </p>
            <Button variant="outline" className="h-9 rounded-xl text-xs" onClick={() => cambiar({ ...datos, [clave]: undefined })}>
                Usar {formatCurrency(auto)}
            </Button>
        </div>
    );

    const editable = (clave: string, nombre: string, detalle: string, valor: number, guardar: (monto: number) => void) => (
        <div key={clave} className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800">
            <span className="min-w-0 text-sm">
                <span className="block font-bold truncate">{nombre}</span>
                <span className="block text-xs text-slate-500">{detalle}</span>
            </span>
            <Input
                key={`${clave}-${valor}`}
                inputMode="numeric"
                aria-label={`Cambiar ${nombre}`}
                className={`${campo} w-32 shrink-0 text-right font-black`}
                defaultValue={escrito(valor || undefined)}
                placeholder="Escribir"
                onBlur={(e) => {
                    const monto = num(e.target.value);
                    if (monto && monto !== valor && window.confirm(`${nombre}: cambiar a ${formatCurrency(monto)}. ¿Guardar?`)) guardar(monto);
                    else e.target.value = String(escrito(valor || undefined) ?? '');
                }}
            />
        </div>
    );

    const cambiarSueldo = async (t: Trabajador, salarioBase: number) => {
        try {
            const nuevo = { ...t, salarioBase };
            await db.updateTrabajador(nuevo);
            setTrabajadores((l) => l.map((x) => (x.id === t.id ? nuevo : x)));
            window.dispatchEvent(new CustomEvent('nexus-realtime-change', { detail: { table: 'trabajadores', eventType: 'UPDATE', id: t.id } }));
            toast.success('Sueldo guardado en Nómina');
        } catch {
            toast.error('No se pudo guardar el sueldo');
        }
    };

    const agregarFijo = async () => {
        const nombre = nuevoFijo.nombre.trim();
        const monto = num(nuevoFijo.monto);
        if (!nombre || !monto) { toast.error('Escribe el nombre y cuánto es al mes'); return; }
        // Aparato nuevo: traer primero la copia de la nube, para no reemplazarla con un solo renglón.
        if (!localStorage.getItem('dp_compromisos_fijos')) {
            const nube = await db.getBackup('compromisos_fijos_data').catch(() => null);
            if (Array.isArray(nube) && nube.length) localStorage.setItem('dp_compromisos_fijos', JSON.stringify(nube));
        }
        if (getCompromisos().some((c) => mismoNombre(c.nombre, nombre))) { toast.error(`Ya existe «${nombre}». Cambia su valor arriba.`); return; }
        addCompromiso({ nombre, monto, categoria: /arriendo/i.test(nombre) ? 'Arriendo' : 'Servicios', diaDeCobro: 1, frecuencia: 'mensual', activo: true });
        setNuevoFijo({ nombre: '', monto: '' });
    };

    // Ficha del negocio: los mismos valores de esta tarjeta, renglón por renglón.
    const fichaProveedores = unaVez(conDatos.filter((p) => p.quincena > 0).map((p) => ({
        compartido: p.tope !== undefined || !!p.fila,
        nombre: p.nombre,
        detalle: p.tope ? 'Fijo: el de Presupuestos'
            : p.fila ? `Fijo: ${p.fila.cada === 'semana' ? 'cada semana' : p.fila.cada === 'mes' ? 'cada mes' : 'cada quincena'}`
                : `Variable: cerca de ${formatCurrency(Math.round(p.quincena / 2))} por semana`,
        monto: p.quincena,
    })));
    const fichaOtros = [
        ...datos.filas.filter((f) => !esProveedor(f.concepto) && !mismoNombre(f.concepto, 'Colchón') && !topes.some((t) => mismoNombre(t.nombre, f.concepto)))
            .map((f) => ({ nombre: f.concepto || 'Sin nombre', monto: porQuincena(f) })),
        ...topes.filter((t) => !esProveedor(t.nombre)).map((t) => ({ nombre: t.nombre, detalle: 'Presupuesto', monto: t.quincena })),
    ].filter((x) => x.monto > 0);
    const costoOtros = r.necesito - r.nomina - r.fijos - ahorro;

    return (
        <Card className="rounded-3xl">
            <CardContent className="p-5 space-y-4">
                {modo === 'analisis' && (
                    <FichaNegocio
                        faltan={r.faltan} formatCurrency={formatCurrency}
                        nomina={cuadrar(datos.nomina !== undefined ? [] : activos.map((t) => ({ nombre: t.nombre, detalle: OFICIO[t.rol] || t.rol, monto: Math.round((Number(t.salarioBase) || 0) / 2) })), r.nomina, 'Nómina')}
                        compromisos={cuadrar(datos.fijos !== undefined ? [] : compromisos.map((c) => ({ nombre: c.nombre, detalle: `${formatCurrency(c.monto)} ${CADA[c.frecuencia || 'mensual'] || 'al mes'}; aquí lo de la quincena`, monto: Math.round(compromisoAMensual(c) / 2) })), r.fijos, 'Arriendo y servicios')}
                        proveedores={fichaProveedores}
                        otros={cuadrar(fichaOtros, costoOtros - fichaProveedores.reduce((s, x) => s + x.monto, 0), 'Otros')}
                        gastos={gastos} pagos={pagos} listaProveedores={proveedores}
                        debe={{ nomina: r.nomina, fijos: r.fijos, otros: costoOtros }}
                    />
                )}
                {modo === 'analisis' && (
                    <Button variant="outline" onClick={() => setVerMas(!verMas)} className="w-full h-11 rounded-xl font-black">
                        {verMas ? 'Ocultar' : 'Ver lo que de verdad salió y el termómetro'}
                    </Button>
                )}
                {modo === 'analisis' && verMas && (
                    <UtilidadSemaforo
                        gastos={gastos} pagos={pagos} proveedores={proveedores} faltan={r.faltan} formatCurrency={formatCurrency}
                        debe={{ nomina: r.nomina, fijos: r.fijos, otros: r.necesito - r.nomina - r.fijos - ahorro }}
                    />
                )}
                {modo === 'analisis' && verMas && (
                    <Termometro
                        gastos={gastos} pagos={pagos} proveedores={proveedores} faltan={r.faltan} formatCurrency={formatCurrency}
                        debe={{ nomina: r.nomina, fijos: r.fijos, otros: r.necesito - r.nomina - r.fijos - ahorro }}
                    />
                )}

                <div>
                    <h3 className="font-black text-slate-900 dark:text-white">{modo === 'plata' ? 'Mi plata' : 'Para esta quincena'}</h3>
                    <p className="text-xs text-slate-500">Lo que hay que tener, sin contar tu sueldo, contra lo que hay en las cajas.</p>
                </div>

                <div className="grid sm:grid-cols-3 gap-1 sm:gap-2">
                    {cifra('Necesito', r.necesito)}
                    {cifra('Tengo', r.tengo)}
                    {r.diferencia < 0
                        ? cifra('Me falta', -r.diferencia, color(r.diferencia))
                        : r.faltan.length === 0 && cifra('Me sobra', r.diferencia, color(r.diferencia))}
                </div>

                <button type="button" className="text-xs font-bold underline text-slate-600 dark:text-slate-300" onClick={() => setVerCajas(!verCajas)}>
                    {verCajas ? 'Ocultar las cajas' : 'Ver de dónde sale lo que tengo'}
                </button>
                {verCajas && (
                    <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 px-3 py-1">
                        {[...bovedas].filter((b) => b.saldo).sort((a, b) => b.saldo - a.saldo).map((b) => (
                            <div key={b.id} className="flex justify-between gap-2 text-sm py-1 border-b border-slate-100 dark:border-slate-800">
                                <span className="font-bold truncate">{b.nombre}</span>
                                <span className={`font-black shrink-0 ${b.saldo < 0 ? color(-1) : ''}`}>{formatCurrency(b.saldo)}</span>
                            </div>
                        ))}
                        <div className="flex justify-between gap-2 text-sm py-1 font-black">
                            <span>Total</span>
                            <span>{formatCurrency(r.tengo)}</span>
                        </div>
                        <p className="text-xs text-slate-500 py-1">
                            Es lo que la app dice que hay en cada caja. Si salió plata y no se anotó, aquí se ve más de lo que hay.
                        </p>
                    </div>
                )}

                {r.faltan.length > 0 && (
                    <p className="text-xs font-bold text-amber-700 dark:text-amber-400">
                        Falta anotar {r.faltan.join(', ')}. La cifra real puede ser mayor.
                    </p>
                )}

                {modo === 'plata' ? (
                    <>
                        {r.cajas.filter((c) => c.tiene < c.necesita).map((c) => (
                            <p key={c.caja} className={`text-xs font-bold ${color(-1)}`}>
                                A {c.caja} le falta {formatCurrency(c.necesita - c.tiene)}
                            </p>
                        ))}
                        <p className="text-xs text-slate-500">Si vas ganando y de dónde sale cada cifra: en Análisis Financiero.</p>
                    </>
                ) : (
                    <>
                        <div className="rounded-2xl bg-slate-50 dark:bg-slate-800/50 px-3 py-1">
                            {linea('Nómina', datos.nomina !== undefined ? 'escrito a mano' : `${activos.length} ${activos.length === 1 ? 'persona' : 'personas'}`, r.nomina, 'n')}
                            {linea('Arriendo, servicios y cuotas', datos.fijos !== undefined ? 'escrito a mano' : '', r.fijos, 'f')}
                            {linea('Proveedores y otros', '', r.necesito - r.nomina - r.fijos, 'p')}
                        </div>
                        <Button variant="outline" onClick={() => setAbierto(!abierto)} className="w-full h-11 rounded-xl font-black">
                            {abierto ? 'Cerrar el detalle' : 'Ver de dónde sale y cambiar'}
                        </Button>
                    </>
                )}

                {modo === 'analisis' && abierto && (
                    <div className="space-y-4">
                        <div className="space-y-2">
                            <p className="text-xs font-black text-slate-600 dark:text-slate-300">Nómina por quincena: {formatCurrency(r.nomina)}</p>
                            {activos.length === 0 && <p className="text-xs text-slate-500">En este aparato no hay trabajadores registrados.</p>}
                            {activos.length > 0 && <p className="text-xs text-slate-500">Para cambiar un sueldo, escribe encima (es el sueldo del mes).</p>}
                            {[...activos].sort((a, b) => (a.rol || '').localeCompare(b.rol || '') || a.nombre.localeCompare(b.nombre, 'es')).map((t) => editable(t.id, t.nombre, `${OFICIO[t.rol] || t.rol || 'Sin oficio'} · ${formatCurrency(Math.round((Number(t.salarioBase) || 0) / 2))} por quincena`, Number(t.salarioBase) || 0, (m) => cambiarSueldo(t, m)))}
                            {aMano('nomina', nominaAuto)}
                            {repetidos.length > 0 && (
                                <p className="text-xs text-slate-500">No se suman, porque la nómina ya cuenta: {repetidos.map((c) => c.nombre).join(', ')}.</p>
                            )}
                        </div>

                        <div className="space-y-2">
                            <p className="text-xs font-black text-slate-600 dark:text-slate-300">Arriendo y servicios por quincena: {formatCurrency(r.fijos)}</p>
                            {compromisos.length > 0 && <p className="text-xs text-slate-500">Lo fijo. Para cambiarlo, escribe encima:</p>}
                            {compromisos.map((c) => editable(c.id, c.nombre, `${CADA[c.frecuencia || 'mensual'] || 'al mes'} · ${formatCurrency(Math.round(compromisoAMensual(c) / 2))} por quincena`, c.monto, (m) => { updateCompromiso(c.id, { monto: m }); setNuevoFijo((n) => ({ ...n })); }))}
                            {fijosPagados.length > 0 && <p className="text-xs text-slate-500">Pagado en los últimos 30 días (cuenta la mitad):</p>}
                            {fijosPagados.map((g) => linea(g.descripcion, new Date(g.fecha.length > 10 ? g.fecha : `${g.fecha}T12:00:00`).toLocaleDateString('es-CO'), g.monto, g.id))}
                            {!compromisos.length && !fijosPagados.length && (
                                <p className="text-xs text-slate-500">En este aparato no hay compromisos ni pagos de arriendo o servicios.</p>
                            )}
                            {datos.fijos === undefined && compromisos.length > 0 && fijosPagados.length > 0 && (
                                <p className="text-xs text-slate-500">Se usa el mayor de los dos, para no contar doble.</p>
                            )}
                            <p className="text-xs text-slate-500">Agregar arriendo, luz, agua u otro fijo (valor al mes):</p>
                            <div className="flex flex-wrap gap-2">
                                <Input aria-label="Nombre del gasto fijo" className={`${campo} w-full`} placeholder="Nombre: arriendo, luz, agua..." value={nuevoFijo.nombre} onChange={(e) => setNuevoFijo({ ...nuevoFijo, nombre: e.target.value })} />
                                <Input aria-label="Valor al mes" inputMode="numeric" className={`${campo} flex-1 min-w-0`} placeholder="Valor al mes" value={nuevoFijo.monto} onChange={(e) => setNuevoFijo({ ...nuevoFijo, monto: e.target.value })} />
                                <Button variant="outline" className="h-10 rounded-xl shrink-0" onClick={agregarFijo}>Agregar</Button>
                            </div>
                            {aMano('fijos', fijosAuto)}
                        </div>

                        <div className="space-y-3">
                            <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                Proveedores ({proveedores.length}): manda lo que pusiste en Presupuestos; si no tiene, el promedio de lo pagado.
                            </p>
                            {visibles.map((p) => (
                                <div key={p.id} className="space-y-2 border-b border-slate-100 dark:border-slate-800 pb-3">
                                    <div className="flex justify-between gap-2 text-sm">
                                        <span className="font-black min-w-0 truncate">{p.nombre}</span>
                                        <span className="shrink-0 text-xs text-slate-500">
                                            {p.quincena ? `${formatCurrency(Math.round(p.quincena / 2))} / semana` : p.suyos.length ? 'falta otro pago' : 'sin pagos'}
                                        </span>
                                    </div>
                                    {p.tope ? (
                                        <p className="text-xs font-bold text-slate-600 dark:text-slate-300">
                                            Presupuesto: {formatCurrency(p.tope)} por quincena. Se cambia en la pestaña Presupuestos.
                                            {(p.promedio?.porSemana || 0) * 2 > p.tope * 1.2 && (
                                                <span className="block text-amber-700 dark:text-amber-400">En la práctica pagas cerca de {formatCurrency((p.promedio?.porSemana || 0) * 2)}: ajústalo.</span>
                                            )}
                                        </p>
                                    ) : (
                                        <Input
                                            className={campo}
                                            inputMode="numeric"
                                            aria-label={`Cuánto pagas a ${p.nombre}`}
                                            placeholder={p.quincena && !p.fila ? `${escrito(p.quincena)} por quincena (app)` : 'Cuánto pagas cada vez'}
                                            value={escrito(p.fila?.monto || undefined)}
                                            onChange={(e) => escribirProveedor(p.nombre, e.target.value)}
                                        />
                                    )}
                                    {p.fila && !p.tope && selects(p.fila)}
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
