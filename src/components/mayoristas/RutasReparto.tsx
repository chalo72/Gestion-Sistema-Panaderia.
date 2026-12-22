import { useEffect, useMemo, useRef, useState } from 'react';
import {
    Truck, MapPin, Store, Users, Plus, Trash2, ArrowUp, ArrowDown, Clock, ChevronDown, ChevronUp,
    AlertTriangle, CheckCircle2, Package, TrendingUp, TrendingDown, Minus, Navigation, Lightbulb,
    PlayCircle, ClipboardCheck, Banknote, X, Home,
} from 'lucide-react';
import { CrearProductoDespacho, VentasCasaEnCasa, DatosTiendaParada, SeccionCasaEnCasa } from '@/components/mayoristas/DespachoExtras';
import { cargarTiendas, cargarTiendasLocal, guardarTienda, type DatosTienda } from '@/lib/despachos-nube';
import RecibimientoRuta from '@/components/mayoristas/RecibimientoRuta';
import { despachoDesdeRecibimiento, textoRecibimiento, totalesRecibimiento, cajaRutasAbierta, motivoIngresoRuta, type CajaAbiertaRef } from '@/lib/recibimiento-ruta';
import { textoEmpaque, type DatosProductoDespacho } from '@/lib/producto-despacho';
import { totalesRutas, rangoTotales, plataEntregada, moverAncla, etiquetaPeriodo, type PeriodoTotales } from '@/lib/totales-rutas';
import { IngresoCajaRuta } from '@/components/mayoristas/RecibimientoRuta';
import { toast } from 'sonner';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import { db } from '@/lib/database';
import { useCan } from '@/contexts/AuthContext';
import { consultarAgente } from '@/constants/agentes';
import { dbNube } from '@/lib/nube-kv';
import { generateUUID } from '@/lib/safe-utils';
import type { Cliente } from '@/types';
import {
    analizarTiendas, analizarVendedores, nombresVendedores, resumenDespacho, sugerirCargaTienda, enlaceRutaMaps,
    sincronizarLineasConCarga, nuevoParada, netoParada, creditoParada, fechaLocal, horaLocal,
    cargarDesdeNube, guardarDespachos, guardarRutas, NOMBRES_DIA, catalogoDespacho, cargarRutasLocal, cargarDespachosLocal, mezclarPorId,
    TOPE_DEVOLUCION_PCT, infraccionesTopeDevolucion, mensajeTopeDevolucion, unidadesParada,
    agruparPorPueblo, aplanarPueblos, SIN_PUEBLO, utilidadRuta, contextoRutaIA, COMISION_VENDEDOR_PCT, pagoVendedor, rangoPeriodo, type PeriodoPago, type ParadaRuta,
    type CatalogoLinea, type ConfigMargenes, type Despacho, type LineaCarga, type MetodoCobro,
    type MotivoRecogida, type RutaReparto, type AnalisisTienda,
} from '@/lib/rutas-reparto';

interface Props {
    catalogo: CatalogoLinea[];
    clientes: Cliente[];
    config: ConfigMargenes;
    creditosClientes?: any[];
    addCreditoCliente?: (c: any) => Promise<void>;
    updateCliente: (id: string, updates: any) => Promise<void>;
    formatCurrency: (v: number) => string;
    usuarioId: string;
    /** Crea un producto completo en Gestión de Productos desde el despacho (2026-12-18). */
    onCrearPan?: (d: DatosProductoDespacho) => Promise<CatalogoLinea | null>;
    /** Para el formulario de producto nuevo: proveedores, categorías existentes y nombres ya usados. */
    proveedores?: { id: string; nombre: string }[];
    categoriasProducto?: string[];
    nombresProductos?: string[];
    /** Crea una tienda nueva (cliente mayorista) desde el editor de ruta, en el pueblo elegido. */
    onCrearTienda?: (d: { nombre: string; ciudad: string; telefono?: string }) => Promise<{ id: string; nombre: string; ciudad?: string } | null>;
    /** Plata del recibimiento → caja "Rutas" (2026-12-18). */
    cajasAbiertas?: CajaAbiertaRef[];
    registrarMovimientoCaja?: (mov: { tipo: 'entrada' | 'salida'; monto: number; motivo: string }, tipo?: 'entrada' | 'salida', motivo?: string, usuarioId?: string, cajaId?: string) => Promise<void>;
}

type Seccion = 'despachos' | 'rutas' | 'tiendas' | 'casa' | 'vendedores';

const MOTIVOS: { id: MotivoRecogida; label: string }[] = [
    { id: 'sobrante', label: 'Sobrante (vuelve al stock)' },
    { id: 'cambio', label: 'Cambio (se repone)' },
    { id: 'danado', label: 'Dañado / vencido' },
];

const num = (v: string): number => {
    const x = parseFloat(v);
    return Number.isFinite(x) && x > 0 ? x : 0;
};

const SEMAFORO: Record<AnalisisTienda['semaforo'], { label: string; cls: string }> = {
    verde: { label: 'Sana', cls: 'bg-emerald-100 text-emerald-700' },
    amarillo: { label: 'Vigilar', cls: 'bg-amber-100 text-amber-700' },
    rojo: { label: 'Atender', cls: 'bg-rose-100 text-rose-700' },
};

const ESTADO_LABEL: Record<Despacho['estado'], { label: string; cls: string }> = {
    cargado: { label: 'Cargado', cls: 'bg-slate-100 text-slate-700' },
    en_ruta: { label: 'En ruta', cls: 'bg-indigo-100 text-indigo-700' },
    liquidado: { label: 'Liquidado', cls: 'bg-emerald-100 text-emerald-700' },
};

const inputCls = 'h-9 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 text-sm font-bold text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-400';

/** Controles del modal Nuevo despacho: el body global usa color #f1f5f9 y deja selects/placeholders ilegibles. */
const ndFieldCls =
    'h-9 w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2.5 text-sm font-bold !text-slate-900 dark:!text-slate-100 outline-none focus:border-indigo-500 placeholder:!text-slate-500 dark:placeholder:!text-slate-400 [color-scheme:light] dark:[color-scheme:dark]';
const ndOptionCls = 'bg-white text-slate-900 dark:bg-slate-900 dark:text-slate-100';
const ndLabelCls = 'block text-[11px] font-black uppercase tracking-widest text-slate-700 dark:text-slate-300 mb-1';

export default function RutasReparto({
    catalogo, clientes, config, creditosClientes, addCreditoCliente, updateCliente, formatCurrency, usuarioId, onCrearPan, onCrearTienda,
    proveedores = [], categoriasProducto = [], nombresProductos = [],
    cajasAbiertas = [], registrarMovimientoCaja,
}: Props) {
    const [seccion, setSeccion] = useState<Seccion>('despachos');
    // 2026-12-12 ("se demora mucho en cargar"): se muestra de una vez lo guardado en este aparato;
    // la nube se mezcla cuando responda (antes se esperaba a la nube y, pausada, tardaba mucho).
    const [rutas, setRutas] = useState<RutaReparto[]>(() => cargarRutasLocal());
    const [despachos, setDespachos] = useState<Despacho[]>(() => cargarDespachosLocal());
    const [trabajadores, setTrabajadores] = useState<string[]>([]);
    const [cargado, setCargado] = useState(true);

    const [editandoRuta, setEditandoRuta] = useState<RutaReparto | null>(null);
    const [nuevoDespacho, setNuevoDespacho] = useState(false);
    const [detalleId, setDetalleId] = useState<string | null>(null);
    const [tiendas, setTiendas] = useState<Record<string, DatosTienda>>(() => cargarTiendasLocal());

    useEffect(() => {
        let vivo = true;
        cargarTiendas().then(t => { if (vivo) setTiendas(prev => ({ ...prev, ...t })); }).catch(() => {});
        cargarDesdeNube(dbNube).then(r => {
            if (!vivo) return;
            // Mezclar, no reemplazar: si ya se editó algo mientras llegaba la nube, gana lo más nuevo
            setRutas(prev => mezclarPorId(prev, r.rutas));
            setDespachos(prev => mezclarPorId(prev, r.despachos));
        }).catch(() => { /* sin nube: queda lo de este aparato */ }).finally(() => { if (vivo) setCargado(true); });
        db.getAllTrabajadores().then((lista: any[]) => {
            if (!vivo) return;
            setTrabajadores(lista.filter(t => t.estado === 'activo').map(t => t.nombre).filter(Boolean));
        }).catch(() => {});
        return () => { vivo = false; };
    }, []);

    const clientesRef = useMemo(() => clientes.map(c => ({
        id: c.id, nombre: c.nombre, margenPersonalizado: c.margenPersonalizado,
        direccion: c.direccion, ciudad: c.ciudad, telefono: c.telefono,
    })), [clientes]);

    const deudas = useMemo(() => {
        const m: Record<string, number> = {};
        for (const c of creditosClientes || []) {
            if (c.estado === 'pagado' || !c.clienteId) continue;
            m[c.clienteId] = (m[c.clienteId] || 0) + (Number(c.saldo) || 0);
        }
        return m;
    }, [creditosClientes]);

    const analisis = useMemo(
        () => analizarTiendas(despachos, clientesRef, { config, deudas }),
        [despachos, clientesRef, config, deudas],
    );
    const vendedores = useMemo(() => analizarVendedores(despachos), [despachos]);
    // Todos los vendedores conocidos: Nómina + los escritos antes en rutas y despachos
    const listaVendedores = useMemo(() => nombresVendedores(trabajadores, rutas, despachos), [trabajadores, rutas, despachos]);

    // ── persistencia ─────────────────────────────────────────────────────────
    const guardarListaRutas = (lista: RutaReparto[]) => { setRutas(lista); guardarRutas(dbNube, lista); };
    const despachosRef = useRef<Despacho[]>([]);
    despachosRef.current = despachos;
    const guardarListaDespachos = (lista: Despacho[]) => { despachosRef.current = lista; setDespachos(lista); guardarDespachos(dbNube, lista); };

    const guardarDespacho = (d: Despacho): Despacho => {
        const nuevo = { ...d, actualizadoEn: Date.now() };
        const actuales = despachosRef.current;
        const existe = actuales.some(x => x.id === d.id);
        guardarListaDespachos(existe ? actuales.map(x => (x.id === d.id ? nuevo : x)) : [nuevo, ...actuales]);
        return nuevo;
    };

    // ── acciones del flujo ───────────────────────────────────────────────────
    const salirARuta = async (d: Despacho): Promise<Despacho> => {
        if (d.carga.length === 0) { toast.error('Primero carga el pan que se lleva.'); return d; }
        let actual = { ...d };
        if (!actual.stockSalidaAplicado) {
            try {
                await db.batchAjustarStock(actual.carga.filter(c => c.cantidad > 0).map(c => ({
                    productoId: c.productoId,
                    cantidad: c.cantidad,
                    tipo: 'salida',
                    motivo: `Despacho ruta: ${actual.rutaNombre} · ${actual.vendedor} · ${actual.fecha}`,
                })));
                actual.stockSalidaAplicado = true;
            } catch (e) {
                console.warn('[Rutas] no se pudo descontar inventario', e);
                toast.warning('Salió a ruta, pero no se pudo descontar el inventario. Revísalo en Inventario.');
            }
        }
        actual = { ...actual, estado: 'en_ruta', horaSalida: actual.horaSalida || horaLocal() };
        const guardado = guardarDespacho(sincronizarLineasConCarga(actual));
        toast.success('Despacho en ruta. Inventario descontado.');
        return guardado;
    };

    const liquidar = async (d: Despacho): Promise<Despacho> => {
        let actual = { ...d };
        const excesoDev = infraccionesTopeDevolucion(actual);
        const msgTope = mensajeTopeDevolucion(excesoDev);
        if (msgTope) {
            toast.error(msgTope);
            return d;
        }
        const r = resumenDespacho(actual);
        if (!actual.stockRegresoAplicado) {
            const entradas = actual.regreso.filter(x => x.buenos > 0);
            if (entradas.length > 0) {
                try {
                    await db.batchAjustarStock(entradas.map(x => ({
                        productoId: x.productoId,
                        cantidad: x.buenos,
                        tipo: 'entrada',
                        motivo: `Regreso de ruta: ${actual.rutaNombre} · ${actual.vendedor} · ${actual.fecha}`,
                    })));
                    actual.stockRegresoAplicado = true;
                } catch (e) {
                    console.warn('[Rutas] no se pudo reingresar inventario', e);
                    toast.warning('No se pudo devolver el sobrante al inventario. Hazlo a mano en Inventario.');
                }
            } else actual.stockRegresoAplicado = true;
        }
        if (!actual.creditosRegistrados) {
            let ok = true;
            if (addCreditoCliente) {
                for (const p of actual.paradas) {
                    const pend = creditoParada(p);
                    if (!p.visitada || pend <= 0) continue;
                    try {
                        await addCreditoCliente({
                            clienteId: p.clienteId,
                            clienteNombre: p.clienteNombre,
                            monto: pend,
                            saldo: pend,
                            descripcion: `Entrega ruta ${actual.rutaNombre} · ${actual.vendedor}`,
                            fecha: new Date(`${actual.fecha}T12:00:00`).toISOString(),
                            items: p.lineas.filter(l => l.dejado - l.recogido > 0).map(l => ({
                                productoId: l.productoId, nombre: l.nombre, cantidad: l.dejado - l.recogido,
                                precioUnitario: l.precioUnit, subtotal: (l.dejado - l.recogido) * l.precioUnit,
                            })),
                            usuarioId,
                            estado: 'activo',
                            pagos: [],
                        });
                    } catch (e) {
                        ok = false;
                        console.warn('[Rutas] no se pudo crear crédito', e);
                    }
                }
            } else if (r.porCobrarCredito > 0) ok = false;
            actual.creditosRegistrados = ok;
            if (!ok) toast.warning('Algunos saldos no pasaron a Créditos Clientes. Regístralos allí a mano.');
        }
        actual = { ...actual, estado: 'liquidado', horaRegreso: actual.horaRegreso || horaLocal() };
        const guardado = guardarDespacho(actual);
        toast.success(r.porCobrarCredito > 0
            ? `Despacho liquidado. ${formatCurrency(r.porCobrarCredito)} pasaron a Créditos Clientes.`
            : 'Despacho liquidado.');
        return guardado;
    };

    const detalle = despachos.find(d => d.id === detalleId) || null;
    const tabs: { id: Seccion; label: string; icon: any }[] = [
        { id: 'despachos', label: 'Despachos', icon: Truck },
        { id: 'rutas', label: 'Rutas', icon: MapPin },
        { id: 'tiendas', label: 'Tiendas · Análisis', icon: Store },
        { id: 'casa', label: 'Casa en casa', icon: Home },
        { id: 'vendedores', label: 'Vendedores', icon: Users },
    ];

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
                {tabs.map(t => (
                    <button
                        key={t.id}
                        onClick={() => setSeccion(t.id)}
                        className={cn(
                            'flex items-center gap-2 px-4 h-10 rounded-xl text-xs font-black uppercase tracking-widest border transition-all',
                            seccion === t.id ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white dark:bg-slate-900 text-slate-500 border-slate-200 dark:border-slate-700',
                        )}
                    >
                        <t.icon className="w-4 h-4" /> {t.label}
                    </button>
                ))}
            </div>

            {!cargado && <p className="text-xs font-bold text-slate-400 uppercase tracking-widest">Cargando rutas…</p>}

            {seccion === 'despachos' && (
                <SeccionDespachos
                    despachos={despachos}
                    formatCurrency={formatCurrency}
                    onNuevo={() => setNuevoDespacho(true)}
                    onAbrir={id => setDetalleId(id)}
                    onEliminar={id => {
                        if (!window.confirm('¿Eliminar este despacho? Si ya salió, el inventario NO se devuelve solo.')) return;
                        guardarListaDespachos(despachos.filter(d => d.id !== id));
                    }}
                />
            )}
            {seccion === 'rutas' && (
                <SeccionRutas
                    rutas={rutas}
                    clientes={clientesRef}
                    onNueva={() => setEditandoRuta({ id: generateUUID(), nombre: '', zona: 'ciudad', dias: [], paradas: [], actualizadoEn: Date.now() })}
                    onEditar={setEditandoRuta}
                    onEliminar={id => {
                        if (!window.confirm('¿Eliminar esta ruta?')) return;
                        guardarListaRutas(rutas.filter(r => r.id !== id));
                    }}
                    editandoId={editandoRuta?.id ?? null}
                    editor={editandoRuta ? (
                        <EditorRuta
                            key={editandoRuta.id}
                            enLinea
                            ruta={editandoRuta}
                            clientes={clientesRef}
                            onCrearTienda={onCrearTienda}
                            trabajadores={listaVendedores}
                            onCerrar={() => setEditandoRuta(null)}
                            onGuardar={r => {
                                const nueva = { ...r, actualizadoEn: Date.now() };
                                guardarListaRutas(rutas.some(x => x.id === r.id) ? rutas.map(x => (x.id === r.id ? nueva : x)) : [nueva, ...rutas]);
                                setEditandoRuta(null);
                                toast.success('Ruta guardada');
                            }}
                        />
                    ) : null}
                />
            )}
            {seccion === 'tiendas' && (
                <SeccionTiendas
                    analisis={analisis}
                    clientes={clientes}
                    despachos={despachos}
                    formatCurrency={formatCurrency}
                    config={config}
                    onGuardarMargen={async (id, m) => {
                        await updateCliente(id, { margenPersonalizado: m });
                        toast.success(m === undefined ? 'Margen especial quitado' : `Margen de la tienda: ${m}%`);
                    }}
                />
            )}
            {seccion === 'casa' && <SeccionCasaEnCasa despachos={despachos} formatCurrency={formatCurrency} />}
            {seccion === 'vendedores' && (
                <SeccionVendedores
                    vendedores={vendedores}
                    formatCurrency={formatCurrency}
                    despachos={despachos}
                    onPagar={(ids, monto) => {
                        // Marca las rutas como pagadas al vendedor (2026-12-12)
                        const hoy = fechaLocal();
                        for (const d of despachosRef.current.filter(x => ids.includes(x.id))) {
                            guardarDespacho({ ...d, comisionPagadaEn: hoy, comisionPagadaMonto: utilidadRuta(resumenDespacho(d), d.comisionVendedorPct ?? COMISION_VENDEDOR_PCT).comisionVendedor });
                        }
                        toast.success(`Pago de ${formatCurrency(monto)} registrado.`);
                    }}
                />
            )}


            {nuevoDespacho && (
                <NuevoDespacho
                    rutas={rutas}
                    catalogo={catalogo}
                    trabajadores={listaVendedores}
                    despachos={despachos}
                    onCrearPan={onCrearPan}
                    proveedores={proveedores}
                    categoriasProducto={categoriasProducto}
                    nombresProductos={nombresProductos}
                    onCerrar={() => setNuevoDespacho(false)}
                    onCrear={d => {
                        const guardado = guardarDespacho(sincronizarLineasConCarga(d));
                        setNuevoDespacho(false);
                        setDetalleId(guardado.id);
                        toast.success('Despacho creado. Cuando salga el vendedor, pulsa "Salir a ruta".');
                    }}
                />
            )}

            {detalle && (
                <DetalleDespacho
                    key={detalle.id}
                    despacho={detalle}
                    clientes={clientesRef}
                    catalogo={catalogo}
                    formatCurrency={formatCurrency}
                    onGuardar={guardarDespacho}
                    onSalir={salirARuta}
                    onLiquidar={liquidar}
                    onCerrar={() => setDetalleId(null)}
                    cajasAbiertas={cajasAbiertas}
                    registrarMovimientoCaja={registrarMovimientoCaja}
                    usuarioId={usuarioId}
                    tiendas={tiendas}
                    onGuardarTienda={async t => {
                        setTiendas(prev => ({ ...prev, [t.clienteId]: t }));
                        await guardarTienda(t);
                    }}
                />
            )}
        </div>
    );
}

