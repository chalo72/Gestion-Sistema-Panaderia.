import { useMemo, useState } from 'react';
import { ClipboardCheck, AlertTriangle, CheckCircle2, Wallet } from 'lucide-react';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import type { Despacho } from '@/lib/rutas-reparto';
import {
    recibimientoInicial, cuadrarRecibimiento, cajaRutasAbierta, cajasAbiertasHoy,
    type Recibimiento, type LineaRecibimiento, type CajaAbiertaRef,
} from '@/lib/recibimiento-ruta';

/**
 * Recibimiento de la ruta (2026-12-12, pedido de Gonzalo).
 * Cuando el vendedor regresa: una tabla por pan con lo que vendió en tiendas, casa en casa,
 * fió, regaló y devolvió. La app cuenta, saca el % del vendedor y lo que debe entregar.
 */

type Campo = 'tiendas' | 'casa' | 'fiado' | 'regalo' | 'devuelto' | 'danado';
const COLUMNAS: { k: Campo; label: string; cls: string }[] = [
    { k: 'tiendas', label: 'Tiendas', cls: 'text-indigo-700' },
    { k: 'casa', label: 'Casa en casa', cls: 'text-emerald-700' },
    { k: 'fiado', label: 'Fiado', cls: 'text-rose-700' },
    { k: 'regalo', label: 'Regalo / donación', cls: 'text-amber-700' },
    { k: 'devuelto', label: 'Devolvió bueno', cls: 'text-slate-700' },
    { k: 'danado', label: 'Dañado', cls: 'text-slate-500' },
];

const soloEntero = (v: string) => {
    const n = parseInt(v.replace(/\D/g, ''), 10);
    return Number.isFinite(n) && n > 0 ? n : 0;
};
const soloPesos = (v: string) => {
    const n = parseInt(v.replace(/\D/g, ''), 10);
    return Number.isFinite(n) ? n : undefined;
};