// ═════════════════════════════════════════════════════════════════════════════
// DESPACHOS
// ═════════════════════════════════════════════════════════════════════════════
function SeccionDespachos({ despachos, formatCurrency, onNuevo, onAbrir, onEliminar }: {
    despachos: Despacho[]; formatCurrency: (v: number) => string;
    onNuevo: () => void; onAbrir: (id: string) => void; onEliminar: (id: string) => void;
}) {
    const ordenados = [...despachos].sort((a, b) => (b.fecha + (b.horaSalida || '')).localeCompare(a.fecha + (a.horaSalida || '')));
    const [periodo, setPeriodo] = useState<PeriodoTotales>('semana');
    const [ancla, setAncla] = useState(() => fechaLocal());
    const { desde, hasta } = useMemo(() => rangoTotales(periodo, ancla), [periodo, ancla]);
    const activos = ordenados.filter(d => d.estado !== 'liquidado');
    const todosHechos = ordenados.filter(d => d.estado === 'liquidado');
    const hechos = todosHechos.filter(d => d.fecha >= desde && d.fecha <= hasta).slice(0, periodo === 'todo' ? 30 : 200);
    const fila = (d: Despacho) => {
        const r = resumenDespacho(d);
        return (
            <Card key={d.id} className="rounded-2xl border-slate-200 dark:border-slate-800">
                <CardContent className="p-4 flex flex-wrap items-center gap-3 justify-between">
                    <button className="text-left flex-1 min-w-[200px]" onClick={() => onAbrir(d.id)}>
                        <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-black text-slate-800 dark:text-slate-100">{d.rutaNombre || 'Sin ruta'}</span>
                            <span className={cn('text-[10px] font-black uppercase px-2 py-0.5 rounded-full', ESTADO_LABEL[d.estado].cls)}>{ESTADO_LABEL[d.estado].label}</span>
                        </div>
                        <p className="text-xs text-slate-500 font-bold mt-0.5">
                            {d.fecha} · {d.vendedor || 'Sin vendedor'}{d.horaSalida ? ` · salió ${d.horaSalida}` : ''}
                        </p>
                        {d.recibimiento ? (() => {
                            const tr = totalesRecibimiento(d.recibimiento);
                            const tu = tr.unidades;
                            return (
                                <p className="text-[11px] text-slate-600 dark:text-slate-400 font-bold mt-1">
                                    Llevó {tu.llevo} · tiendas {tu.tiendas} · casa {tu.casa}{tu.fiado ? ` · fió ${tu.fiado}` : ''}{tu.regalo ? ` · regaló ${tu.regalo}` : ''} · volvió {tu.devuelto + tu.danado}
                                    <span className="block">Entregó {tr.entregado === null ? 'sin anotar' : formatCurrency(tr.entregado)} de {formatCurrency(tr.cuadre.entregar)}{tr.cuadre.fiadoValor > 0 ? ` · fiado ${formatCurrency(tr.cuadre.fiadoValor)}` : ''}</span>
                                </p>
                            );
                        })() : (
                        <p className="text-[11px] text-slate-400 font-bold mt-1">
                            Cargó {r.totalCargado} · dejó {r.totalDejado} · recogió {r.totalRecogido} · {r.tiendasVisitadas}/{r.tiendasTotal} tiendas
                            {d.estado === 'liquidado' && r.faltanteUnidades > 0 && <span className="text-rose-600"> · faltan {r.faltanteUnidades}</span>}
                            {!d.recibimiento && plataEntregada(d) !== null && <span className="block text-slate-600 dark:text-slate-400">Entregó {formatCurrency(plataEntregada(d) ?? 0)}</span>}
                        </p>
                        )}
                        {d.estado === 'liquidado' && r.ventaTotal <= 0 && (plataEntregada(d) ?? 0) > 0 && (
                            <p className="text-[11px] text-amber-800 dark:text-amber-300 font-black mt-0.5">
                                Falta anotar el pan que vendió. Solo se sabe la plata que entregó.
                            </p>
                        )}
                        {r.ventasCasaCount > 0 && (
                            <p className="text-[11px] text-emerald-700 font-bold mt-0.5">
                                Casa en casa: {r.ventasCasaCount} ventas · {r.totalVendidoCasa} panes · {formatCurrency(r.ventaCasa)}
                            </p>
                        )}
                    </button>
                    <div className="text-right">
                        {r.ventaTotal <= 0 && (plataEntregada(d) ?? 0) > 0 ? (<>
                            <p className="text-sm font-black text-slate-800 dark:text-slate-100">{formatCurrency(plataEntregada(d) ?? 0)}</p>
                            <p className="text-[10px] text-amber-700 dark:text-amber-300 font-bold uppercase">entregó · sin detalle</p>
                        </>) : (<>
                            <p className="text-sm font-black text-slate-800 dark:text-slate-100">{formatCurrency(r.ventaTotal)}</p>
                            <p className="text-[10px] text-slate-500 font-bold uppercase">venta total</p>
                        </>)}
                    </div>
                    <button onClick={() => onEliminar(d.id)} className="p-2 rounded-lg text-slate-300 hover:text-rose-500" title="Eliminar">
                        <Trash2 className="w-4 h-4" />
                    </button>
                </CardContent>
            </Card>
        );
    };
    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
                <p className="text-sm font-bold text-slate-950 dark:text-white max-w-xl">
                    Modo ruta (hoy): cargas el pan una vez en Nuevo despacho; en cada tienda anotas cuánto dejaste y cuánto devolvió.
                    Pedido previo por tienda (preventa) aún no está; la sugerencia por rotación solo ayuda a armar la carga del carro.
                </p>
                <Button onClick={onNuevo} className="h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase text-xs tracking-widest gap-2">
                    <Plus className="w-4 h-4" /> Nuevo despacho
                </Button>
            </div>
            {ordenados.length > 0 && (
                <FiltroPeriodoRutas periodo={periodo} ancla={ancla} onPeriodo={setPeriodo} onAncla={setAncla} />
            )}
            {ordenados.length > 0 && <BarraTotalesRutas despachos={despachos} formatCurrency={formatCurrency} desde={desde} hasta={hasta} />}
            {activos.length > 0 && <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">En curso</p>}
            {activos.map(fila)}
            {hechos.length > 0 && <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 pt-2">Liquidados · {etiquetaPeriodo(periodo, ancla)}</p>}
            {hechos.map(fila)}
            {hechos.length === 0 && todosHechos.length > 0 && (
                <p className="text-sm font-bold text-slate-600 dark:text-slate-400 pt-2">No hay rutas liquidadas en {etiquetaPeriodo(periodo, ancla)}. Cambie el día o el período arriba.</p>
            )}
            {ordenados.length === 0 && (
                <Card className="rounded-2xl border-dashed"><CardContent className="p-10 text-center text-slate-400">
                    <Truck className="w-10 h-10 mx-auto mb-3 opacity-40" />
                    <p className="text-xs font-black uppercase tracking-widest">Aún no hay despachos. Crea una ruta y haz el primero.</p>
                </CardContent></Card>
            )}
        </div>
    );
}

// ═════════════════════════════════════════════════════════════════════════════
// RUTAS
// ═════════════════════════════════════════════════════════════════════════════
function SeccionRutas({ rutas, clientes, onNueva, onEditar, onEliminar, editandoId, editor }: {
    rutas: RutaReparto[]; clientes: { id: string; nombre: string; direccion?: string; ciudad?: string }[];
    onNueva: () => void; onEditar: (r: RutaReparto) => void; onEliminar: (id: string) => void;
    /** Ruta que se está gestionando ahí mismo en la lista (2026-12-12) */
    editandoId?: string | null; editor?: React.ReactNode;
}) {
    const nuevaEnEdicion = !!editandoId && !rutas.some(r => r.id === editandoId);
    return (
        <div className="space-y-3">
            <div className="flex items-center justify-between gap-3 flex-wrap">
                <p className="text-sm text-slate-700 dark:text-slate-300 font-bold max-w-xl">
                    Tus rutas: cada <b>ruta</b> (ej. Ruta Limón) tiene sus <b>pueblos</b>, y cada pueblo sus <b>tiendas</b>.
                    Toca «Pueblos y tiendas» para agregarlos, quitarlos u ordenarlos.
                </p>
                <Button onClick={onNueva} className="h-10 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase text-xs tracking-widest gap-2">
                    <Plus className="w-4 h-4" /> Nueva ruta
                </Button>
            </div>
            {nuevaEnEdicion && editor}
            {rutas.map(r => {
                if (editandoId === r.id) return <div key={r.id}>{editor}</div>;
                const maps = enlaceRutaMaps(r.paradas.map(p => clientes.find(c => c.id === p.clienteId)).filter(Boolean) as any[]);
                return (
                    <Card key={r.id} className="rounded-2xl border-slate-200 dark:border-slate-800">
                        <CardContent className="p-4 space-y-2">
                            <div className="flex items-start justify-between gap-2 flex-wrap">
                                <div>
                                    <p className="font-black text-slate-800 dark:text-slate-100">{r.nombre || 'Sin nombre'}</p>
                                    <p className="text-xs text-slate-500 font-bold">
                                        {(() => { const n = agruparPorPueblo(r.paradas, r.lugar).length; return `${n} ${n === 1 ? 'pueblo' : 'pueblos'} · ${r.paradas.length} ${r.paradas.length === 1 ? 'tienda' : 'tiendas'}`; })()} · {r.dias.length ? r.dias.map(d => NOMBRES_DIA[d]).join(', ') : 'Sin días'}
                                        {r.horaSalida ? ` · sale ${r.horaSalida}` : ''}{r.vendedor ? ` · ${r.vendedor}` : ''}
                                    </p>
                                </div>
                                <div className="flex gap-2">
                                    {maps && (
                                        <a href={maps} target="_blank" rel="noreferrer" className="h-8 px-3 rounded-lg bg-emerald-50 text-emerald-700 text-[10px] font-black uppercase flex items-center gap-1">
                                            <Navigation className="w-3 h-3" /> Mapa
                                        </a>
                                    )}
                                    <Button size="sm" onClick={() => onEditar(r)} className="h-8 text-[11px] font-black bg-indigo-600 hover:bg-indigo-700 text-white">Pueblos y tiendas</Button>
                                    <button onClick={() => onEliminar(r.id)} className="p-1.5 text-slate-300 hover:text-rose-500"><Trash2 className="w-4 h-4" /></button>
                                </div>
                            </div>
                            {/* Pueblos de la ruta con sus tiendas (2026-12-12) */}
                            <div className="space-y-1.5">
                                {agruparPorPueblo(r.paradas, r.lugar).map(g => (
                                    <div key={g.pueblo}>
                                        <p className="text-xs font-black text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                                            <MapPin className="w-3 h-3" /> {g.pueblo} <span className="font-bold text-slate-500">· {g.paradas.length} {g.paradas.length === 1 ? 'tienda' : 'tiendas'}</span>
                                        </p>
                                        <ol className="ml-4 text-xs text-slate-700 dark:text-slate-300 font-bold">
                                            {g.paradas.map((p, i) => (
                                                <li key={p.clienteId}>{i + 1}. {p.clienteNombre}{p.horario ? ` · ${p.horario}` : ''}</li>
                                            ))}
                                        </ol>
                                    </div>
                                ))}
                                {r.paradas.length === 0 && <p className="text-xs font-bold text-slate-600 dark:text-slate-400">Sin pueblos ni tiendas todavía. Toca «Pueblos y tiendas».</p>}
                            </div>
                        </CardContent>
                    </Card>
                );
            })}
            {rutas.length === 0 && (
                <Card className="rounded-2xl border-dashed"><CardContent className="p-10 text-center text-slate-400">
                    <MapPin className="w-10 h-10 mx-auto mb-3 opacity-40" />
                    <p className="text-xs font-black uppercase tracking-widest">Crea tu primera ruta (ej. “Centro”, “Corregimiento La Laguna”).</p>
                </CardContent></Card>
            )}
        </div>
    );
}

function EditorRuta({ ruta, clientes, trabajadores, onCerrar, onGuardar, onCrearTienda, enLinea = false }: {
    ruta: RutaReparto; clientes: { id: string; nombre: string; ciudad?: string }[]; trabajadores: string[];
    onCerrar: () => void; onGuardar: (r: RutaReparto) => void;
    onCrearTienda?: (d: { nombre: string; ciudad: string; telefono?: string }) => Promise<{ id: string; nombre: string; ciudad?: string } | null>;
    /** Se muestra dentro de la lista de rutas en vez de en una ventana aparte. */
    enLinea?: boolean;
}) {
    const [creando, setCreando] = useState<{ gi: number; nombre: string; telefono: string } | null>(null);
    const [guardandoTienda, setGuardandoTienda] = useState(false);
    // 2026-12-12: la ruta tiene PUEBLOS y cada pueblo sus tiendas en orden de visita
    const [r, setR] = useState<RutaReparto>(ruta);
    const [grupos, setGrupos] = useState<{ pueblo: string; paradas: ParadaRuta[] }[]>(() => {
        const g = agruparPorPueblo(ruta.paradas, ruta.lugar);
        return g.length > 0 ? g : [];
    });
    const [nuevoPueblo, setNuevoPueblo] = useState('');
    const usados = new Set(grupos.flatMap(g => g.paradas.map(p => p.clienteId)));
    const normal = (s?: string) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').trim();

    const cambiarGrupo = (gi: number, fn: (g: { pueblo: string; paradas: ParadaRuta[] }) => { pueblo: string; paradas: ParadaRuta[] } | null) =>
        setGrupos(prev => prev.flatMap((g, i) => {
            if (i !== gi) return [g];
            const nuevo = fn(g);
            return nuevo ? [nuevo] : [];
        }));
    const moverPueblo = (gi: number, dir: -1 | 1) => setGrupos(prev => {
        const j = gi + dir;
        if (j < 0 || j >= prev.length) return prev;
        const c = [...prev];
        [c[gi], c[j]] = [c[j], c[gi]];
        return c;
    });
    const moverTienda = (gi: number, i: number, dir: -1 | 1) => cambiarGrupo(gi, g => {
        const j = i + dir;
        if (j < 0 || j >= g.paradas.length) return g;
        const p = [...g.paradas];
        [p[i], p[j]] = [p[j], p[i]];
        return { ...g, paradas: p };
    });
    const agregarPueblo = () => {
        const nombre = nuevoPueblo.trim();
        if (!nombre) return;
        if (grupos.some(g => normal(g.pueblo) === normal(nombre))) { toast.info(`«${nombre}» ya está en la ruta`); return; }
        setGrupos([...grupos, { pueblo: nombre, paradas: [] }]);
        setNuevoPueblo('');
    };

    const guardar = () => {
        const paradas = aplanarPueblos(grupos);
        const pueblos = grupos.map(g => g.pueblo).filter(p => p !== SIN_PUEBLO);
        onGuardar({
            ...r,
            nombre: r.nombre.trim(),
            paradas,
            // `lugar` queda con los pueblos para lo que ya lo mostraba
            lugar: pueblos.join(', ') || undefined,
            vendedor: r.vendedor?.trim() || undefined,
        });
    };

    const contenido = (
                <div className="space-y-4">
                    {/* 1. Datos de la ruta */}
                    <section className="space-y-2">
                        <p className="text-xs font-black uppercase tracking-widest text-slate-700 dark:text-slate-300">1 · La ruta</p>
                        <Input placeholder="Nombre de la ruta (ej. Ruta Limón)" value={r.nombre} onChange={e => setR({ ...r, nombre: e.target.value })} className="font-bold h-11 text-base" />
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className={ndLabelCls} htmlFor="er-vendedor">Vendedor</label>
                                <input id="er-vendedor" list="vendedores-ruta" className={ndFieldCls} placeholder="Quién la hace" value={r.vendedor || ''} onChange={e => setR({ ...r, vendedor: e.target.value })} />
                                <datalist id="vendedores-ruta">{trabajadores.map(t => <option key={t} value={t} />)}</datalist>
                            </div>
                            <div>
                                <label className={ndLabelCls} htmlFor="er-hora">Sale a las</label>
                                <input id="er-hora" type="time" className={ndFieldCls} value={r.horaSalida || ''} onChange={e => setR({ ...r, horaSalida: e.target.value })} />
                            </div>
                        </div>
                        <div>
                            <p className={ndLabelCls}>Días que se hace</p>
                            <div className="flex gap-1 flex-wrap">
                                {NOMBRES_DIA.map((n, d) => (
                                    <button
                                        key={d} type="button"
                                        onClick={() => setR({ ...r, dias: r.dias.includes(d) ? r.dias.filter(x => x !== d) : [...r.dias, d].sort() })}
                                        className={cn('h-9 px-3 rounded-lg text-xs font-black border', r.dias.includes(d) ? 'bg-indigo-600 text-white border-indigo-600' : 'bg-white text-slate-700 border-slate-300 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-600')}
                                    >{n}</button>
                                ))}
                            </div>
                        </div>
                    </section>

                    {/* 2. Pueblos y sus tiendas */}
                    <section className="space-y-2">
                        <p className="text-xs font-black uppercase tracking-widest text-slate-700 dark:text-slate-300">2 · Pueblos de la ruta y sus tiendas</p>
                        <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                            Escribe cada pueblo en el orden en que pasa el carro. Dentro de cada pueblo: elige una tienda que ya tienes
                            o toca <b>«+ Tienda nueva»</b> si no está. Las tiendas son tus clientes de Mayoristas (pestaña Clientes).
                        </p>
                        {grupos.map((g, gi) => {
                            const deEsePueblo = clientes.filter(c => !usados.has(c.id) && normal(c.ciudad) && normal(c.ciudad) === normal(g.pueblo));
                            const otras = clientes.filter(c => !usados.has(c.id) && !deEsePueblo.includes(c));
                            return (
                                <div key={g.pueblo + gi} className="rounded-2xl border-2 border-indigo-100 dark:border-indigo-900 bg-indigo-50/40 dark:bg-indigo-950/20 p-2 space-y-1.5">
                                    <div className="flex items-center gap-1.5">
                                        <MapPin className="w-4 h-4 text-indigo-600 shrink-0" />
                                        <input
                                            aria-label="Nombre del pueblo"
                                            className="flex-1 min-w-0 bg-transparent text-sm font-black text-slate-900 dark:text-white outline-none border-b border-transparent focus:border-indigo-400"
                                            value={g.pueblo}
                                            onChange={e => cambiarGrupo(gi, x => ({ ...x, pueblo: e.target.value }))}
                                        />
                                        <span className="text-[11px] font-bold text-slate-600 dark:text-slate-400 shrink-0">{g.paradas.length} {g.paradas.length === 1 ? 'tienda' : 'tiendas'}</span>
                                        <button type="button" aria-label="Subir pueblo" onClick={() => moverPueblo(gi, -1)} className="p-1 text-slate-500"><ArrowUp className="w-4 h-4" /></button>
                                        <button type="button" aria-label="Bajar pueblo" onClick={() => moverPueblo(gi, 1)} className="p-1 text-slate-500"><ArrowDown className="w-4 h-4" /></button>
                                        <button type="button" aria-label="Quitar pueblo"
                                            onClick={() => {
                                                if (g.paradas.length > 0) { toast.info('Primero quita sus tiendas (o muévelas a otro pueblo).'); return; }
                                                cambiarGrupo(gi, () => null);
                                            }}
                                            className="p-1 text-rose-500"><X className="w-4 h-4" /></button>
                                    </div>
                                    {g.paradas.map((p, i) => (
                                        <div key={p.clienteId} className="flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2 py-1.5">
                                            <span className="text-xs font-black text-indigo-700 dark:text-indigo-300 w-5">{i + 1}</span>
                                            <span className="flex-1 min-w-0 text-sm font-bold truncate">{p.clienteNombre}</span>
                                            <input type="time" className={cn(inputCls, 'w-[5.5rem]')} value={p.horario || ''} title="Hora habitual" aria-label={`Hora habitual en ${p.clienteNombre}`}
                                                onChange={e => cambiarGrupo(gi, x => ({ ...x, paradas: x.paradas.map(y => (y.clienteId === p.clienteId ? { ...y, horario: e.target.value } : y)) }))} />
                                            <button type="button" aria-label="Subir tienda" onClick={() => moverTienda(gi, i, -1)} className="p-1 text-slate-500"><ArrowUp className="w-4 h-4" /></button>
                                            <button type="button" aria-label="Bajar tienda" onClick={() => moverTienda(gi, i, 1)} className="p-1 text-slate-500"><ArrowDown className="w-4 h-4" /></button>
                                            <button type="button" aria-label={`Quitar ${p.clienteNombre}`} onClick={() => cambiarGrupo(gi, x => ({ ...x, paradas: x.paradas.filter(y => y.clienteId !== p.clienteId) }))} className="p-1 text-rose-500"><X className="w-4 h-4" /></button>
                                        </div>
                                    ))}
                                    <select
                                        className={ndFieldCls}
                                        value=""
                                        aria-label={`Agregar tienda en ${g.pueblo}`}
                                        onChange={e => {
                                            const c = clientes.find(x => x.id === e.target.value);
                                            if (c) cambiarGrupo(gi, x => ({ ...x, paradas: [...x.paradas, { clienteId: c.id, clienteNombre: c.nombre, pueblo: x.pueblo }] }));
                                        }}>
                                        <option value="" className={ndOptionCls}>Elegir una tienda que ya tienes…</option>
                                        {deEsePueblo.length > 0 && (
                                            <optgroup label={`De ${g.pueblo}`}>
                                                {deEsePueblo.map(c => <option key={c.id} value={c.id} className={ndOptionCls}>{c.nombre}</option>)}
                                            </optgroup>
                                        )}
                                        <optgroup label={deEsePueblo.length > 0 ? 'Otras tiendas' : 'Tiendas'}>
                                            {otras.map(c => <option key={c.id} value={c.id} className={ndOptionCls}>{c.nombre}{c.ciudad ? ` · ${c.ciudad}` : ''}</option>)}
                                        </optgroup>
                                    </select>
                                    {/* Tienda nueva en este pueblo (2026-12-12) */}
                                    {onCrearTienda && (creando?.gi === gi ? (
                                        <div className="rounded-xl border-2 border-emerald-300 dark:border-emerald-700 bg-white dark:bg-slate-900 p-2 space-y-1.5">
                                            <p className="text-xs font-black text-emerald-800 dark:text-emerald-200">Tienda nueva en {g.pueblo}</p>
                                            <input className={ndFieldCls} placeholder="Nombre de la tienda" aria-label="Nombre de la tienda nueva" autoFocus
                                                value={creando.nombre} onChange={e => setCreando({ ...creando, nombre: e.target.value })} />
                                            <input className={ndFieldCls} placeholder="Teléfono (opcional)" aria-label="Teléfono de la tienda" inputMode="tel"
                                                value={creando.telefono} onChange={e => setCreando({ ...creando, telefono: e.target.value })} />
                                            <div className="grid grid-cols-2 gap-1.5">
                                                <Button type="button" variant="outline" onClick={() => setCreando(null)} className="h-9 rounded-lg text-xs font-black">Cancelar</Button>
                                                <Button type="button" disabled={!creando.nombre.trim() || guardandoTienda}
                                                    onClick={async () => {
                                                        setGuardandoTienda(true);
                                                        try {
                                                            const t = await onCrearTienda({ nombre: creando.nombre, ciudad: g.pueblo === SIN_PUEBLO ? '' : g.pueblo, telefono: creando.telefono });
                                                            if (t) {
                                                                cambiarGrupo(gi, x => x.paradas.some(y => y.clienteId === t.id) ? x : ({ ...x, paradas: [...x.paradas, { clienteId: t.id, clienteNombre: t.nombre, pueblo: x.pueblo }] }));
                                                                setCreando(null);
                                                            }
                                                        } finally { setGuardandoTienda(false); }
                                                    }}
                                                    className="h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black">Crear y agregar</Button>
                                            </div>
                                        </div>
                                    ) : (
                                        <button type="button" onClick={() => setCreando({ gi, nombre: '', telefono: '' })}
                                            className="w-full h-9 rounded-lg border-2 border-dashed border-emerald-400 text-emerald-800 dark:text-emerald-200 text-xs font-black flex items-center justify-center gap-1">
                                            <Plus className="w-4 h-4" /> Tienda nueva en {g.pueblo}
                                        </button>
                                    ))}
                                </div>
                            );
                        })}
                        <div className="flex gap-2">
                            <input
                                className={ndFieldCls}
                                placeholder="Nombre del pueblo (ej. Limón, Cadillo)"
                                aria-label="Nuevo pueblo"
                                value={nuevoPueblo}
                                onChange={e => setNuevoPueblo(e.target.value)}
                                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); agregarPueblo(); } }}
                            />
                            <Button type="button" onClick={agregarPueblo} disabled={!nuevoPueblo.trim()} className="h-9 shrink-0 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black gap-1">
                                <Plus className="w-4 h-4" /> Pueblo
                            </Button>
                        </div>
                        {grupos.length === 0 && (
                            <p className="text-sm font-bold text-slate-700 dark:text-slate-300">Empieza escribiendo el primer pueblo de la ruta y tocando «+ Pueblo».</p>
                        )}
                    </section>

                    <Input placeholder="Notas (ej. portón azul, llamar antes)" value={r.notas || ''} onChange={e => setR({ ...r, notas: e.target.value })} />
                    <div className={cn('grid gap-2', enLinea ? 'grid-cols-[auto_1fr]' : 'grid-cols-1')}>
                        {enLinea && <Button type="button" variant="outline" onClick={onCerrar} className="h-12 rounded-xl font-black">Cancelar</Button>}
                        <Button
                            disabled={!r.nombre.trim()}
                            onClick={guardar}
                            className="w-full h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase text-sm tracking-widest"
                        >Guardar ruta</Button>
                    </div>
                </div>
    );
    // 2026-12-12: la ruta se gestiona ahí mismo en la lista (sin ventana aparte)
    if (enLinea) {
        return (
            <div className="rounded-2xl border-2 border-indigo-400 dark:border-indigo-600 bg-white dark:bg-slate-950 p-3 !text-slate-900 dark:!text-slate-100">
                {contenido}
            </div>
        );
    }
    return (
        <Dialog open onOpenChange={v => { if (!v) onCerrar(); }}>
            <DialogContent className="max-w-lg rounded-3xl max-h-[92vh] overflow-y-auto bg-white dark:bg-slate-950 !text-slate-900 dark:!text-slate-100">
                <DialogHeader><DialogTitle className="font-black uppercase tracking-tight !text-slate-950 dark:!text-white">Ruta</DialogTitle></DialogHeader>
                {contenido}
            </DialogContent>
        </Dialog>
    );
}

// ═════════════════════════════════════════════════════════════════════════════
// NUEVO DESPACHO (carga)
// ═════════════════════════════════════════════════════════════════════════════
function NuevoDespacho({ rutas, catalogo, trabajadores, despachos, onCerrar, onCrear, onCrearPan, proveedores, categoriasProducto, nombresProductos }: {
    rutas: RutaReparto[]; catalogo: CatalogoLinea[]; trabajadores: string[]; despachos: Despacho[];
    onCerrar: () => void; onCrear: (d: Despacho) => void;
    onCrearPan?: (d: DatosProductoDespacho) => Promise<CatalogoLinea | null>;
    proveedores: { id: string; nombre: string }[]; categoriasProducto: string[]; nombresProductos: string[];
}) {
    // 2026-12-12 (Gonzalo: "se ve enredado"): por pasos → 1 Ruta · 2 Pan · 3 Revisar
    const [paso, setPaso] = useState<1 | 2 | 3>(1);
    const [rutaId, setRutaId] = useState('');
    const [vendedor, setVendedor] = useState('');
    const [fecha, setFecha] = useState(fechaLocal());
    const [gasolina, setGasolina] = useState(0);
    const [carga, setCarga] = useState<LineaCarga[]>([]);
    const [busca, setBusca] = useState('');
    const [verTodo, setVerTodo] = useState(false);
    const [creandoPan, setCreandoPan] = useState(false);
    const ruta = rutas.find(r => r.id === rutaId);
    const pueblos = useMemo(() => (ruta ? agruparPorPueblo(ruta.paradas, ruta.lugar) : []), [ruta]);

    useEffect(() => { if (ruta?.vendedor && !vendedor) setVendedor(ruta.vendedor); }, [rutaId]); // eslint-disable-line react-hooks/exhaustive-deps

    // Solo panes (pedido de Gonzalo 2026-11-19); "Ver todos" muestra el catálogo completo
    const base = useMemo(() => catalogoDespacho(catalogo, verTodo), [catalogo, verTodo]);
    const resultados = useMemo(() => {
        const q = busca.trim().toLowerCase();
        const orden = (x: CatalogoLinea, y: CatalogoLinea) => (x.categoria || '').localeCompare(y.categoria || '') || x.nombre.localeCompare(y.nombre);
        const sinCargar = base.filter(c => !carga.some(l => l.productoId === c.productoId));
        if (!q) return [...sinCargar].sort(orden);
        return sinCargar.filter(c => c.nombre.toLowerCase().includes(q) || (c.categoria || '').toLowerCase().includes(q)).sort(orden).slice(0, 60);
    }, [busca, base, carga]);

    const sugerir = () => {
        if (!ruta || ruta.paradas.length === 0) { toast.info('Elige una ruta con tiendas para sugerir la carga.'); return; }
        const suma = new Map<string, number>();
        for (const p of ruta.paradas) {
            for (const s of sugerirCargaTienda(despachos, p.clienteId)) suma.set(s.productoId, (suma.get(s.productoId) || 0) + s.cantidad);
        }
        if (suma.size === 0) { toast.info('Aún no hay historial de estas tiendas para sugerir.'); return; }
        const nueva: LineaCarga[] = [];
        for (const [productoId, cantidad] of suma.entries()) {
            const cat = catalogo.find(c => c.productoId === productoId);
            if (!cat) continue;
            nueva.push({ productoId, nombre: cat.nombre, cantidad, precioUnit: Math.round(cat.precioMayorista), costoUnit: Math.round(cat.costo), precioPublico: Math.round(cat.pvp || 0) || undefined });
        }
        setCarga(nueva);
        toast.success('Carga sugerida según lo que rotó en cada tienda. Ajústala si quieres.');
    };

    const lineaDe = (c: CatalogoLinea): LineaCarga => ({
        productoId: c.productoId,
        nombre: c.nombre,
        cantidad: 10,
        precioUnit: Math.round(c.precioMayorista),
        costoUnit: Math.round(c.costo),
        precioPublico: Math.round(c.pvp || 0) || undefined,
    });
    const agregarACarga = (c: CatalogoLinea) => {
        if (carga.some(l => l.productoId === c.productoId)) return;
        setCarga([...carga, lineaDe(c)]);
        setBusca('');
    };
    const cambiarLinea = (productoId: string, cambio: Partial<LineaCarga>) =>
        setCarga(carga.map(x => (x.productoId === productoId ? { ...x, ...cambio } : x)));
    const quitarDeCarga = (productoId: string) => setCarga(carga.filter(x => x.productoId !== productoId));

    const cargaValida = carga.filter(c => c.cantidad > 0);
    const totalUnidades = cargaValida.reduce((s, l) => s + l.cantidad, 0);
    const totalMayor = cargaValida.reduce((s, l) => s + l.cantidad * l.precioUnit, 0);
    const totalCosto = cargaValida.reduce((s, l) => s + l.cantidad * (l.costoUnit || 0), 0);
    const pesos = (v: number) => `$${Math.round(v).toLocaleString('es-CO')}`;
    // Costo inventado (sin Producción, proveedor ni catálogo): se avisa para no confiar en él (2026-12-12)
    const esEstimado = (productoId: string) => !!catalogo.find(c => c.productoId === productoId)?.costoEstimado;

    const crear = () => onCrear({
        id: generateUUID(),
        fecha,
        vendedor: vendedor.trim(),
        rutaId: ruta?.id,
        rutaNombre: ruta?.nombre || 'Sin ruta',
        estado: 'cargado',
        horaSalida: ruta?.horaSalida,
        gasolina: gasolina > 0 ? gasolina : undefined,
        carga: cargaValida,
        // Las tiendas salen en el orden de la ruta, cada una con su pueblo
        paradas: aplanarPueblos(pueblos).map(p => ({ ...nuevoParada({ id: p.clienteId, nombre: p.clienteNombre }), pueblo: p.pueblo, hora: undefined })),
        regreso: [],
        actualizadoEn: 0, // guardarDespacho le pone la hora real al guardar
    });

    const PASOS = [{ n: 1, t: 'Ruta' }, { n: 2, t: 'Pan' }, { n: 3, t: 'Revisar' }] as const;

    return (
        <Dialog open onOpenChange={v => { if (!v) onCerrar(); }}>
            <DialogContent
                className={cn(
                    'nuevo-despacho-modal max-w-xl rounded-3xl max-h-[92vh] overflow-y-auto',
                    'bg-white dark:bg-slate-950 !text-slate-900 dark:!text-slate-100',
                    '[&_[data-slot=dialog-close]]:text-slate-700 dark:[&_[data-slot=dialog-close]]:text-slate-200',
                )}
            >
                <DialogHeader>
                    <DialogTitle className="font-black uppercase tracking-tight !text-slate-950 dark:!text-white">Nuevo despacho</DialogTitle>
                </DialogHeader>
                {/* Pasos */}
                <ol className="grid grid-cols-3 gap-1.5" aria-label="Pasos del despacho">
                    {PASOS.map(p => (
                        <li key={p.n}>
                            <button
                                type="button"
                                disabled={p.n > paso}
                                onClick={() => setPaso(p.n)}
                                aria-current={paso === p.n ? 'step' : undefined}
                                className={cn(
                                    'w-full h-10 rounded-xl text-xs font-black uppercase tracking-wide border-2',
                                    paso === p.n ? 'bg-indigo-600 border-indigo-600 text-white'
                                        : p.n < paso ? 'bg-indigo-50 border-indigo-200 text-indigo-800 dark:bg-indigo-950/40 dark:border-indigo-800 dark:text-indigo-200'
                                            : 'bg-white border-slate-200 text-slate-500 dark:bg-slate-900 dark:border-slate-700',
                                )}
                            >{p.n < paso ? '✓ ' : `${p.n}. `}{p.t}</button>
                        </li>
                    ))}
                </ol>

                {paso === 1 && (
                    <div className="space-y-3">
                        <div>
                            <label className={ndLabelCls} htmlFor="nd-ruta">¿Qué ruta sale?</label>
                            <select id="nd-ruta" className={cn(ndFieldCls, 'h-11 text-base')} value={rutaId} onChange={e => setRutaId(e.target.value)}>
                                <option value="" className={ndOptionCls}>Elegir ruta…</option>
                                {rutas.map(r => (
                                    <option key={r.id} value={r.id} className={ndOptionCls}>{r.nombre}</option>
                                ))}
                            </select>
                            {rutas.length === 0 && <p className="mt-1 text-xs font-bold text-amber-700 dark:text-amber-300">Aún no tienes rutas. Créalas en la pestaña Rutas (con sus pueblos y tiendas).</p>}
                        </div>
                        {ruta && (
                            <div className="rounded-2xl border border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/20 p-3 space-y-1.5">
                                {pueblos.length === 0 && <p className="text-sm font-bold">Esta ruta no tiene tiendas todavía. Puedes agregarlas después en el despacho.</p>}
                                {pueblos.map(g => (
                                    <div key={g.pueblo}>
                                        <p className="text-xs font-black text-indigo-800 dark:text-indigo-200 flex items-center gap-1"><MapPin className="w-3 h-3" /> {g.pueblo}</p>
                                        <p className="ml-4 text-xs font-bold text-slate-700 dark:text-slate-300">{g.paradas.map(p => p.clienteNombre).join(' · ')}</p>
                                    </div>
                                ))}
                            </div>
                        )}
                        <div className="grid grid-cols-2 gap-2">
                            <div>
                                <label className={ndLabelCls} htmlFor="nd-vendedor">Vendedor</label>
                                <input id="nd-vendedor" list="vendedores-desp" className={ndFieldCls} placeholder="Quién sale" value={vendedor} onChange={e => setVendedor(e.target.value)} />
                                <datalist id="vendedores-desp">{trabajadores.map(t => <option key={t} value={t} />)}</datalist>
                            </div>
                            <div>
                                <label className={ndLabelCls} htmlFor="nd-fecha">Fecha</label>
                                <input id="nd-fecha" type="date" className={ndFieldCls} value={fecha} onChange={e => setFecha(e.target.value)} />
                            </div>
                        </div>
                        {/* Gasolina que se le da al vendedor al salir (2026-12-12): se resta de la utilidad de la ruta */}
                        <div>
                            <label className={ndLabelCls} htmlFor="nd-gasolina">Gasolina que se le da (opcional)</label>
                            <input id="nd-gasolina" type="number" min={0} inputMode="numeric" className={ndFieldCls} placeholder="Ej: 10000"
                                value={gasolina || ''} onChange={e => setGasolina(num(e.target.value))} />
                        </div>
                        <Button
                            disabled={!vendedor.trim()}
                            onClick={() => setPaso(2)}
                            className="w-full h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase text-sm tracking-widest"
                        >Siguiente: cargar el pan</Button>
                        {!vendedor.trim() && <p className="text-xs font-bold text-slate-600 dark:text-slate-400 text-center">Escribe el vendedor para seguir.</p>}
                    </div>
                )}

                {paso === 2 && (
                    <div className="space-y-3">
                        {/* Lo que ya va en el carro */}
                        <div className="rounded-2xl border-2 border-indigo-200 dark:border-indigo-800 p-2.5 space-y-2">
                            <div className="flex items-center justify-between gap-2">
                                <p className="text-sm font-black !text-slate-950 dark:!text-white flex items-center gap-1.5"><Truck className="w-4 h-4" /> En el carro</p>
                                <span className="text-xs font-black text-indigo-800 dark:text-indigo-200">{cargaValida.length} panes · {totalUnidades} unidades</span>
                            </div>
                            {carga.length === 0 && <p className="text-sm font-bold text-slate-700 dark:text-slate-300">Todavía vacío. Toca un pan de la lista de abajo para agregarlo.</p>}
                            {carga.map(l => (
                                <div key={l.productoId} className="rounded-xl bg-slate-50 dark:bg-slate-900/80 border border-slate-200 dark:border-slate-700 p-2 space-y-1.5">
                                    <div className="flex items-center gap-2">
                                        <span className="flex-1 min-w-0 text-sm font-black truncate">{l.nombre}</span>
                                        <div className="flex items-center gap-1" role="group" aria-label={`Cantidad de ${l.nombre}`}>
                                            <button type="button" aria-label="Uno menos" onClick={() => cambiarLinea(l.productoId, { cantidad: Math.max(0, l.cantidad - 1) })} className="h-9 w-9 rounded-lg border border-slate-300 dark:border-slate-600 text-lg font-black">−</button>
                                            <input type="number" min={0} inputMode="numeric" className={cn(ndFieldCls, 'w-16 h-9 text-center text-base')} value={l.cantidad || ''} aria-label={`Cantidad ${l.nombre}`}
                                                onChange={e => cambiarLinea(l.productoId, { cantidad: num(e.target.value) })} />
                                            <button type="button" aria-label="Uno más" onClick={() => cambiarLinea(l.productoId, { cantidad: l.cantidad + 1 })} className="h-9 w-9 rounded-lg border border-slate-300 dark:border-slate-600 text-lg font-black">+</button>
                                        </div>
                                        <button type="button" onClick={() => quitarDeCarga(l.productoId)} className="p-1.5 rounded-md text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-950/40" aria-label={`Quitar ${l.nombre}`}>
                                            <X className="w-4 h-4" />
                                        </button>
                                    </div>
                                    <div className="grid grid-cols-2 gap-2">
                                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Precio tienda (mayor)
                                            <input type="number" min={0} inputMode="numeric" className={cn(ndFieldCls, 'mt-0.5')} value={l.precioUnit || ''}
                                                onChange={e => cambiarLinea(l.productoId, { precioUnit: num(e.target.value) })} />
                                        </label>
                                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Precio casa en casa
                                            <input type="number" min={0} inputMode="numeric" className={cn(ndFieldCls, 'mt-0.5')} value={l.precioPublico || ''}
                                                onChange={e => cambiarLinea(l.productoId, { precioPublico: num(e.target.value) || undefined })} />
                                        </label>
                                    </div>
                                    <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400">Costo {pesos(l.costoUnit || 0)} c/u{esEstimado(l.productoId) && <span className="text-amber-700 dark:text-amber-300"> · estimado: no hay costo real en Producción ni proveedor</span>}</p>
                                </div>
                            ))}
                        </div>

                        {/* Agregar pan */}
                        <div className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                                <label className={cn(ndLabelCls, 'mb-0')} htmlFor="nd-busca">Agregar pan</label>
                                <div className="flex items-center gap-3">
                                    <button type="button" onClick={sugerir} className="text-xs font-black text-indigo-700 dark:text-indigo-300 flex items-center gap-1">
                                        <Lightbulb className="w-3.5 h-3.5" /> Sugerir carga
                                    </button>
                                    <button type="button" onClick={() => setVerTodo(v => !v)} className="text-xs font-black text-indigo-700 dark:text-indigo-300 underline">
                                        {verTodo ? 'Solo panes' : 'Todos los productos'}
                                    </button>
                                </div>
                            </div>
                            <Input
                                id="nd-busca"
                                placeholder="Buscar pan por nombre…"
                                value={busca}
                                onChange={e => setBusca(e.target.value)}
                                className={cn(ndFieldCls, 'h-11 text-base shadow-none')}
                            />
                            {resultados.length > 0 && (
                                /* Tarjetas tipo punto de venta (2026-12-18, Gonzalo: "como un post"): un toque = al carro */
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-80 overflow-y-auto p-0.5">
                                    {resultados.map(c => (
                                        <button
                                            key={c.productoId}
                                            type="button"
                                            aria-label={`Agregar ${c.nombre}`}
                                            className="relative text-left rounded-2xl border-2 border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 min-h-[92px] flex flex-col justify-between gap-1 hover:border-indigo-500 active:scale-[0.98] transition"
                                            onClick={() => agregarACarga(c)}
                                        >
                                            <span className="text-sm font-black leading-tight line-clamp-2 !text-slate-900 dark:!text-slate-100 pr-6">{c.nombre}</span>
                                            <span className="flex flex-wrap gap-1">
                                                <span className={cn('text-[10px] font-black rounded-full px-1.5 py-0.5', (c.unidadesPaquete || 1) > 1 ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/50 dark:text-amber-100' : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300')}>{textoEmpaque(c.unidadesPaquete)}</span>
                                                {c.categoria && <span className="text-[10px] font-bold rounded-full px-1.5 py-0.5 bg-indigo-50 text-indigo-800 dark:bg-indigo-950 dark:text-indigo-200 truncate max-w-full">{c.categoria}</span>}
                                            </span>
                                            <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Tienda <b className="text-slate-950 dark:text-white">{pesos(c.precioMayorista)}</b>{c.pvp ? <> · Casa {pesos(c.pvp)}</> : null}</span>
                                            <Plus className="absolute top-2 right-2 w-5 h-5 text-indigo-700 dark:text-indigo-300" aria-hidden />
                                        </button>
                                    ))}
                                </div>
                            )}
                            {resultados.length === 0 && (
                                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                                    {busca.trim() ? `No hay ningún pan llamado "${busca.trim()}".` : 'Ya agregaste todos los panes de la lista.'}
                                </p>
                            )}
                            {onCrearPan && !creandoPan && (
                                <button type="button" onClick={() => setCreandoPan(true)} className="text-xs font-black text-indigo-700 dark:text-indigo-300 underline">
                                    {busca.trim() && resultados.length === 0 ? `Crear "${busca.trim()}" como producto nuevo` : '¿No está el producto? Crearlo completo'}
                                </button>
                            )}
                            {onCrearPan && creandoPan && (
                                <CrearProductoDespacho
                                    nombreInicial={busca.trim()}
                                    proveedores={proveedores}
                                    categorias={categoriasProducto}
                                    nombresExistentes={nombresProductos}
                                    onCancelar={() => setCreandoPan(false)}
                                    onCrear={async datos => {
                                        const nuevo = await onCrearPan(datos);
                                        if (!nuevo) return null;
                                        setCarga(prev => prev.some(l => l.productoId === nuevo.productoId) ? prev : [...prev, lineaDe(nuevo)]);
                                        setBusca('');
                                        setCreandoPan(false);
                                        return nuevo;
                                    }}
                                />
                            )}
                        </div>

                        <div className="grid grid-cols-[auto_1fr] gap-2">
                            <Button variant="outline" onClick={() => setPaso(1)} className="h-12 rounded-xl font-black">Atrás</Button>
                            <Button
                                disabled={cargaValida.length === 0}
                                onClick={() => setPaso(3)}
                                className="h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase text-sm tracking-widest"
                            >Siguiente: revisar</Button>
                        </div>
                    </div>
                )}

                {paso === 3 && (
                    <div className="space-y-3">
                        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 space-y-1 text-sm">
                            <p><span className="font-bold text-slate-600 dark:text-slate-400">Ruta:</span> <b>{ruta?.nombre || 'Sin ruta'}</b></p>
                            <p><span className="font-bold text-slate-600 dark:text-slate-400">Vendedor:</span> <b>{vendedor.trim()}</b> · <span className="font-bold text-slate-600 dark:text-slate-400">Fecha:</span> <b>{fecha}</b></p>
                            {pueblos.length > 0 && (
                                <p><span className="font-bold text-slate-600 dark:text-slate-400">Pasa por:</span> <b>{pueblos.map(g => `${g.pueblo} (${g.paradas.length})`).join(' → ')}</b></p>
                            )}
                        </div>
                        {/* Se puede corregir aquí mismo cantidad y precios (2026-12-12) */}
                        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden">
                            <p className="px-3 py-1.5 bg-slate-50 dark:bg-slate-900 text-xs font-bold text-slate-700 dark:text-slate-300">Puedes corregir aquí la cantidad y los precios.</p>
                            {cargaValida.map(l => (
                                <div key={l.productoId} className="px-3 py-2 border-t border-slate-100 dark:border-slate-800 space-y-1.5">
                                    <p className="text-sm font-black truncate">{l.nombre} <span className="text-xs font-bold text-slate-600 dark:text-slate-400">· cuesta {pesos(l.costoUnit || 0)} c/u{esEstimado(l.productoId) ? ' (estimado)' : ''}</span></p>
                                    <div className="grid grid-cols-3 gap-1.5">
                                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Cantidad
                                            <input type="number" min={0} inputMode="numeric" className={cn(ndFieldCls, 'mt-0.5 text-center')} value={l.cantidad || ''}
                                                onChange={e => cambiarLinea(l.productoId, { cantidad: num(e.target.value) })} />
                                        </label>
                                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Tienda
                                            <input type="number" min={0} inputMode="numeric" className={cn(ndFieldCls, 'mt-0.5 text-center')} value={l.precioUnit || ''}
                                                onChange={e => cambiarLinea(l.productoId, { precioUnit: num(e.target.value) })} />
                                        </label>
                                        <label className="text-[11px] font-bold text-slate-700 dark:text-slate-300">Casa en casa
                                            <input type="number" min={0} inputMode="numeric" className={cn(ndFieldCls, 'mt-0.5 text-center')} value={l.precioPublico || ''}
                                                onChange={e => cambiarLinea(l.productoId, { precioPublico: num(e.target.value) || undefined })} />
                                        </label>
                                    </div>
                                    {l.precioUnit > 0 && (l.costoUnit || 0) >= l.precioUnit && (
                                        <p className="text-xs font-black text-rose-700 dark:text-rose-300">⚠️ El precio de tienda no cubre el costo: pierdes en este pan.</p>
                                    )}
                                </div>
                            ))}
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center">
                            <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-2"><p className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400">Panes en el carro</p><p className="text-base font-black tabular-nums">{totalUnidades}</p></div>
                            <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-2"><p className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400">Si se vende todo a tiendas</p><p className="text-base font-black tabular-nums">{pesos(totalMayor)}</p></div>
                            <div className="rounded-xl bg-slate-50 dark:bg-slate-900 p-2"><p className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400">Lo que cuesta ese pan</p><p className="text-base font-black tabular-nums">{pesos(totalCosto)}</p></div>
                        </div>
                        <p className={cn('text-sm font-bold text-center', totalMayor - totalCosto >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300')}>
                            Si se vende todo a las tiendas, la ganancia es {pesos(totalMayor - totalCosto)}.
                        </p>
                        <div className="grid grid-cols-[auto_1fr] gap-2">
                            <Button variant="outline" onClick={() => setPaso(2)} className="h-12 rounded-xl font-black">Atrás</Button>
                            <Button
                                disabled={!vendedor.trim() || cargaValida.length === 0}
                                onClick={crear}
                                className="h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase text-sm tracking-widest"
                            >Crear despacho</Button>
                        </div>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    );
}

// ═════════════════════════════════════════════════════════════════════════════
// DETALLE DEL DESPACHO (entregas, recogidas, cobros, regreso)
// ═════════════════════════════════════════════════════════════════════════════
function DetalleDespacho({ despacho, clientes, catalogo, formatCurrency, onGuardar, onSalir, onLiquidar, onCerrar, tiendas, onGuardarTienda, cajasAbiertas, registrarMovimientoCaja, usuarioId }: {
    despacho: Despacho; clientes: { id: string; nombre: string; direccion?: string; ciudad?: string; telefono?: string }[];
    catalogo: CatalogoLinea[]; formatCurrency: (v: number) => string;
    onGuardar: (d: Despacho) => Despacho; onSalir: (d: Despacho) => Promise<Despacho>; onLiquidar: (d: Despacho) => Promise<Despacho>;
    onCerrar: () => void;
    tiendas: Record<string, DatosTienda>; onGuardarTienda: (t: DatosTienda) => Promise<void>;
    cajasAbiertas: CajaAbiertaRef[]; registrarMovimientoCaja?: Props['registrarMovimientoCaja']; usuarioId: string;
}) {
    const [d, setD] = useState<Despacho>(despacho);
    const [sucio, setSucio] = useState(false);
    const [abierta, setAbierta] = useState<string | null>(null);
    const [ocupado, setOcupado] = useState(false);
    const [agregar, setAgregar] = useState('');
    const [recibiendo, setRecibiendo] = useState(false);

    /** Mete la plata entregada en una caja abierta, una sola vez por despacho. */
    const [ingresando, setIngresando] = useState(false);
    const ingresandoRef = useRef(false);
    const ingresarACaja = async (dx: Despacho, caja: CajaAbiertaRef): Promise<void> => {
        const monto = Math.round(Number(dx.recibimiento?.efectivoEntregado) || 0);
        if (!registrarMovimientoCaja || monto <= 0 || dx.cajaIngreso || ingresandoRef.current) return;
        ingresandoRef.current = true;
        setIngresando(true);
        try {
            await registrarMovimientoCaja({ tipo: 'entrada', monto, motivo: motivoIngresoRuta(dx) }, undefined, undefined, usuarioId, caja.id);
            const nuevo = onGuardar({ ...dx, cajaIngreso: { cajaId: caja.id, cajaNombre: caja.cajaNombre, monto, en: Date.now() } });
            setD(nuevo);
            toast.success(`Entraron ${formatCurrency(monto)} a la caja ${caja.cajaNombre || ''}.`);
        } catch (e) {
            console.warn('[Rutas] no se pudo meter la plata a la caja', e);
            toast.error('No se pudo meter la plata a la caja. Inténtalo otra vez abajo.');
        } finally {
            ingresandoRef.current = false;
            setIngresando(false);
        }
    };
    const r = useMemo(() => resumenDespacho(d), [d]);
    const comisionPct = d.comisionVendedorPct ?? COMISION_VENDEDOR_PCT;
    const u = useMemo(() => utilidadRuta(r, comisionPct, { gasolina: d.gasolina }), [r, comisionPct, d.gasolina]);
    const [consejo, setConsejo] = useState<{ estado: 'nada' | 'cargando' | 'listo' | 'error'; texto?: string }>({ estado: 'nada' });
    const pedirConsejo = async () => {
        setConsejo({ estado: 'cargando' });
        try {
            const pregunta = 'Eres asesor de una panadería que reparte pan por rutas a tiendas y casa en casa. '
                + 'Con los números de esta ruta, dime en palabras sencillas: 1) si esta ruta va bien, término medio o mal y por qué; '
                + '2) tres acciones concretas para ganar más (precios, qué pan llevar más o menos, devoluciones, tiendas). '
                + 'Usa solo los números dados, sin inventar. Máximo 8 líneas.';
            const texto = await consultarAgente('pico-claw', pregunta, () => {}, undefined, contextoRutaIA(d, r, u));
            setConsejo({ estado: 'listo', texto: String(texto || '').trim() || 'La IA no dio respuesta.' });
        } catch (e) {
            const crudo = e instanceof Error ? e.message : '';
            setConsejo({
                estado: 'error',
                texto: /401|403|clave/i.test(crudo)
                    ? 'este aparato no tiene la clave del negocio (Configuración → Clave del negocio).'
                    : 'revisa el internet y que la IA esté prendida (Configuración → Modo IA). Mientras tanto, guíate por los avisos de arriba.',
            });
        }
    };
    const [confirmarSinConteo, setConfirmarSinConteo] = useState(false);
    const infraccionesDev = useMemo(() => infraccionesTopeDevolucion(d), [d]);
    const msgTopeDev = useMemo(() => mensajeTopeDevolucion(infraccionesDev), [infraccionesDev]);
    const bloqueado = d.estado === 'liquidado';

    const cambiar = (nuevo: Despacho) => { setD(nuevo); setSucio(true); };

    // autoguardado (el vendedor puede perder señal; guardamos mientras escribe)
    useEffect(() => {
        if (!sucio) return;
        const t = setTimeout(() => { onGuardar(d); setSucio(false); }, 700);
        return () => clearTimeout(t);
    }, [d, sucio]); // eslint-disable-line react-hooks/exhaustive-deps

    const cerrar = () => { if (sucio) onGuardar(d); onCerrar(); };

    const actualizarParada = (clienteId: string, fn: (p: Despacho['paradas'][number]) => Despacho['paradas'][number]) =>
        cambiar({ ...d, paradas: d.paradas.map(p => (p.clienteId === clienteId ? fn(p) : p)) });

    const maps = enlaceRutaMaps(d.paradas.map(p => clientes.find(c => c.id === p.clienteId)).filter(Boolean) as any[]);
    const disponibles = clientes.filter(c => !d.paradas.some(p => p.clienteId === c.id));
    const regresoDe = (id: string) => d.regreso.find(x => x.productoId === id) || { productoId: id, buenos: 0, danados: 0 };

    const ejecutar = async (fn: (x: Despacho) => Promise<Despacho>) => {
        setOcupado(true);
        try { const nuevo = await fn(d); setD(nuevo); setSucio(false); } finally { setOcupado(false); }
    };

    // Moverse entre pasos tocándolos (2026-12-12). Hacia adelante hace lo mismo que el botón
    // (Salir a ruta / Liquidar); hacia atrás pregunta primero y no repite inventario ni créditos.
    const [volverA, setVolverA] = useState<'cargado' | 'en_ruta' | null>(null);
    // Solo el administrador puede devolver un despacho a un paso anterior (2026-12-12):
    // el vendedor en ruta avanza, pero no cambia lo ya cerrado.
    const { isAdmin } = useCan();
    const irAEstado = (destino: Despacho['estado']) => {
        const orden = ['cargado', 'en_ruta', 'liquidado'] as const;
        const de = orden.indexOf(d.estado);
        const a = orden.indexOf(destino);
        if (a === de) return;
        if (a < de) {
            if (!isAdmin) { toast.info('Solo el administrador puede devolver el despacho a un paso anterior.'); return; }
            setVolverA(destino === 'liquidado' ? null : destino);
            return;
        }
        if (a - de > 1) { toast.info('Primero pasa por «En ruta».'); return; }
        if (destino === 'en_ruta') { void ejecutar(onSalir); return; }
        // A liquidado: mismas reglas que el botón Liquidar
        if (msgTopeDev) { toast.error(msgTopeDev); return; }
        if (d.regreso.length === 0 && !confirmarSinConteo) {
            setConfirmarSinConteo(true);
            toast.info('No has contado el pan que regresó. Mira el aviso abajo.');
            return;
        }
        setConfirmarSinConteo(false);
        void ejecutar(onLiquidar);
    };

    return (
        <Dialog open onOpenChange={v => { if (!v) cerrar(); }}>
            <DialogContent className="max-w-3xl rounded-3xl max-h-[94vh] overflow-y-auto p-4 sm:p-6">
                <DialogHeader>
                    <DialogTitle className="font-black uppercase tracking-tight flex items-center gap-2 flex-wrap">
                        <Truck className="w-5 h-5 text-indigo-600" /> {d.rutaNombre} · {d.vendedor}
                        <span className={cn('text-[10px] px-2 py-0.5 rounded-full', ESTADO_LABEL[d.estado].cls)}>{ESTADO_LABEL[d.estado].label}</span>
                    </DialogTitle>
                    <p className="text-xs font-bold text-slate-500">
                        {d.fecha}{d.horaSalida ? ` · salió ${d.horaSalida}` : ''}{d.horaRegreso ? ` · regresó ${d.horaRegreso}` : ''}
                        {maps && <a href={maps} target="_blank" rel="noreferrer" className="ml-2 text-emerald-600 underline">Ver ruta en mapa</a>}
                    </p>
                </DialogHeader>

                {/* En qué paso va y qué hacer ahora (2026-12-12) */}
                {/* Se puede tocar cada paso para moverse, también hacia atrás (2026-12-12) */}
                <ol className="grid grid-cols-3 gap-1.5" aria-label="Pasos del despacho">
                    {([['cargado', '1. Cargado'], ['en_ruta', '2. En ruta'], ['liquidado', '3. Liquidado']] as const).map(([e, t], i) => {
                        const actual = ['cargado', 'en_ruta', 'liquidado'].indexOf(d.estado);
                        return (
                            <li key={e}>
                                <button type="button" aria-current={actual === i ? 'step' : undefined}
                                    disabled={ocupado || actual === i}
                                    onClick={() => irAEstado(e)}
                                    className={cn('w-full h-10 rounded-xl border-2 text-[11px] font-black uppercase flex items-center justify-center text-center',
                                        actual === i ? 'bg-indigo-600 border-indigo-600 text-white'
                                            : i < actual ? 'bg-emerald-50 border-emerald-300 text-emerald-800 dark:bg-emerald-950/30 dark:border-emerald-800 dark:text-emerald-200'
                                                : 'bg-white border-slate-300 text-slate-700 dark:bg-slate-900 dark:border-slate-600 dark:text-slate-200')}
                                >{i < actual ? `✓ ${t.slice(3)}` : t}</button>
                            </li>
                        );
                    })}
                </ol>
                {volverA && (
                    <div className="rounded-xl border-2 border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2">
                        <p className="text-sm font-black text-amber-900 dark:text-amber-100">
                            ¿Volver a «{volverA === 'cargado' ? 'Cargado' : 'En ruta'}»?
                        </p>
                        <p className="text-xs font-bold text-amber-900 dark:text-amber-100">
                            {volverA === 'cargado'
                                ? 'Podrás corregir la carga. El pan que ya se descontó del inventario no se vuelve a descontar al salir otra vez.'
                                : 'Podrás corregir lo anotado en las tiendas y el regreso. Lo que ya pasó a Créditos e Inventario no se repite al liquidar otra vez; si cambias montos, ajústalos allá a mano.'}
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                            <Button type="button" variant="outline" onClick={() => setVolverA(null)} className="h-10 rounded-xl font-black">Cancelar</Button>
                            <Button type="button" onClick={() => { cambiar({ ...d, estado: volverA }); setVolverA(null); toast.success('Listo, puedes corregir.'); }}
                                className="h-10 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black">Sí, volver</Button>
                        </div>
                    </div>
                )}
                <div className="rounded-2xl border-2 border-indigo-300 dark:border-indigo-700 bg-indigo-50/60 dark:bg-indigo-950/30 p-3 space-y-2">
                    <p className="text-sm font-black text-slate-950 dark:text-white">
                        {d.estado === 'cargado' && 'Ahora: cuando el carro salga, toca «Salir a ruta». Eso descuenta el pan del inventario.'}
                        {d.estado === 'en_ruta' && 'Ahora: en cada tienda toca su nombre y anota cuánto dejó, cuánto le devolvieron y cuánto pagó. Al volver, cuenta el pan que regresó y liquida.'}
                        {d.estado === 'liquidado' && 'Este despacho ya está cerrado. Aquí abajo está todo lo que pasó en la ruta.'}
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 text-center">
                        {!d.recibimiento && [
                            { l: 'Cargó', v: `${r.totalCargado} u.` },
                            { l: 'Dejó en tiendas', v: `${r.totalDejado} u.` },
                            { l: 'Casa en casa', v: `${r.totalVendidoCasa} u.` },
                            { l: 'Tiendas visitadas', v: `${r.tiendasVisitadas}/${r.tiendasTotal}` },
                        ].map(k => (
                            <div key={k.l} className="rounded-lg bg-white dark:bg-slate-900 px-1.5 py-1.5">
                                <p className="text-base font-black tabular-nums text-slate-950 dark:text-white">{k.v}</p>
                                <p className="text-[10px] font-black uppercase text-slate-600 dark:text-slate-400">{k.l}</p>
                            </div>
                        ))}
                    </div>
                    {d.estado === 'cargado' && (
                        <Button disabled={ocupado} onClick={() => ejecutar(onSalir)} className="w-full h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase text-xs tracking-widest gap-2">
                            <PlayCircle className="w-4 h-4" /> Salir a ruta
                        </Button>
                    )}
                </div>

                {/* Con recibimiento todo eso ya está en el resumen de abajo (2026-12-20) */}
                {!d.recibimiento && (<>
                {/* Cuadre del pan: plegado mientras va en ruta para que las tiendas queden a la vista (2026-12-12) */}
                <details open={d.estado === 'liquidado'} className="rounded-2xl border border-slate-200 dark:border-slate-700 overflow-hidden group">
                    <summary className="px-3 py-2.5 text-sm font-black text-slate-950 dark:text-white bg-white dark:bg-slate-900 cursor-pointer flex items-center justify-between gap-2 list-none">
                        <span className="flex items-center gap-1.5"><Package className="w-4 h-4 text-indigo-600" /> Ver el pan del carro (cargó, dejó, debe volver)</span>
                        <ChevronDown className="w-4 h-4 shrink-0 transition-transform group-open:rotate-180" />
                    </summary>
                    <p className="px-3 pb-2 text-xs font-bold text-slate-600 dark:text-slate-400 bg-white dark:bg-slate-900">Aquí no se escribe: los números salen solos al anotar en cada tienda.</p>
                    <div className="grid grid-cols-7 gap-1 bg-slate-50 dark:bg-slate-800/50 px-3 py-2 text-[9px] font-black uppercase tracking-wider text-slate-500">
                        <span className="col-span-2">Producto</span><span className="text-center">Cargó</span><span className="text-center">Dejó</span><span className="text-center">Casa</span><span className="text-center">Recogió</span><span className="text-center">Debe volver</span>
                    </div>
                    {r.filas.map(f => (
                        <div key={f.productoId} className="grid grid-cols-7 gap-1 px-3 py-1.5 text-sm font-bold border-t border-slate-100 dark:border-slate-800">
                            <span className="col-span-2 truncate">{f.nombre}</span>
                            <span className="text-center">{f.cargado}</span>
                            <span className="text-center text-indigo-600">{f.dejado}</span>
                            <span className="text-center text-emerald-700">{f.vendidoCasa}</span>
                            <span className="text-center text-amber-600">{f.recogido}</span>
                            <span className={cn('text-center', f.esperadoRegreso < 0 && 'text-rose-600')}>{f.esperadoRegreso}</span>
                        </div>
                    ))}
                    {r.sinEntregar < 0 && (
                        <p className="px-3 py-2 text-[11px] font-bold text-rose-600 flex items-center gap-1 border-t"><AlertTriangle className="w-3.5 h-3.5" /> Se dejó más pan del que se cargó. Revisa los conteos.</p>
                    )}
                </details>

                {/* Paradas */}
                <div className="space-y-2">
                    <div className="flex items-center justify-between">
                        <p className="text-sm font-black text-slate-950 dark:text-white">Tiendas. Toca una cuando llegues ({r.tiendasVisitadas}/{r.tiendasTotal} visitadas)</p>
                        {!bloqueado && (
                            <select className={cn(inputCls, 'h-8 text-xs')} value={agregar}
                                onChange={e => {
                                    const c = clientes.find(x => x.id === e.target.value);
                                    if (c) cambiar(sincronizarLineasConCarga({ ...d, paradas: [...d.paradas, nuevoParada({ id: c.id, nombre: c.nombre })] }));
                                    setAgregar('');
                                }}>
                                <option value="">+ Tienda extra…</option>
                                {disponibles.map(c => <option key={c.id} value={c.id}>{c.nombre}</option>)}
                            </select>
                        )}
                    </div>
                    {d.paradas.map((p, idx) => {
                        const neto = netoParada(p);
                        const pendiente = creditoParada(p);
                        const abre = abierta === p.clienteId;
                        const uParada = unidadesParada(p);
                        const pctDevParada = uParada.dejado > 0 ? (uParada.recogido / uParada.dejado) * 100 : (uParada.recogido > 0 ? 100 : 0);
                        const sobreTope = infraccionesDev.some(i => i.clienteId === p.clienteId);
                        // Encabezado del pueblo cuando empieza uno nuevo (2026-12-12)
                        const pueblo = (p.pueblo || '').trim();
                        const nuevoPueblo = !!pueblo && (idx === 0 || pueblo.toLowerCase() !== (d.paradas[idx - 1].pueblo || '').trim().toLowerCase());
                        return (
                            <div key={p.clienteId} className="space-y-1.5">
                            {nuevoPueblo && (() => {
                                const delPueblo = d.paradas.filter(x => (x.pueblo || '').trim().toLowerCase() === pueblo.toLowerCase());
                                const visitadas = delPueblo.filter(x => x.visitada).length;
                                const dejadoPueblo = delPueblo.reduce((s, x) => s + unidadesParada(x).dejado, 0);
                                return (
                                    <p className="pt-1 text-xs font-black uppercase tracking-wide text-indigo-800 dark:text-indigo-200 flex items-center gap-1 flex-wrap">
                                        <MapPin className="w-3.5 h-3.5" /> {pueblo}
                                        <span className="normal-case font-bold text-slate-600 dark:text-slate-400">· {visitadas}/{delPueblo.length} visitadas{dejadoPueblo > 0 ? ` · dejó ${dejadoPueblo} u.` : ''}</span>
                                    </p>
                                );
                            })()}
                            <div className={cn('rounded-2xl border', sobreTope ? 'border-rose-300 bg-rose-50/50 dark:bg-rose-950/20' : p.visitada ? 'border-emerald-200 bg-emerald-50/40 dark:bg-emerald-950/10' : 'border-slate-200 dark:border-slate-700')}>
                                <button className="w-full flex items-center justify-between gap-2 px-3 py-2.5 text-left" onClick={() => setAbierta(abre ? null : p.clienteId)}>
                                    <span className="flex items-center gap-2 min-w-0">
                                        {sobreTope ? <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0" /> : p.visitada ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <Store className="w-4 h-4 text-slate-400 shrink-0" />}
                                        <span className="font-black text-sm truncate">{p.clienteNombre}</span>
                                        {p.hora && <span className="text-[10px] text-slate-500 font-bold">{p.hora}</span>}
                                        {uParada.dejado > 0 && (
                                            <span className={cn('text-[10px] font-black', sobreTope ? 'text-rose-600' : 'text-slate-400')}>
                                                dev. {pctDevParada.toFixed(0)}%
                                            </span>
                                        )}
                                    </span>
                                    <span className="flex items-center gap-2 shrink-0">
                                        {neto !== 0 && <span className="text-xs font-black">{formatCurrency(neto)}</span>}
                                        {/* Estado claro y botón visible (2026-12-12: "no sé qué hacer ahí") */}
                                        {p.visitada
                                            ? <span className="text-[11px] font-black px-2 py-1 rounded-full bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200">✓ Visitada</span>
                                            : <span className="text-[11px] font-black px-2 py-1 rounded-full bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100">Pendiente</span>}
                                        {!bloqueado && !abre && (
                                            <span className="text-xs font-black px-3 py-1.5 rounded-lg bg-indigo-600 text-white">{p.visitada ? 'Ver' : 'Anotar'}</span>
                                        )}
                                        {abre && <ChevronUp className="w-4 h-4" />}
                                    </span>
                                </button>
                                {abre && (
                                    <div className="px-3 pb-3 space-y-2">
                                        <DatosTiendaParada
                                            key={`tienda-${p.clienteId}-${tiendas[p.clienteId]?.actualizadoEn ?? 0}`}
                                            clienteId={p.clienteId}
                                            nombreTienda={p.clienteNombre}
                                            telefono={clientes.find(c => c.id === p.clienteId)?.telefono}
                                            direccion={clientes.find(c => c.id === p.clienteId)?.direccion}
                                            datos={tiendas[p.clienteId]}
                                            onGuardar={onGuardarTienda}
                                        />
                                        <p className="text-sm font-bold text-slate-950 dark:text-white">
                                            Estos panes ya van en el carro. No los busques otra vez. Escribe cuántos le dejaste a {p.clienteNombre}. Si te devolvió pan de antes, escríbelo en Me devolvió.
                                        </p>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <label className="text-[10px] font-black uppercase text-slate-400 flex items-center gap-1"><Clock className="w-3 h-3" /> Hora</label>
                                            <input type="time" disabled={bloqueado} className={cn(inputCls, 'w-28')} value={p.hora || ''}
                                                onChange={e => actualizarParada(p.clienteId, x => ({ ...x, hora: e.target.value }))} />
                                            {!bloqueado && <button className="text-[10px] font-black uppercase text-indigo-600" onClick={() => actualizarParada(p.clienteId, x => ({ ...x, hora: horaLocal(), visitada: true }))}>Ahora</button>}
                                            <label className="ml-auto flex items-center gap-1 text-xs font-black">
                                                <input type="checkbox" disabled={bloqueado} checked={p.visitada} onChange={e => actualizarParada(p.clienteId, x => ({ ...x, visitada: e.target.checked }))} /> Visitada
                                            </label>
                                        </div>
                                        <div className="grid grid-cols-12 gap-1 text-xs font-black text-slate-950 dark:text-white px-1">
                                            <span className="col-span-4">Pan del carro</span><span className="col-span-2 text-center">Le dejé</span><span className="col-span-2 text-center">Me devolvió</span><span className="col-span-4">Si devolvió, por qué</span>
                                        </div>
                                        {p.lineas.length === 0 && (
                                            <p className="text-sm font-bold text-slate-950 dark:text-white">Este despacho salió sin pan. El pan se carga en Nuevo despacho, en Buscar producto, antes de salir.</p>
                                        )}
                                        {p.lineas.map(l => (
                                            <div key={l.productoId} className="grid grid-cols-12 gap-1 items-center">
                                                <span className="col-span-4 text-xs font-bold truncate">{l.nombre}</span>
                                                <input type="number" min={0} disabled={bloqueado} className={cn(inputCls, 'col-span-2 px-1 text-center')} value={l.dejado || ''}
                                                    onChange={e => actualizarParada(p.clienteId, x => ({ ...x, visitada: true, lineas: x.lineas.map(y => (y.productoId === l.productoId ? { ...y, dejado: num(e.target.value) } : y)) }))} />
                                                <input type="number" min={0} disabled={bloqueado} className={cn(inputCls, 'col-span-2 px-1 text-center', sobreTope && 'border-rose-400')} value={l.recogido || ''}
                                                    onChange={e => actualizarParada(p.clienteId, x => ({ ...x, visitada: true, lineas: x.lineas.map(y => (y.productoId === l.productoId ? { ...y, recogido: num(e.target.value) } : y)) }))} />
                                                <select disabled={bloqueado || !l.recogido} className={cn(inputCls, 'col-span-4 px-1 text-[11px]')} value={l.motivo}
                                                    onChange={e => actualizarParada(p.clienteId, x => ({ ...x, lineas: x.lineas.map(y => (y.productoId === l.productoId ? { ...y, motivo: e.target.value as MotivoRecogida } : y)) }))}>
                                                    {MOTIVOS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                                                </select>
                                            </div>
                                        ))}
                                        {sobreTope && (
                                            <p className="text-[11px] font-black text-rose-600 flex items-center gap-1">
                                                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                                                Devolución {pctDevParada.toFixed(0)}%: el tope es {TOPE_DEVOLUCION_PCT}% de lo dejado (máx. {infraccionesDev.find(i => i.clienteId === p.clienteId)?.maxRecogido ?? 0} uds). Baja lo recogido para poder liquidar.
                                            </p>
                                        )}
                                        <div className="grid grid-cols-2 gap-2 pt-1">
                                            <div>
                                                <label className="text-[9px] font-black uppercase text-slate-400">Cobró hoy</label>
                                                <input type="number" min={0} disabled={bloqueado} className={cn(inputCls, 'w-full')} value={p.cobrado || ''}
                                                    onChange={e => actualizarParada(p.clienteId, x => ({ ...x, cobrado: num(e.target.value) }))} />
                                            </div>
                                            <div>
                                                <label className="text-[9px] font-black uppercase text-slate-400">Cómo pagó</label>
                                                <select disabled={bloqueado} className={cn(inputCls, 'w-full')} value={p.metodoCobro}
                                                    onChange={e => actualizarParada(p.clienteId, x => ({ ...x, metodoCobro: e.target.value as MetodoCobro }))}>
                                                    <option value="efectivo">Efectivo</option><option value="nequi">Nequi</option><option value="transferencia">Cuenta</option>
                                                </select>
                                            </div>
                                            <Input placeholder="¿Quién recibió?" disabled={bloqueado} value={p.recibidoPor || ''} className="h-9 text-sm font-bold"
                                                onChange={e => actualizarParada(p.clienteId, x => ({ ...x, recibidoPor: e.target.value }))} />
                                            <Input placeholder="Nota (ej. pidió más tostadas)" disabled={bloqueado} value={p.nota || ''} className="h-9 text-sm"
                                                onChange={e => actualizarParada(p.clienteId, x => ({ ...x, nota: e.target.value }))} />
                                        </div>
                                        <p className="text-[11px] font-bold text-slate-500">
                                            Neto {formatCurrency(neto)} · cobrado {formatCurrency(p.cobrado)}
                                            {pendiente > 0 && <span className="text-rose-600"> · queda a crédito {formatCurrency(pendiente)}</span>}
                                        </p>
                                    </div>
                                )}
                            </div>
                            </div>
                        );
                    })}
                    {d.paradas.length === 0 && <p className="text-sm font-bold text-slate-950 dark:text-white">Este despacho no tiene tiendas. Agrégalas con “+ Tienda extra”. El pan no se carga aquí.</p>}
                </div>

                {/* Casa en casa (2026-11-19) */}
                {d.estado === 'cargado' ? (
                    <p className="text-sm font-bold text-slate-700 dark:text-slate-200 flex items-center gap-2">
                        <Home className="w-4 h-4 text-emerald-700" /> Las ventas casa en casa se anotan cuando el vendedor ya salió a ruta.
                    </p>
                ) : (
                    <VentasCasaEnCasa d={d} bloqueado={bloqueado} formatCurrency={formatCurrency} onCambiar={cambiar} />
                )}

                </>)}

                {/* Regreso */}
                {d.estado !== 'cargado' && !d.recibimiento && (
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 flex items-center gap-1"><ClipboardCheck className="w-3.5 h-3.5" /> Conteo al regresar</p>
                        <div className="grid grid-cols-12 gap-1 text-[9px] font-black uppercase tracking-wider text-slate-400 px-1">
                            <span className="col-span-4">Producto</span><span className="col-span-2 text-center">Debe</span><span className="col-span-2 text-center">Buenos</span><span className="col-span-2 text-center">Dañados</span><span className="col-span-2 text-center">Dif.</span>
                        </div>
                        {r.filas.map(f => {
                            const rg = regresoDe(f.productoId);
                            return (
                                <div key={f.productoId} className="grid grid-cols-12 gap-1 items-center">
                                    <span className="col-span-4 text-xs font-bold truncate">{f.nombre}</span>
                                    <span className="col-span-2 text-center text-sm font-black">{f.esperadoRegreso}</span>
                                    {(['buenos', 'danados'] as const).map(campo => (
                                        <input key={campo} type="number" min={0} disabled={bloqueado} className={cn(inputCls, 'col-span-2 px-1 text-center')} value={rg[campo] || ''}
                                            onChange={e => {
                                                const nuevo = { ...rg, [campo]: num(e.target.value) };
                                                const resto = d.regreso.filter(x => x.productoId !== f.productoId);
                                                cambiar({ ...d, regreso: [...resto, nuevo] });
                                            }} />
                                    ))}
                                    <span className={cn('col-span-2 text-center text-sm font-black', d.regreso.length === 0 ? 'text-slate-300' : f.diferencia > 0 ? 'text-rose-600' : f.diferencia < 0 ? 'text-amber-600' : 'text-emerald-600')}>
                                        {d.regreso.length === 0 ? '–' : f.diferencia}
                                    </span>
                                </div>
                            );
                        })}
                        <div className="flex items-center gap-2 pt-1">
                            <Banknote className="w-4 h-4 text-emerald-600" />
                            <span className="text-xs font-bold text-slate-500">
                                Efectivo que debe entregar: <b className="text-slate-800 dark:text-slate-100">{formatCurrency(r.cobradoEfectivo)}</b>
                                {r.ventaCasaEfectivo > 0 && <span className="block text-[11px]">(tiendas {formatCurrency(r.cobradoEfectivo - r.ventaCasaEfectivo)} + casa en casa {formatCurrency(r.ventaCasaEfectivo)})</span>}
                            </span>
                            <input type="number" min={0} disabled={bloqueado} placeholder="Entregó" className={cn(inputCls, 'w-28 ml-auto')} value={d.efectivoRecibido ?? ''}
                                onChange={e => cambiar({ ...d, efectivoRecibido: e.target.value === '' ? undefined : num(e.target.value) })} />
                        </div>
                        {d.regreso.length > 0 && r.sinAnotarUnidades > 0 && (
                            <p className="text-sm font-black text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/30 border border-amber-300 dark:border-amber-800 rounded-xl px-3 py-2">
                                Se vendieron {r.sinAnotarUnidades} panes sin anotar (≈ {formatCurrency(r.sinAnotarValor)} al precio de tienda).
                                <span className="block text-xs font-bold">No es un faltante: el pan que no volvió se vendió. Anota en cada tienda (o en casa en casa) cuántos dejaste para que la venta, el 20 % y tu utilidad salgan exactos.</span>
                            </p>
                        )}
                        {d.regreso.length > 0 && (r.faltanteUnidades > 0 || r.sobranteUnidades > 0) && (
                            <p className={cn('text-xs font-black flex items-center gap-1', r.faltanteUnidades > 0 ? 'text-rose-600' : 'text-amber-600')}>
                                <AlertTriangle className="w-3.5 h-3.5" />
                                {r.faltanteUnidades > 0 ? `Faltan ${r.faltanteUnidades} unidades (${formatCurrency(r.faltanteValor)}). ` : ''}
                                {r.sobranteUnidades > 0 ? `Sobran ${r.sobranteUnidades} (revisa lo dejado/recogido).` : ''}
                            </p>
                        )}
                        {r.efectivoDiferencia !== null && r.efectivoDiferencia !== 0 && (
                            <p className={cn('text-xs font-black', r.efectivoDiferencia < 0 ? 'text-rose-600' : 'text-amber-600')}>
                                {r.efectivoDiferencia < 0 ? `Entregó ${formatCurrency(-r.efectivoDiferencia)} menos de lo cobrado.` : `Entregó ${formatCurrency(r.efectivoDiferencia)} de más.`}
                            </p>
                        )}
                    </div>
                )}

                {d.recibimiento ? (
                    <TotalesRecibimiento d={d} formatCurrency={formatCurrency} />
                ) : (<>
                {/* Totales: plata y ganancia de la ruta (2026-12-12) */}
                <div className="rounded-2xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                    <p className="text-sm font-black text-slate-950 dark:text-white flex items-center gap-1.5"><Banknote className="w-4 h-4 text-emerald-700" /> Plata de la ruta</p>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 text-center">
                        {[
                            { l: 'Vendido a tiendas', v: formatCurrency(r.ventaBruta) },
                            { l: 'Le devolvieron', v: formatCurrency(r.devolucionesValor) },
                            { l: 'Neto tiendas', v: formatCurrency(r.ventaNeta) },
                            { l: 'Casa en casa', v: formatCurrency(r.ventaCasa) },
                            { l: 'Total ruta', v: formatCurrency(r.ventaTotal) },
                            { l: 'Quedó a crédito', v: formatCurrency(r.porCobrarCredito) },
                        ].map(k => (
                            <div key={k.l} className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-2">
                                <p className="text-sm font-black tabular-nums">{k.v}</p>
                                <p className="text-[10px] font-black uppercase tracking-wide text-slate-600 dark:text-slate-400">{k.l}</p>
                            </div>
                        ))}
                    </div>
                </div>

                </>)}

                {/* Cuentas de la ruta para el dueño + consejo de la IA (2026-12-12) */}
                <div className="rounded-2xl border-2 border-slate-300 dark:border-slate-600 p-3 space-y-2">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                        <p className="text-sm font-black text-slate-950 dark:text-white flex items-center gap-1.5"><TrendingUp className="w-4 h-4 text-indigo-600" /> ¿Cuánto te dejó esta ruta?</p>
                        <span className={cn('text-xs font-black px-2.5 py-1 rounded-full',
                            u.veredicto === 'gano' ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-900/40 dark:text-emerald-200'
                                : u.veredicto === 'medio' ? 'bg-amber-100 text-amber-900 dark:bg-amber-900/40 dark:text-amber-100'
                                    : u.veredicto === 'perdio' ? 'bg-rose-100 text-rose-800 dark:bg-rose-900/40 dark:text-rose-200'
                                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-200')}>
                            {u.veredicto === 'gano' ? '✅ Ganaste' : u.veredicto === 'medio' ? '🟡 Término medio' : u.veredicto === 'perdio' ? '🔴 Perdiste' : 'Aún sin ventas'}
                        </span>
                    </div>
                    <div className="text-sm tabular-nums space-y-0.5">
                        {/* Tiendas: el tendero se queda su % (2026-12-12). Casa en casa: sin tendero. */}
                        {u.ventaTiendas > 0 && (<>
                            <div className="flex justify-between"><span className="font-bold">Vendido en tiendas, al precio del público</span><span className="font-black">{formatCurrency(u.ventaTiendasPublico)}</span></div>
                            <div className="flex justify-between text-rose-700 dark:text-rose-300 pl-3"><span className="font-bold">− El tendero se queda su {u.tenderoPct}%</span><span className="font-black">−{formatCurrency(u.parteTienda)}</span></div>
                            <div className="flex justify-between pl-3"><span className="font-bold">= Lo que te pagan las tiendas</span><span className="font-black">{formatCurrency(u.ventaTiendas)}</span></div>
                        </>)}
                        {u.ventaCasa > 0 && (
                            <div className="flex justify-between"><span className="font-bold">+ Casa en casa (sin tendero)</span><span className="font-black">{formatCurrency(u.ventaCasa)}</span></div>
                        )}
                        <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-0.5"><span className="font-black">= Lo que entra a la panadería</span><span className="font-black">{formatCurrency(u.venta)}</span></div>
                        <div className="flex justify-between text-rose-700 dark:text-rose-300"><span className="font-bold">− Lo que cuesta el pan vendido</span><span className="font-black">−{formatCurrency(u.costoPan)}</span></div>
                        <div className="flex justify-between items-center text-rose-700 dark:text-rose-300 gap-2">
                            <span className="font-bold flex items-center gap-1.5 flex-wrap">− Vendedor ({d.vendedor})
                                {isAdmin && !bloqueado ? (
                                    <input type="number" min={0} max={100} inputMode="numeric" aria-label="Porcentaje del vendedor"
                                        className={cn(inputCls, 'w-16 h-7 text-center')} value={comisionPct}
                                        onChange={e => cambiar({ ...d, comisionVendedorPct: Math.min(100, num(e.target.value)) })} />
                                ) : <span>{comisionPct}</span>}% de la venta
                            </span>
                            <span className="font-black">−{formatCurrency(u.comisionVendedor)}</span>
                        </div>
                        {/* Gasolina que se le dio al vendedor (2026-12-12) */}
                        <div className="flex justify-between items-center text-rose-700 dark:text-rose-300 gap-2">
                            <span className="font-bold flex items-center gap-1.5">− Gasolina
                                {isAdmin && !bloqueado && (
                                    <input type="number" min={0} inputMode="numeric" aria-label="Gasolina que se le dio al vendedor" placeholder="0"
                                        className={cn(inputCls, 'w-24 h-7 text-center')} value={d.gasolina || ''}
                                        onChange={e => cambiar({ ...d, gasolina: num(e.target.value) || undefined })} />
                                )}
                            </span>
                            <span className="font-black">−{formatCurrency(u.gasolina)}</span>
                        </div>
                        <div className={cn('flex justify-between border-t border-slate-300 dark:border-slate-600 pt-1 text-base', u.utilidad >= 0 ? 'text-emerald-700 dark:text-emerald-300' : 'text-rose-700 dark:text-rose-300')}>
                            <span className="font-black">= Tu utilidad</span><span className="font-black">{formatCurrency(u.utilidad)} <span className="text-xs">({u.margenPct.toFixed(0)}%)</span></span>
                        </div>
                    </div>
                    <p className="text-xs font-semibold text-slate-600 dark:text-slate-400">El {u.tenderoPct}% del tendero ya viene descontado en lo que te paga la tienda: se muestra, pero no se resta dos veces.</p>
                    {u.motivos.length > 0 && (
                        <ul className="text-xs font-bold text-slate-800 dark:text-slate-200 space-y-0.5 list-disc ml-4">
                            {u.motivos.map(m => <li key={m}>{m}</li>)}
                        </ul>
                    )}
                    {u.venta > 0 && (
                        <div className="space-y-1.5">
                            <Button type="button" variant="outline" disabled={consejo.estado === 'cargando'} onClick={pedirConsejo}
                                className="w-full h-10 rounded-xl font-black text-sm gap-2 border-indigo-300 text-indigo-800 dark:border-indigo-700 dark:text-indigo-200">
                                <Lightbulb className="w-4 h-4" /> {consejo.estado === 'cargando' ? 'La IA está analizando…' : '¿Qué hago? Pedir consejo a la IA'}
                            </Button>
                            {consejo.estado === 'listo' && (
                                <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/30 border border-indigo-200 dark:border-indigo-800 px-3 py-2 text-sm font-semibold text-slate-900 dark:text-slate-100 whitespace-pre-wrap">{consejo.texto}</div>
                            )}
                            {consejo.estado === 'error' && (
                                <p className="text-xs font-bold text-amber-800 dark:text-amber-200">La IA no respondió: {consejo.texto}</p>
                            )}
                        </div>
                    )}
                </div>

                {msgTopeDev && d.estado === 'en_ruta' && (
                    <p className="text-xs font-black text-rose-700 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-800 rounded-xl px-3 py-2 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>{msgTopeDev}</span>
                    </p>
                )}

                {confirmarSinConteo && d.estado === 'en_ruta' && (
                    <p className="text-sm font-black text-amber-800 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-200 border border-amber-300 dark:border-amber-800 rounded-xl px-3 py-2 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>No has contado el pan que regresó. Si liquidas así, no se sabrá si falta pan. Toca otra vez para liquidar igual, o cuenta primero en «Conteo al regresar».
                            <button type="button" onClick={() => setConfirmarSinConteo(false)} className="ml-2 underline">Cancelar</button>
                        </span>
                    </p>
                )}
                {/* Acciones */}
                <div className="flex flex-wrap gap-2">
                    {d.estado === 'cargado' && (
                        <Button disabled={ocupado} onClick={() => ejecutar(onSalir)} className="flex-1 h-11 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase text-xs tracking-widest gap-2">
                            <PlayCircle className="w-4 h-4" /> Salir a ruta (descuenta inventario)
                        </Button>
                    )}
                    {d.estado === 'en_ruta' && (
                        <Button
                            disabled={ocupado}
                            onClick={() => setRecibiendo(true)}
                            className="w-full h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase text-xs tracking-widest gap-2"
                        >
                            <ClipboardCheck className="w-4 h-4" /> Recibir ruta: cuánto vendió, fió, regaló y devolvió
                        </Button>
                    )}
                    {d.estado === 'en_ruta' && (
                        <Button
                            variant="outline"
                            disabled={ocupado || !!msgTopeDev}
                            title={msgTopeDev || undefined}
                            onClick={() => {
                                if (msgTopeDev) { toast.error(msgTopeDev); return; }
                                // confirm() del navegador no sale en el celular: se pregunta dentro de la app
                                if (d.regreso.length === 0 && !confirmarSinConteo) { setConfirmarSinConteo(true); return; }
                                setConfirmarSinConteo(false);
                                ejecutar(onLiquidar);
                            }}
                            className="flex-1 h-11 rounded-xl font-black uppercase text-xs tracking-widest gap-2 disabled:opacity-50"
                        >
                            <CheckCircle2 className="w-4 h-4" /> {confirmarSinConteo ? 'Sí, liquidar sin contar' : 'Liquidar con lo anotado tienda por tienda'}
                        </Button>
                    )}
                    <Button variant="outline" onClick={cerrar} className="h-11 rounded-xl font-black uppercase text-xs">Cerrar</Button>
                </div>
                {d.recibimiento && d.estado === 'liquidado' && (
                    <IngresoCajaRuta
                        despacho={d}
                        cajasAbiertas={cajasAbiertas}
                        disponible={!!registrarMovimientoCaja && !ingresando}
                        formatCurrency={formatCurrency}
                        onIngresar={caja => ingresarACaja(d, caja)}
                    />
                )}
                {d.recibimiento && d.estado === 'liquidado' && (
                    <pre className="whitespace-pre-wrap rounded-2xl bg-slate-50 dark:bg-slate-800/50 p-3 text-xs font-bold text-slate-800 dark:text-slate-100">
                        {textoRecibimiento(d, formatCurrency)}
                    </pre>
                )}
                {catalogo.length === 0 && <p className="text-[10px] text-slate-400">Sin catálogo de productos cargado.</p>}
                {recibiendo && (
                    <RecibimientoRuta
                        despacho={d}
                        clientes={clientes}
                        formatCurrency={formatCurrency}
                        onCerrar={() => setRecibiendo(false)}
                        onConfirmar={async rec => {
                            // Se liquida con el recibimiento convertido (regreso al inventario, fiado a Créditos),
                            // pero se guardan las tiendas reales que se hayan anotado en la ruta.
                            const liq = await onLiquidar(despachoDesdeRecibimiento({ ...d, recibimiento: rec }));
                            if (liq.estado !== 'liquidado') return;
                            const final = onGuardar({ ...liq, recibimiento: rec, paradas: d.paradas, ventasCasa: d.ventasCasa });
                            setD(final);
                            setSucio(false);
                            setRecibiendo(false);
                            // La plata entra sola a la caja "Rutas" si está abierta hoy; si no, se escoge abajo.
                            const cajaRutas = cajaRutasAbierta(cajasAbiertas);
                            if (cajaRutas) await ingresarACaja(final, cajaRutas);
                        }}
                    />
                )}
            </DialogContent>
        </Dialog>
    );
}

// ═════════════════════════════════════════════════════════════════════════════
// TIENDAS · análisis de ganancia, rotación y estrategia
// ═════════════════════════════════════════════════════════════════════════════
function SeccionTiendas({ analisis, clientes, despachos, formatCurrency, config, onGuardarMargen }: {
    analisis: AnalisisTienda[]; clientes: Cliente[]; despachos: Despacho[]; formatCurrency: (v: number) => string;
    config: ConfigMargenes; onGuardarMargen: (id: string, m: number | undefined) => Promise<void>;
}) {
    const [abierta, setAbierta] = useState<string | null>(null);
    const [margenTmp, setMargenTmp] = useState('');
    const total = useMemo(() => {
        const t = { neta: 0, util: 0, dej: 0, rec: 0, rojas: 0 };
        for (const a of analisis) { t.neta += a.ventaNeta; t.util += a.utilidadNegocio; t.dej += a.unidadesDejadas; t.rec += a.unidadesRecogidas; if (a.semaforo === 'rojo') t.rojas++; }
        return t;
    }, [analisis]);
    const sinVisitas = clientes.filter(c => !analisis.some(a => a.clienteId === c.id)).length;

    if (analisis.length === 0) {
        return (
            <Card className="rounded-2xl border-dashed"><CardContent className="p-10 text-center text-slate-400">
                <Store className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="text-xs font-black uppercase tracking-widest">El análisis aparece cuando registres visitas en los despachos.</p>
            </CardContent></Card>
        );
    }
    return (
        <div className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {[
                    { l: 'Venta neta total', v: formatCurrency(total.neta) },
                    { l: 'Utilidad del negocio', v: formatCurrency(total.util) },
                    { l: 'Devolución global', v: `${total.dej > 0 ? ((total.rec / total.dej) * 100).toFixed(1) : '0'}%` },
                    { l: 'Tiendas por atender', v: String(total.rojas) },
                ].map(k => (
                    <Card key={k.l} className="rounded-2xl"><CardContent className="p-3 text-center">
                        <p className="text-lg font-black">{k.v}</p>
                        <p className="text-[9px] font-black uppercase tracking-wider text-slate-400">{k.l}</p>
                    </CardContent></Card>
                ))}
            </div>
            {sinVisitas > 0 && <p className="text-[11px] font-bold text-slate-400">{sinVisitas} cliente(s) sin ninguna visita registrada todavía.</p>}

            {analisis.map(a => {
                const abre = abierta === a.clienteId;
                const sug = abre ? sugerirCargaTienda(despachos, a.clienteId) : [];
                const parteNegocio = a.ventaNeta > 0 ? Math.max(0, (a.utilidadNegocio / a.ventaNeta) * 100) : 0;
                return (
                    <Card key={a.clienteId} className="rounded-2xl border-slate-200 dark:border-slate-800">
                        <CardContent className="p-0">
                            <button className="w-full p-4 flex items-center justify-between gap-3 text-left" onClick={() => { setAbierta(abre ? null : a.clienteId); setMargenTmp(String(a.margenTiendaPct)); }}>
                                <div className="min-w-0">
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="font-black truncate">{a.nombre}</span>
                                        <span className={cn('text-[10px] font-black uppercase px-2 py-0.5 rounded-full', SEMAFORO[a.semaforo].cls)}>{SEMAFORO[a.semaforo].label}</span>
                                        {a.tendencia === 'sube' && <TrendingUp className="w-4 h-4 text-emerald-600" />}
                                        {a.tendencia === 'baja' && <TrendingDown className="w-4 h-4 text-rose-600" />}
                                        {a.tendencia === 'estable' && <Minus className="w-4 h-4 text-slate-400" />}
                                    </div>
                                    <p className="text-[11px] text-slate-500 font-bold mt-0.5">
                                        {a.visitas} visita(s) · devuelven {a.pctDevolucion.toFixed(0)}% · {a.diasSinVisita !== undefined ? `hace ${a.diasSinVisita} día(s)` : ''}
                                    </p>
                                </div>
                                <div className="text-right shrink-0">
                                    <p className="text-sm font-black">{formatCurrency(a.utilidadNegocio)}</p>
                                    <p className="text-[9px] font-black uppercase text-slate-400">tu utilidad</p>
                                </div>
                            </button>
                            {abre && (
                                <div className="px-4 pb-4 space-y-3 border-t border-slate-100 dark:border-slate-800 pt-3">
                                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                                        {[
                                            { l: 'Venta neta', v: formatCurrency(a.ventaNeta) },
                                            { l: 'Margen tuyo', v: `${a.margenNegocioPct.toFixed(1)}%` },
                                            { l: 'Gana la tienda', v: formatCurrency(a.gananciaTienda) },
                                            { l: 'Cambios/daños', v: formatCurrency(a.perdidaPorCambiosYDanos) },
                                        ].map(k => (
                                            <div key={k.l} className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-2">
                                                <p className="text-sm font-black">{k.v}</p>
                                                <p className="text-[9px] font-black uppercase tracking-wider text-slate-400">{k.l}</p>
                                            </div>
                                        ))}
                                    </div>
                                    <div>
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1">¿Quién gana qué? (por cada 100 de venta)</p>
                                        <div className="flex h-5 rounded-full overflow-hidden text-[10px] font-black text-white">
                                            <div className="bg-indigo-600 flex items-center justify-center" style={{ width: `${Math.min(100, parteNegocio)}%` }}>{parteNegocio >= 8 ? `Tú ${parteNegocio.toFixed(0)}` : ''}</div>
                                            <div className="bg-emerald-500 flex items-center justify-center" style={{ width: `${Math.min(100 - Math.min(100, parteNegocio), a.margenTiendaPct)}%` }}>{a.margenTiendaPct >= 8 ? `Tienda ${a.margenTiendaPct.toFixed(0)}` : ''}</div>
                                            <div className="bg-slate-300 flex-1" />
                                        </div>
                                        <p className="text-[10px] text-slate-400 font-bold mt-1">La tienda rinde {a.rendimientoTiendaPct.toFixed(1)}% sobre lo que invirtió en pan (ya descontando devoluciones).</p>
                                    </div>
                                    <div className="flex items-center gap-2 flex-wrap">
                                        <span className="text-[10px] font-black uppercase text-slate-400">Margen de la tienda %</span>
                                        <input type="number" min={0} className={cn(inputCls, 'w-20')} value={margenTmp} onChange={e => setMargenTmp(e.target.value)} />
                                        <Button size="sm" className="h-8 text-[10px] font-black uppercase" onClick={() => onGuardarMargen(a.clienteId, Number(margenTmp))}>Guardar</Button>
                                        <button className="text-[10px] font-black uppercase text-slate-400 underline" onClick={() => onGuardarMargen(a.clienteId, undefined)}>Usar general ({config.margenRevendedor}%)</button>
                                    </div>
                                    <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/20 border border-indigo-100 p-3 space-y-1.5">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-indigo-600 flex items-center gap-1"><Lightbulb className="w-3.5 h-3.5" /> Qué hacer con esta tienda</p>
                                        {a.estrategias.map((e, i) => <p key={i} className="text-xs font-bold text-slate-700 dark:text-slate-200">• {e}</p>)}
                                    </div>
                                    {sug.length > 0 && (
                                        <div>
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-1 flex items-center gap-1"><Package className="w-3 h-3" /> Carga sugerida para la próxima visita</p>
                                            <div className="flex flex-wrap gap-1.5">
                                                {sug.map(s => <span key={s.productoId} className="px-2 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-xs font-bold" title={s.motivo}>{s.cantidad} × {s.nombre}</span>)}
                                            </div>
                                        </div>
                                    )}
                                    <div className="space-y-1">
                                        <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">Rotación por producto</p>
                                        {a.productos.slice(0, 10).map(p => (
                                            <div key={p.productoId} className="flex items-center gap-2 text-xs font-bold">
                                                <span className="flex-1 truncate">{p.nombre}</span>
                                                <span className="text-slate-400">dejó {p.dejado}</span>
                                                <span className={cn('w-16 text-right', p.pctDevolucion >= 25 ? 'text-rose-600' : p.pctDevolucion <= 5 ? 'text-emerald-600' : 'text-amber-600')}>{p.pctDevolucion.toFixed(0)}% dev.</span>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}
                        </CardContent>
                    </Card>
                );
            })}
        </div>
    );
}

// ═════════════════════════════════════════════════════════════════════════════
// VENDEDORES
// ═════════════════════════════════════════════════════════════════════════════
/** Pago del vendedor: su % de cada ruta liquidada, por día, semana, quincena o todo lo pendiente (2026-12-12). */
function PagoDelVendedor({ vendedor, despachos, formatCurrency, onPagar }: {
    vendedor: string; despachos: Despacho[]; formatCurrency: (v: number) => string;
    onPagar: (ids: string[], monto: number) => void;
}) {
    const { isAdmin } = useCan();
    const [periodo, setPeriodo] = useState<PeriodoPago>('pendiente');
    const [confirmando, setConfirmando] = useState(false);
    const hoy = fechaLocal();
    const p = useMemo(() => pagoVendedor(despachos, vendedor, periodo, hoy), [despachos, vendedor, periodo, hoy]);
    const rango = rangoPeriodo(periodo, hoy);
    const PERIODOS: { id: PeriodoPago; t: string }[] = [
        { id: 'pendiente', t: 'Todo lo pendiente' },
        { id: 'dia', t: 'Hoy' },
        { id: 'semana', t: 'Esta semana' },
        { id: 'quincena', t: 'Esta quincena' },
    ];
    return (
        <div className="rounded-xl border-2 border-emerald-200 dark:border-emerald-800 p-2.5 space-y-2">
            <p className="text-sm font-black text-slate-950 dark:text-white flex items-center gap-1.5"><Banknote className="w-4 h-4 text-emerald-700" /> Pago de {vendedor}</p>
            <div className="flex gap-1 flex-wrap" role="group" aria-label="Período de pago">
                {PERIODOS.map(x => (
                    <button key={x.id} type="button" onClick={() => { setPeriodo(x.id); setConfirmando(false); }} aria-pressed={periodo === x.id}
                        className={cn('h-8 px-2.5 rounded-lg text-xs font-black border', periodo === x.id ? 'bg-emerald-600 text-white border-emerald-600' : 'bg-white text-slate-700 border-slate-300 dark:bg-slate-900 dark:text-slate-200 dark:border-slate-600')}
                    >{x.t}</button>
                ))}
            </div>
            {periodo !== 'pendiente' && <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400">Del {rango.desde} al {rango.hasta}</p>}
            {p.rutas.length === 0 ? (
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">
                    {periodo === 'pendiente' ? 'No se le debe nada: todas sus rutas liquidadas ya están pagadas.' : 'No tiene rutas liquidadas en este período.'}
                </p>
            ) : (
                <div className="space-y-1">
                    {p.rutas.map(r => (
                        <div key={r.id} className="flex items-center justify-between gap-2 text-sm tabular-nums rounded-lg bg-slate-50 dark:bg-slate-800/50 px-2 py-1.5">
                            <span className="min-w-0">
                                <span className="font-bold">{r.fecha} · {r.ruta}</span>
                                <span className="block text-[11px] font-bold text-slate-600 dark:text-slate-400">Vendió {formatCurrency(r.venta)} · {r.pct}%</span>
                            </span>
                            <span className="text-right shrink-0">
                                <span className="font-black">{formatCurrency(r.comision)}</span>
                                <span className={cn('block text-[10px] font-black', r.pagadoEn ? 'text-emerald-700 dark:text-emerald-300' : 'text-amber-700 dark:text-amber-300')}>
                                    {r.pagadoEn ? `Pagado ${r.pagadoEn}` : 'Pendiente'}
                                </span>
                            </span>
                        </div>
                    ))}
                    <div className="flex justify-between text-sm pt-1">
                        <span className="font-bold">Ya pagado</span><span className="font-black tabular-nums">{formatCurrency(p.yaPagado)}</span>
                    </div>
                    <div className="flex justify-between text-base text-emerald-800 dark:text-emerald-200">
                        <span className="font-black">Le debes</span><span className="font-black tabular-nums">{formatCurrency(p.porPagar)}</span>
                    </div>
                </div>
            )}
            {p.porPagar > 0 && isAdmin && (confirmando ? (
                <div className="rounded-lg bg-emerald-50 dark:bg-emerald-950/30 p-2 space-y-1.5">
                    <p className="text-sm font-black text-emerald-900 dark:text-emerald-100">¿Le pagaste {formatCurrency(p.porPagar)} a {vendedor}? Las {p.idsPorPagar.length} ruta(s) quedan como pagadas.</p>
                    <div className="grid grid-cols-2 gap-1.5">
                        <Button type="button" variant="outline" onClick={() => setConfirmando(false)} className="h-10 rounded-lg font-black">Cancelar</Button>
                        <Button type="button" onClick={() => { onPagar(p.idsPorPagar, p.porPagar); setConfirmando(false); }} className="h-10 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-black">Sí, pagado</Button>
                    </div>
                </div>
            ) : (
                <Button type="button" onClick={() => setConfirmando(true)} className="w-full h-11 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black gap-2">
                    <Banknote className="w-4 h-4" /> Pagar {formatCurrency(p.porPagar)}
                </Button>
            ))}
            {p.porPagar > 0 && !isAdmin && <p className="text-xs font-bold text-slate-600 dark:text-slate-400">El pago lo registra el administrador.</p>}
        </div>
    );
}

function SeccionVendedores({ vendedores, formatCurrency, despachos, onPagar }: {
    vendedores: ReturnType<typeof analizarVendedores>; formatCurrency: (v: number) => string;
    despachos: Despacho[]; onPagar: (ids: string[], monto: number) => void;
}) {
    if (vendedores.length === 0) {
        return (
            <Card className="rounded-2xl border-dashed"><CardContent className="p-10 text-center text-slate-400">
                <Users className="w-10 h-10 mx-auto mb-3 opacity-40" />
                <p className="text-xs font-black uppercase tracking-widest">El control del vendedor aparece al liquidar despachos.</p>
            </CardContent></Card>
        );
    }
    return (
        <div className="space-y-3">
            {vendedores.map(v => (
                <Card key={v.vendedor} className="rounded-2xl border-slate-200 dark:border-slate-800">
                    <CardContent className="p-4 space-y-2">
                        <div className="flex items-center justify-between gap-2">
                            <p className="font-black">{v.vendedor}</p>
                            <span className="text-[10px] font-black uppercase text-slate-400">{v.despachos} salida(s) · {v.liquidados} liquidada(s)</span>
                        </div>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                            {[
                                { l: 'Cargó', v: String(v.unidadesCargadas) },
                                { l: 'Dejó', v: String(v.unidadesDejadas) },
                                { l: 'Faltaron', v: `${v.unidadesFaltantes} (${formatCurrency(v.valorFaltante)})` },
                                { l: 'Descuadre caja', v: formatCurrency(v.descuadreEfectivo) },
                            ].map(k => (
                                <div key={k.l} className="rounded-xl bg-slate-50 dark:bg-slate-800/50 p-2">
                                    <p className="text-sm font-black">{k.v}</p>
                                    <p className="text-[9px] font-black uppercase tracking-wider text-slate-400">{k.l}</p>
                                </div>
                            ))}
                        </div>
                        {v.alertas.map((a, i) => <p key={i} className="text-xs font-black text-rose-600 flex items-center gap-1"><AlertTriangle className="w-3.5 h-3.5" /> {a}</p>)}
                        {v.alertas.length === 0 && v.liquidados > 0 && <p className="text-xs font-black text-emerald-600 flex items-center gap-1"><CheckCircle2 className="w-3.5 h-3.5" /> Cuentas al día: sin faltantes ni descuadres.</p>}
                        <PagoDelVendedor vendedor={v.vendedor} despachos={despachos} formatCurrency={formatCurrency} onPagar={onPagar} />
                    </CardContent>
                </Card>
            ))}
        </div>
    );
}

// ═════════════════════════════════════════════════════════════════════════════
// TOTALES (2026-12-20, Gonzalo: "todavía no se muestran los valores totales")
// ═════════════════════════════════════════════════════════════════════════════

function Cifra({ l, v, tono }: { l: string; v: string; tono?: 'bien' | 'mal' | 'neutro' }) {
    return (
        <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 px-2 py-1.5 text-center">
            <p className={cn('text-sm sm:text-base font-black tabular-nums',
                tono === 'bien' ? 'text-emerald-700 dark:text-emerald-300' : tono === 'mal' ? 'text-rose-700 dark:text-rose-300' : 'text-slate-950 dark:text-white')}>{v}</p>
            <p className="text-[10px] font-black uppercase leading-tight text-slate-600 dark:text-slate-400">{l}</p>
        </div>
    );
}

/** Resumen de un despacho cerrado con recibimiento: unidades y plata, sin mezclar regalo con tiendas. */
function TotalesRecibimiento({ d, formatCurrency }: { d: Despacho; formatCurrency: (v: number) => string }) {
    if (!d.recibimiento) return null;
    const t = totalesRecibimiento(d.recibimiento);
    const c = t.cuadre;
    const u = t.unidades;
    const dif = t.entregado === null ? null : t.entregado - c.entregar;
    return (
        <div className="rounded-2xl border-2 border-emerald-300 dark:border-emerald-800 p-3 space-y-2">
            <p className="text-sm font-black text-slate-950 dark:text-white flex items-center gap-1.5"><Banknote className="w-4 h-4 text-emerald-700" /> Totales de la ruta</p>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">El pan</p>
            <div className="grid grid-cols-3 sm:grid-cols-4 gap-1.5">
                <Cifra l="Llevó" v={`${u.llevo}`} />
                <Cifra l="Tiendas" v={`${u.tiendas}`} />
                <Cifra l="Casa en casa" v={`${u.casa}`} />
                <Cifra l="Fiado" v={`${u.fiado}`} />
                <Cifra l="Regalado" v={`${u.regalo}`} />
                <Cifra l="Devolvió bueno" v={`${u.devuelto}`} />
                <Cifra l="Dañado" v={`${u.danado}`} tono={u.danado > 0 ? 'mal' : 'neutro'} />
                <Cifra l="Vendido en total" v={`${u.vendidas}`} tono="bien" />
            </div>
            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500 pt-1">La plata</p>
            <div className="text-sm tabular-nums space-y-0.5">
                <div className="flex justify-between"><span className="font-bold">Tiendas ({u.tiendas})</span><span className="font-black">{formatCurrency(c.ventaTiendas)}</span></div>
                <div className="flex justify-between"><span className="font-bold">+ Casa en casa ({u.casa})</span><span className="font-black">{formatCurrency(c.ventaCasa)}</span></div>
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-0.5"><span className="font-black">= Debía entregar en plata</span><span className="font-black">{formatCurrency(c.entregar)}</span></div>
                <div className="flex justify-between"><span className="font-bold">Entregó</span><span className="font-black">{t.entregado === null ? 'sin anotar' : formatCurrency(t.entregado)}</span></div>
                {dif !== null && dif !== 0 && (
                    <div className={cn('flex justify-between font-black', dif < 0 ? 'text-rose-700 dark:text-rose-300' : 'text-amber-700 dark:text-amber-300')}>
                        <span>{dif < 0 ? 'Faltó plata' : 'Sobró plata'}</span><span>{formatCurrency(Math.abs(dif))}</span>
                    </div>
                )}
                {dif === 0 && <p className="text-xs font-black text-emerald-700 dark:text-emerald-300">✓ Entregó justo</p>}
                {c.fiadoValor > 0 && <div className="flex justify-between text-amber-800 dark:text-amber-200"><span className="font-bold">Fiado{d.recibimiento.fiadoA ? ` a ${d.recibimiento.fiadoA}` : ''} (va a Créditos)</span><span className="font-black">{formatCurrency(c.fiadoValor)}</span></div>}
                <div className="flex justify-between border-t border-slate-200 dark:border-slate-700 pt-0.5"><span className="font-black">Venta total de la ruta</span><span className="font-black">{formatCurrency(c.ventaTotal)}</span></div>
                <div className="flex justify-between text-indigo-800 dark:text-indigo-200"><span className="font-bold">Gana el vendedor ({d.recibimiento.comisionPct}%) · se paga aparte</span><span className="font-black">{formatCurrency(c.comision)}</span></div>
                {c.regaloValor > 0 && <div className="flex justify-between text-slate-600 dark:text-slate-400"><span className="font-bold">Regalado (a precio de tienda)</span><span className="font-black">{formatCurrency(c.regaloValor)}</span></div>}
                {c.danadoCosto > 0 && <div className="flex justify-between text-slate-600 dark:text-slate-400"><span className="font-bold">Dañado (lo que costó)</span><span className="font-black">{formatCurrency(c.danadoCosto)}</span></div>}
            </div>
        </div>
    );
}

const PERIODOS: { id: PeriodoTotales; label: string }[] = [
    { id: 'dia', label: 'Día' }, { id: 'semana', label: 'Semana' }, { id: 'mes', label: 'Mes' }, { id: 'todo', label: 'Todo' },
];

/** Botones Día / Semana / Mes / Todo, con flechas para ir al anterior o al siguiente y un calendario para elegir el día. */
function FiltroPeriodoRutas({ periodo, ancla, onPeriodo, onAncla }: {
    periodo: PeriodoTotales; ancla: string; onPeriodo: (p: PeriodoTotales) => void; onAncla: (f: string) => void;
}) {
    return (
        <div className="rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-2.5 space-y-2">
            <div className="flex gap-1 flex-wrap" role="group" aria-label="Ver rutas por">
                {PERIODOS.map(p => (
                    <button key={p.id} type="button" onClick={() => onPeriodo(p.id)}
                        className={cn('h-9 px-3 rounded-lg text-xs font-black border', periodo === p.id
                            ? 'bg-indigo-600 border-indigo-600 text-white'
                            : 'bg-white dark:bg-slate-900 border-slate-300 dark:border-slate-600 text-slate-800 dark:text-slate-100')}>{p.label}</button>
                ))}
            </div>
            {periodo !== 'todo' && (
                <div className="flex items-center gap-1.5">
                    <button type="button" aria-label="Anterior" onClick={() => onAncla(moverAncla(periodo, ancla, -1))}
                        className="h-9 w-9 rounded-lg border border-slate-300 dark:border-slate-600 font-black text-slate-800 dark:text-slate-100">‹</button>
                    <p className="flex-1 text-center text-sm font-black text-slate-950 dark:text-white first-letter:uppercase">{etiquetaPeriodo(periodo, ancla)}</p>
                    <button type="button" aria-label="Siguiente" onClick={() => onAncla(moverAncla(periodo, ancla, 1))}
                        className="h-9 w-9 rounded-lg border border-slate-300 dark:border-slate-600 font-black text-slate-800 dark:text-slate-100">›</button>
                    <input type="date" aria-label="Elegir fecha" value={ancla} onChange={e => e.target.value && onAncla(e.target.value)}
                        className="h-9 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-2 text-xs font-bold text-slate-900 dark:text-slate-100" />
                    <button type="button" onClick={() => onAncla(fechaLocal())}
                        className="h-9 px-2.5 rounded-lg border border-slate-300 dark:border-slate-600 text-xs font-black text-slate-800 dark:text-slate-100">Hoy</button>
                </div>
            )}
        </div>
    );
}

/** Totales de todas las rutas cerradas entre dos fechas. */
function BarraTotalesRutas({ despachos, formatCurrency, desde, hasta }: { despachos: Despacho[]; formatCurrency: (v: number) => string; desde: string; hasta: string }) {
    const t = useMemo(() => totalesRutas(despachos, desde, hasta), [despachos, desde, hasta]);
    const dif = t.entregado - t.debiaEntregar; // las rutas sin detalle no entran en esta cuenta
    return (
        <div className="rounded-2xl border-2 border-indigo-200 dark:border-indigo-800 bg-indigo-50/50 dark:bg-indigo-950/20 p-3 space-y-2">
            <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className="text-sm font-black text-slate-950 dark:text-white flex items-center gap-1.5"><TrendingUp className="w-4 h-4 text-indigo-600" /> Totales de las rutas</p>
            </div>
            {t.rutas === 0 && t.sinDetalle === 0 ? (
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">No hay rutas cerradas en este período.{t.enCurso > 0 ? ` ${t.enCurso} siguen en ruta.` : ''}</p>
            ) : (<>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                    <Cifra l={`Venta total · ${t.rutas} ruta${t.rutas === 1 ? '' : 's'}`} v={formatCurrency(t.venta)} />
                    <Cifra l="Tiendas" v={formatCurrency(t.tiendas)} />
                    <Cifra l="Casa en casa" v={formatCurrency(t.casa)} />
                    <Cifra l="Fiado" v={formatCurrency(t.fiado)} tono={t.fiado > 0 ? 'mal' : 'neutro'} />
                    <Cifra l="Plata entregada" v={formatCurrency(t.entregado + t.entregadoSinDetalle)} />
                    <Cifra l={dif < 0 ? 'Faltó plata' : dif > 0 ? 'Sobró plata' : 'Entregaron justo'} v={formatCurrency(Math.abs(dif))} tono={dif < 0 ? 'mal' : 'bien'} />
                    <Cifra l="Vendedores (comisión)" v={formatCurrency(t.vendedores)} />
                    <Cifra l="Ganancia panadería" v={formatCurrency(t.utilidad)} tono={t.utilidad >= 0 ? 'bien' : 'mal'} />
                </div>
                {t.sinDetalle > 0 && (
                    <p className="text-[11px] font-black text-amber-800 dark:text-amber-300">
                        {t.sinDetalle} ruta{t.sinDetalle === 1 ? '' : 's'} sin pan vendido anotado: entregaron {formatCurrency(t.entregadoSinDetalle)} y no se suman a la venta ni a la ganancia. Abra la ruta y anote el conteo.
                    </p>
                )}
                <p className="text-[11px] font-bold text-slate-600 dark:text-slate-400">
                    Ganancia = venta − costo del pan ({formatCurrency(t.costoPan)}) − vendedores{t.gasolina > 0 ? ` − gasolina (${formatCurrency(t.gasolina)})` : ''}.
                    {t.regalado > 0 ? ` Regalado: ${formatCurrency(t.regalado)}.` : ''}{t.enCurso > 0 ? ` ${t.enCurso} ruta${t.enCurso === 1 ? '' : 's'} en curso (no suman todavía).` : ''}
                </p>
            </>)}
        </div>
    );
}