export default function RecibimientoRuta({ despacho, clientes, formatCurrency, onCerrar, onConfirmar }: {
    despacho: Despacho;
    clientes: { id: string; nombre: string }[];
    formatCurrency: (v: number) => string;
    onCerrar: () => void;
    onConfirmar: (rec: Recibimiento) => Promise<void>;
}) {
    const [rec, setRec] = useState<Recibimiento>(() => recibimientoInicial(despacho));
    const [ocupado, setOcupado] = useState(false);
    // confirm() del navegador no sale en el celular: se pregunta dentro de la ventana
    const [confirmarDescuadre, setConfirmarDescuadre] = useState(false);
    const c = useMemo(() => cuadrarRecibimiento(rec), [rec]);

    const cambiarLinea = (productoId: string, campo: Campo, valor: number) =>
        setRec(r => ({ ...r, lineas: r.lineas.map((l: LineaRecibimiento) => (l.productoId === productoId ? { ...l, [campo]: valor } : l)) }));

    const hayFiado = c.fiadoValor > 0;
    const faltaQuienFio = hayFiado && !rec.fiadoClienteId;
    const sinPlata = rec.efectivoEntregado === undefined;

    const confirmar = async () => {
        if (faltaQuienFio) return;
        if (!c.cuadra && !confirmarDescuadre) { setConfirmarDescuadre(true); return; }
        setConfirmarDescuadre(false);
        setOcupado(true);
        try { await onConfirmar({ ...rec, cerradoEn: Date.now() }); } finally { setOcupado(false); }
    };

    const inputCls = 'w-full h-9 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-center text-sm font-black text-slate-950 dark:text-white';

    return (
        <Dialog open onOpenChange={v => { if (!v) onCerrar(); }}>
            <DialogContent className="max-w-4xl rounded-3xl max-h-[94vh] overflow-y-auto p-4 sm:p-6">
                <DialogHeader>
                    <DialogTitle className="font-black uppercase tracking-tight flex items-center gap-2">
                        <ClipboardCheck className="w-5 h-5 text-emerald-600" /> Recibir ruta · {despacho.rutaNombre} · {despacho.vendedor}
                    </DialogTitle>
                    <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                        Escriba por cada pan cuánto se vendió en tiendas, casa en casa, cuánto se fió, se regaló y cuánto devolvió. La app hace las cuentas.
                    </p>
                </DialogHeader>

                <label className="flex items-center gap-2 text-sm font-black text-slate-900 dark:text-white">
                    Tiendas que visitó:
                    <input
                        inputMode="numeric"
                        aria-label="Tiendas que visitó"
                        className="h-9 w-20 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-center font-black"
                        placeholder="0"
                        value={rec.tiendasVisitadas ? String(rec.tiendasVisitadas) : ''}
                        onChange={e => setRec(r => ({ ...r, tiendasVisitadas: soloEntero(e.target.value) || undefined }))}
                    />
                </label>

                {/* Tabla por pan: tarjetas, cómodas en celular */}
                <div className="space-y-2">
                    {c.filas.map(f => (
                        <div key={f.productoId} className={cn('rounded-2xl border p-3',
                            f.diferencia === 0 ? 'border-emerald-300 dark:border-emerald-700' : 'border-rose-300 dark:border-rose-700')}>
                            <div className="flex items-center justify-between gap-2 flex-wrap mb-2">
                                <p className="font-black text-slate-950 dark:text-white">{f.nombre}</p>
                                <p className="text-xs font-black text-slate-700 dark:text-slate-200">
                                    Llevó <span className="text-base">{f.llevo}</span>
                                    {' · '}
                                    {f.diferencia === 0
                                        ? <span className="text-emerald-700">✓ cuadra</span>
                                        : f.diferencia > 0
                                            ? <span className="text-rose-700">faltan {f.diferencia}</span>
                                            : <span className="text-amber-700">sobran {-f.diferencia}</span>}
                                </p>
                            </div>
                            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                                {COLUMNAS.map(col => (
                                    <label key={col.k} className="block">
                                        <span className={cn('block text-[10px] font-black uppercase tracking-wide mb-0.5', col.cls)}>{col.label}</span>
                                        <input
                                            inputMode="numeric"
                                            aria-label={`${col.label} de ${f.nombre}`}
                                            className={inputCls}
                                            value={f[col.k] ? String(f[col.k]) : ''}
                                            placeholder="0"
                                            onChange={e => cambiarLinea(f.productoId, col.k, soloEntero(e.target.value))}
                                        />
                                    </label>
                                ))}
                            </div>
                            <p className="text-[11px] font-bold text-slate-600 dark:text-slate-300 mt-1">
                                Tienda {formatCurrency(f.precioMayor)} · Casa en casa {formatCurrency(f.precioPublico)}
                            </p>
                        </div>
                    ))}
                </div>

                {/* Fiado y regalos */}
                {hayFiado && (
                    <div className="rounded-2xl border-2 border-rose-300 bg-rose-50 dark:bg-rose-950/30 p-3 space-y-2">
                        <p className="text-sm font-black text-rose-800 dark:text-rose-200 flex items-center gap-2">
                            <AlertTriangle className="w-4 h-4" /> Se fió {formatCurrency(c.fiadoValor)}. La idea es no fiar. ¿A quién?
                        </p>
                        <select
                            aria-label="Tienda o persona a quien se fió"
                            className="w-full h-10 rounded-lg border border-rose-300 bg-white dark:bg-slate-900 px-2 text-sm font-bold"
                            value={rec.fiadoClienteId || ''}
                            onChange={e => {
                                const cl = clientes.find(x => x.id === e.target.value);
                                setRec(r => ({ ...r, fiadoClienteId: cl?.id, fiadoA: cl?.nombre }));
                            }}
                        >
                            <option value="">Escoja la tienda…</option>
                            {clientes.map(cl => <option key={cl.id} value={cl.id}>{cl.nombre}</option>)}
                        </select>
                        <p className="text-[11px] font-bold text-rose-700 dark:text-rose-300">Pasa a Créditos Clientes con ese nombre. Si no está en la lista, créelo primero en Clientes.</p>
                    </div>
                )}
                {c.regaloValor > 0 && (
                    <div className="rounded-2xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-1">
                        <p className="text-sm font-black text-amber-800 dark:text-amber-200">Regalos y donaciones: {formatCurrency(c.regaloValor)} (costó {formatCurrency(c.regaloCosto)})</p>
                        <input
                            aria-label="Para qué fue el regalo o la donación"
                            className="w-full h-10 rounded-lg border border-amber-300 bg-white dark:bg-slate-900 px-2 text-sm font-bold"
                            placeholder="¿Para qué? (ej. prueba a tienda nueva, donación a la iglesia)"
                            value={rec.notaRegalo || ''}
                            onChange={e => setRec(r => ({ ...r, notaRegalo: e.target.value }))}
                        />
                    </div>
                )}

                {/* Cuentas */}
                <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-2">
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-center">
                        <div><p className="text-lg font-black">{formatCurrency(c.ventaTiendas)}</p><p className="text-[10px] font-black uppercase text-slate-300">Tiendas</p></div>
                        <div><p className="text-lg font-black">{formatCurrency(c.ventaCasa)}</p><p className="text-[10px] font-black uppercase text-slate-300">Casa en casa</p></div>
                        <div>
                            <p className="text-lg font-black text-amber-300">{formatCurrency(c.comision)}</p>
                            <p className="text-[10px] font-black uppercase text-slate-300 flex items-center justify-center gap-1">
                                Gana vendedor
                                <input
                                    aria-label="Porcentaje del vendedor"
                                    inputMode="numeric"
                                    className="w-10 h-5 rounded bg-slate-700 text-center text-[11px] text-white"
                                    value={String(rec.comisionPct)}
                                    onChange={e => setRec(r => ({ ...r, comisionPct: Math.min(100, soloEntero(e.target.value)) }))}
                                />%
                            </p>
                        </div>
                        <div><p className="text-lg font-black text-emerald-300">{formatCurrency(c.entregar)}</p><p className="text-[10px] font-black uppercase text-slate-300">Debe entregar</p></div>
                    </div>
                    <p className="text-[11px] font-bold text-slate-300">El vendedor entrega toda la plata. Su % es de toda la venta de la ruta y se le paga aparte, en Vendedores o en Nómina.</p>
                    <div className="flex items-center gap-2 flex-wrap">
                        <label htmlFor="rec-entregado" className="text-sm font-black">Plata que entregó:</label>
                        <input
                            id="rec-entregado"
                            inputMode="numeric"
                            className="h-10 w-40 rounded-lg bg-white text-slate-950 px-2 text-base font-black"
                            placeholder="$0"
                            value={rec.efectivoEntregado === undefined ? '' : rec.efectivoEntregado.toLocaleString('es-CO')}
                            onChange={e => setRec(r => ({ ...r, efectivoEntregado: soloPesos(e.target.value) }))}
                        />
                        {c.diferenciaEfectivo !== null && (
                            <span className={cn('text-sm font-black', c.diferenciaEfectivo === 0 ? 'text-emerald-300' : c.diferenciaEfectivo < 0 ? 'text-rose-300' : 'text-amber-300')}>
                                {c.diferenciaEfectivo === 0 ? '✓ Entregó justo'
                                    : c.diferenciaEfectivo < 0 ? `Faltan ${formatCurrency(-c.diferenciaEfectivo)}`
                                        : `Sobran ${formatCurrency(c.diferenciaEfectivo)}`}
                            </span>
                        )}
                    </div>
                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-bold text-slate-300">
                        {c.fiadoValor > 0 && <span>Fiado {formatCurrency(c.fiadoValor)}</span>}
                        {c.regaloValor > 0 && <span>Regalado {formatCurrency(c.regaloValor)}</span>}
                        {c.danadoCosto > 0 && <span>Dañado (costo) {formatCurrency(c.danadoCosto)}</span>}
                        {!c.cuadra && <span className="text-rose-300">{c.faltanUnidades > 0 ? `Faltan ${c.faltanUnidades} panes (${formatCurrency(c.faltanValor)})` : `Sobran ${c.sobranUnidades} panes`}</span>}
                    </div>
                </div>

                {confirmarDescuadre && !c.cuadra && (
                    <p className="text-sm font-black text-amber-800 bg-amber-50 dark:bg-amber-950/30 dark:text-amber-200 border border-amber-300 rounded-xl px-3 py-2 flex items-start gap-2">
                        <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                        <span>
                            {c.faltanUnidades > 0
                                ? `Faltan ${c.faltanUnidades} panes por explicar (${formatCurrency(c.faltanValor)}).`
                                : `Sobran ${c.sobranUnidades} panes en el conteo.`}
                            {' '}Toque otra vez para cerrar la ruta así, o corrija los números.
                            <button type="button" onClick={() => setConfirmarDescuadre(false)} className="ml-2 underline">Cancelar</button>
                        </span>
                    </p>
                )}
                <div className="flex flex-wrap gap-2">
                    <Button
                        disabled={ocupado || faltaQuienFio || sinPlata}
                        onClick={confirmar}
                        className="flex-1 h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase text-xs tracking-widest gap-2"
                    >
                        <CheckCircle2 className="w-4 h-4" /> {confirmarDescuadre && !c.cuadra ? 'Sí, cerrar la ruta así' : 'Cerrar ruta (devuelto al inventario, fiado a Créditos)'}
                    </Button>
                    <Button variant="outline" onClick={onCerrar} className="h-12 rounded-xl font-black uppercase text-xs">Volver</Button>
                </div>
                {(faltaQuienFio || sinPlata) && (
                    <p className="text-xs font-black text-rose-700">
                        {faltaQuienFio ? 'Escoja a quién se le fió. ' : ''}{sinPlata ? 'Escriba la plata que entregó el vendedor (si no entregó nada, escriba 0).' : ''}
                    </p>
                )}
            </DialogContent>
        </Dialog>
    );
}

/**
 * Plata del recibimiento → caja (2026-12-18). Entra sola a la caja "Rutas" si está abierta hoy;
 * si no, aquí se ve a dónde fue o se escoge una caja abierta de hoy. Nunca se mete dos veces.
 */
export function IngresoCajaRuta({ despacho, cajasAbiertas, disponible, formatCurrency, onIngresar }: {
    despacho: Despacho;
    cajasAbiertas: CajaAbiertaRef[];
    disponible: boolean;
    formatCurrency: (v: number) => string;
    onIngresar: (caja: CajaAbiertaRef) => Promise<void>;
}) {
    const monto = Math.round(Number(despacho.recibimiento?.efectivoEntregado) || 0);
    const hoy = useMemo(() => cajasAbiertasHoy(cajasAbiertas), [cajasAbiertas]);
    const [cajaId, setCajaId] = useState(() => cajaRutasAbierta(cajasAbiertas)?.id || '');
    const [ocupado, setOcupado] = useState(false);

    if (despacho.cajaIngreso) {
        return (
            <p className="text-sm font-black text-emerald-800 bg-emerald-50 dark:bg-emerald-950/30 dark:text-emerald-200 border border-emerald-300 rounded-xl px-3 py-2 flex items-center gap-2">
                <Wallet className="w-4 h-4" /> {formatCurrency(despacho.cajaIngreso.monto)} entraron a la caja {despacho.cajaIngreso.cajaNombre || ''}.
            </p>
        );
    }
    if (monto <= 0 || !disponible) return null;
    return (
        <div className="rounded-2xl border-2 border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-3 space-y-2">
            <p className="text-sm font-black text-amber-900 dark:text-amber-100 flex items-center gap-2">
                <Wallet className="w-4 h-4" /> Falta meter {formatCurrency(monto)} a una caja
            </p>
            {hoy.length === 0 ? (
                <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                    No hay ninguna caja abierta hoy. Abra la caja «Rutas» en Control de Caja y vuelva a este despacho.
                </p>
            ) : (
                <div className="flex gap-2 flex-wrap">
                    <select
                        aria-label="Caja a donde entra la plata de la ruta"
                        className="flex-1 min-w-[10rem] h-10 rounded-lg border border-amber-300 bg-white dark:bg-slate-900 px-2 text-sm font-bold"
                        value={cajaId}
                        onChange={e => setCajaId(e.target.value)}
                    >
                        <option value="">Escoja la caja…</option>
                        {hoy.map(c => <option key={c.id} value={c.id}>{c.cajaNombre || 'Caja sin nombre'}</option>)}
                    </select>
                    <Button
                        disabled={!cajaId || ocupado}
                        onClick={async () => {
                            const caja = hoy.find(c => c.id === cajaId);
                            if (!caja) return;
                            setOcupado(true);
                            try { await onIngresar(caja); } finally { setOcupado(false); }
                        }}
                        className="h-10 rounded-xl bg-amber-600 hover:bg-amber-700 text-white font-black uppercase text-xs"
                    >Meter a la caja</Button>
                </div>
            )}
            {!cajaRutasAbierta(cajasAbiertas) && (
                <p className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
                    Consejo: cree una caja llamada «Rutas» (Control de Caja → Agregar nueva caja). Si está abierta, la plata entra sola al cerrar la ruta.
                </p>
            )}
        </div>
    );
}
