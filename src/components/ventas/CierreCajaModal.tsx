import { efectivoDeCaja } from '@/lib/efectivo-caja';
import { useState, useMemo } from 'react';
import { Dialog, DialogContent } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import {
    DollarSign, Calculator, CheckCircle, AlertTriangle,
    Banknote, Coins, User, Clock, Lock, FileText
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';
import type { CajaSesion, Mesa, PedidoActivo, Venta } from '@/types';
import { InputPesos } from '@/components/ui/input-pesos';
import { diaDeLaCaja, hoyLocal } from '@/lib/fecha-local';

const BILLETES_CIERRE = [
    { valor: 100000, label: '$100.000', color: 'bg-purple-100 border-purple-200 text-purple-700' },
    { valor: 50000,  label: '$50.000',  color: 'bg-pink-100 border-pink-200 text-pink-700' },
    { valor: 20000,  label: '$20.000',  color: 'bg-blue-100 border-blue-200 text-blue-700' },
    { valor: 10000,  label: '$10.000',  color: 'bg-violet-100 border-violet-200 text-violet-700' },
    { valor: 5000,   label: '$5.000',   color: 'bg-orange-100 border-orange-200 text-orange-700' },
    { valor: 2000,   label: '$2.000',   color: 'bg-rose-100 border-rose-200 text-rose-700' },
    { valor: 1000,   label: '$1.000',   color: 'bg-amber-100 border-amber-200 text-amber-700' },
];
const MONEDAS_CIERRE = [
    { valor: 500, label: '$500', color: 'bg-slate-100 border-slate-200 text-slate-600' },
    { valor: 200, label: '$200', color: 'bg-slate-100 border-slate-200 text-slate-600' },
    { valor: 100, label: '$100', color: 'bg-slate-100 border-slate-200 text-slate-600' },
    { valor: 50,  label: '$50',  color: 'bg-slate-100 border-slate-200 text-slate-600' },
];

interface CierreCajaModalProps {
    isOpen: boolean;
    onClose: () => void;
    onCerrar: (monto: number, ventasManual?: number, nota?: string) => Promise<any>;
    cajaActiva: CajaSesion | undefined;
    formatCurrency: (value: number) => string;
    usuario?: any;
    mesas?: Mesa[];
    pedidosActivos?: PedidoActivo[];
    ventas?: Venta[];
}

export function CierreCajaModal({ isOpen, onClose, onCerrar, cajaActiva, formatCurrency, usuario, mesas, pedidosActivos, ventas }: CierreCajaModalProps) {
    const [desglose, setDesglose] = useState<Record<string, string>>({});
    const [observaciones, setObservaciones] = useState('');
    const [confirmando, setConfirmando] = useState(false);
    const [ventasManualStr, setVentasManualStr] = useState('');
    const [motivoMesasAbiertas, setMotivoMesasAbiertas] = useState('');

    // Mesas ocupadas (con pedido activo real) — mismo criterio que MuroPedidos
    const mesasAbiertas = useMemo(() => {
        return (mesas || [])
            .map(mesa => {
                const pedido = (pedidosActivos || []).find(p => p.id === mesa.pedidoActivoId);
                const tieneItems = (pedido?.items?.length ?? 0) > 0;
                if (mesa.estado === 'disponible' || !tieneItems) return null;
                const minutos = pedido?.fechaInicio
                    ? Math.floor((Date.now() - new Date(pedido.fechaInicio).getTime()) / 60000)
                    : 0;
                return { mesa, minutos };
            })
            .filter((x): x is { mesa: Mesa; minutos: number } => x !== null);
    }, [mesas, pedidosActivos]);

    const hayMesasAbiertas = mesasAbiertas.length > 0;
    const motivoValido = motivoMesasAbiertas.trim().length >= 5;

    // Calcular duración del turno
    const duracionTurno = useMemo(() => {
        if (!cajaActiva?.fechaApertura) return '—';
        const diff = Date.now() - new Date(cajaActiva.fechaApertura).getTime();
        const h = Math.floor(diff / 3600000);
        const m = Math.floor((diff % 3600000) / 60000);
        return `${h}h ${String(m).padStart(2, '0')}m`;
    }, [cajaActiva]);

    const totalDesglose = useMemo(() => {
        return [...BILLETES_CIERRE, ...MONEDAS_CIERRE].reduce((acc, d) => {
            const cant = parseInt(desglose[String(d.valor)] || '0') || 0;
            return acc + cant * d.valor;
        }, 0);
    }, [desglose]);

    const ventasManualNum = parseFloat(ventasManualStr) || 0;
    const sinVentasPos  = (cajaActiva?.totalVentas || 0) === 0;
    const totalVentas  = ventasManualNum > 0 ? ventasManualNum : (cajaActiva?.totalVentas || 0);
    const montoApertura = cajaActiva?.montoApertura || 0;
    const efectivo      = ventasManualNum > 0 ? ventasManualNum : (cajaActiva ? efectivoDeCaja(cajaActiva, ventas) : 0);
    const esperado      = efectivo + montoApertura;
    const diferencia    = totalDesglose - esperado;
    const hayConteo     = totalDesglose > 0;
    const retencionSugerida = Math.max(0, totalVentas * 0.10); // 10% obligatorio sugerido

    const diferenciaColor = diferencia === 0
        ? 'emerald'
        : Math.abs(diferencia) / Math.max(esperado, 1) > 0.02
            ? 'red'
            : 'amber';

    const handleConfirm = async () => {
        if (hayMesasAbiertas && !motivoValido) return;
        setConfirmando(true);
        try {
            const notaMesas = hayMesasAbiertas
                ? `Cerrado con ${mesasAbiertas.length} mesa(s) abierta(s): ` +
                  mesasAbiertas.map(({ mesa, minutos }) => {
                      const tiempo = minutos >= 60 ? `${Math.floor(minutos / 60)}h ${minutos % 60}m` : `${minutos} min`;
                      return `Mesa ${mesa.numero}${mesa.abiertaPor ? ` (${mesa.abiertaPor})` : ''} — ${tiempo}`;
                  }).join('; ') +
                  `. Motivo: ${motivoMesasAbiertas.trim()}`
                : '';
            const notaFinal = [notaMesas, observaciones.trim()].filter(Boolean).join(' | ');
            // 2026-10-02 (AUTORIZO Gonzalo): antes se llamaba a onCerrar sin mirar el
            // resultado y se cerraba el modal SIEMPRE (y sin catch, por lo que un error
            // real dejaba el boton como muerto). Ahora: si no devuelve la caja cerrada se
            // avisa en rojo y el modal se queda abierto con el conteo ya escrito.
            const resultado = await onCerrar(totalDesglose, ventasManualNum > 0 ? ventasManualNum : undefined, notaFinal || undefined);
            if (!resultado) {
                toast.error('No se pudo cerrar la caja. NO se guardo nada — revisa que la caja siga abierta y reintenta.');
                return;
            }
            onClose();
        } catch (err: any) {
            toast.error(err?.message || 'No se pudo cerrar la caja. NO se guardo nada.');
        } finally {
            setConfirmando(false);
        }
    };

    return (
        <Dialog open={isOpen} onOpenChange={onClose}>
            <DialogContent className="max-w-2xl rounded-3xl p-0 border-none shadow-2xl bg-white dark:bg-slate-950 overflow-hidden">

                {/* ── HEADER ── */}
                <div className="text-white bg-gradient-to-br from-slate-900 to-slate-800 p-6 relative overflow-hidden">
                    <div className="absolute top-0 right-0 w-48 h-48 bg-blue-500/10 rounded-full blur-3xl -mr-24 -mt-24" />
                    <div className="absolute bottom-0 left-0 w-32 h-32 bg-purple-500/10 rounded-full blur-2xl -ml-16 -mb-16" />
                    <div className="relative z-10">
                        <div className="flex items-start justify-between">
                            <div className="flex items-center gap-4">
                                <div className="w-12 h-12 bg-white/10 backdrop-blur-md rounded-2xl flex items-center justify-center border border-white/15 shadow-lg">
                                    <Calculator className="w-6 h-6 text-white" />
                                </div>
                                <div>
                                    <h2 className="text-xl font-black text-white uppercase tracking-tight leading-none">Cierre de Turno</h2>
                                    <p className="text-white/40 text-xs font-bold uppercase tracking-widest mt-1.5">Arqueo de Caja · Dulce Placer</p>
                                </div>
                            </div>
                            <div className="flex flex-col items-end gap-1.5">
                                <div className="flex items-center gap-1.5 bg-white/10 rounded-lg px-2.5 py-1.5 border border-white/10">
                                    <User className="w-3 h-3 text-white/60" />
                                    <span className="text-[11px] font-black text-white/80 uppercase">{usuario?.nombre || cajaActiva?.usuarioId || 'Operador'}</span>
                                </div>
                                <div className="flex items-center gap-1.5 bg-white/10 rounded-lg px-2.5 py-1.5 border border-white/10">
                                    <Clock className="w-3 h-3 text-white/60" />
                                    <span className="text-[11px] font-black text-white/80">{duracionTurno} de turno</span>
                                </div>
                            </div>
                        </div>

                        {/* Caja que se abrió otro día: se cuenta como venta de ese día (2026-12-21) */}
                        {cajaActiva && diaDeLaCaja(cajaActiva) && diaDeLaCaja(cajaActiva) < hoyLocal() && (
                            <div className="mt-4 rounded-xl border border-amber-300/40 bg-amber-400/15 px-3 py-2">
                                <p className="text-[11px] font-black text-amber-200 leading-snug">
                                    Esta caja se abrió el {new Date(diaDeLaCaja(cajaActiva) + 'T12:00:00').toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'long' })}.
                                    Se guarda como venta de ese día, aunque la cierre hoy.
                                </p>
                            </div>
                        )}

                        {/* KPIs rápidos en header */}
                        <div className="grid grid-cols-1 gap-3 mt-5">
                            {[
                                { label: 'Apertura', value: formatCurrency(montoApertura), color: 'text-white/70' },
                            ].map(kpi => (
                                <div key={kpi.label} className="bg-white/5 rounded-xl p-3 border border-white/10">
                                    <p className="text-[9px] font-black text-white/40 uppercase tracking-widest mb-0.5">{kpi.label}</p>
                                    <p className={cn("text-base font-black tabular-nums leading-none", kpi.color)}>{kpi.value}</p>
                                </div>
                            ))}
                        </div>
                    </div>
                </div>

                {/* ── CUERPO ── */}
                <div className="p-6 space-y-5 max-h-[65vh] overflow-y-auto">

                    {/* Aviso de mesas abiertas — bloquea el cierre normal hasta resolver o justificar */}
                    {hayMesasAbiertas && (
                        <div className="p-4 rounded-2xl border-2 bg-red-50 dark:bg-red-900/10 border-red-200 dark:border-red-800">
                            <div className="flex items-center gap-2 mb-2">
                                <AlertTriangle className="w-4 h-4 text-red-600" />
                                <p className="text-xs font-black text-red-700 dark:text-red-400 uppercase tracking-widest">
                                    {mesasAbiertas.length} mesa{mesasAbiertas.length > 1 ? 's' : ''} sin cerrar
                                </p>
                            </div>
                            <ul className="space-y-1 mb-3">
                                {mesasAbiertas.map(({ mesa, minutos }) => (
                                    <li key={mesa.id} className="text-xs text-red-700 dark:text-red-300 font-semibold">
                                        Mesa {mesa.numero}{mesa.abiertaPor ? ` — ${mesa.abiertaPor}` : ''} · {minutos >= 60 ? `${Math.floor(minutos / 60)}h ${minutos % 60}m` : `${minutos} min`} abierta
                                    </li>
                                ))}
                            </ul>
                            <p className="text-[11px] text-red-600 dark:text-red-400 mb-2">
                                Cobra o libera estas mesas antes de cerrar. Si necesitas cerrar de todas formas, escribe el motivo:
                            </p>
                            <textarea
                                value={motivoMesasAbiertas}
                                onChange={e => setMotivoMesasAbiertas(e.target.value)}
                                placeholder="Ej: La mesa sigue con clientes, cerramos caja para el siguiente turno..."
                                rows={2}
                                className="w-full px-3 py-2 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-800 rounded-xl text-xs font-medium focus:border-red-400 focus:outline-none focus:ring-1 focus:ring-red-400/20 resize-none transition-all"
                            />
                        </div>
                    )}

                    {/* Ventas manuales — para días que esta caja no se usó por POS */}
                    <div className={cn(
                        'p-4 rounded-2xl border-2',
                        sinVentasPos ? 'bg-amber-50 dark:bg-amber-900/10 border-amber-200 dark:border-amber-800' : 'bg-slate-50 dark:bg-slate-900/30 border-slate-100 dark:border-slate-800'
                    )}>
                        <label className="flex items-center gap-2 text-[10px] font-black text-slate-500 uppercase tracking-widest mb-2">
                            <DollarSign className="w-3.5 h-3.5" />
                            {sinVentasPos ? 'No hubo ventas por POS hoy — escribe el total vendido' : 'Ventas de hoy (si no se usó POS)'}
                        </label>
                        <InputPesos
                            aria-label="Ventas de hoy"
                            className="w-full h-11 px-4 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl font-black text-base focus:border-amber-400 focus:outline-none focus:ring-1 focus:ring-amber-400/20 transition-all"
                            placeholder={cajaActiva?.totalVentas ? formatCurrency(cajaActiva.totalVentas) : '0'}
                            value={ventasManualStr}
                            onValor={n => setVentasManualStr(n > 0 ? String(n) : '')}
                        />
                        <p className="text-[10px] text-slate-400 mt-1.5">
                            {ventasManualNum > 0
                                ? 'Este total reemplaza el de POS para cuadrar el cierre y también quedará en "Ventas del Día" (Reportes).'
                                : 'Déjalo vacío si las ventas de hoy ya se registraron por POS.'}
                        </p>
                    </div>

                    {/* Tabla de denominaciones */}
                    <div>
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-3">Conteo de Efectivo</p>
                        <div className="overflow-hidden rounded-2xl border border-slate-100 dark:border-slate-800">
                            {/* Encabezado */}
                            <div className="grid grid-cols-[1fr_90px_110px] bg-slate-50 dark:bg-slate-800/60 px-4 py-2.5 border-b border-slate-200 dark:border-slate-700">
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">Denominación</span>
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-center">Cantidad</span>
                                <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest text-right">Subtotal</span>
                            </div>

                            {/* BILLETES */}
                            <div className="grid grid-cols-[1fr_90px_110px] items-center px-4 py-2 bg-gradient-to-r from-purple-50/50 to-transparent dark:from-purple-900/10 border-b border-slate-100 dark:border-slate-800">
                                <div className="flex items-center gap-2">
                                    <Banknote className="w-3.5 h-3.5 text-purple-400" />
                                    <span className="text-[10px] font-black text-purple-500 uppercase tracking-widest">Billetes</span>
                                </div>
                                <div />
                                <div className="text-right text-[10px] font-black text-purple-400 tabular-nums">
                                    {formatCurrency(BILLETES_CIERRE.reduce((acc, d) => acc + (parseInt(desglose[String(d.valor)] || '0') || 0) * d.valor, 0))}
                                </div>
                            </div>
                            {BILLETES_CIERRE.map(d => {
                                const cant   = parseInt(desglose[String(d.valor)] || '0') || 0;
                                const subtot = cant * d.valor;
                                return (
                                    <div key={d.valor} className="grid grid-cols-[1fr_90px_110px] items-center px-4 py-2.5 border-b border-slate-50 dark:border-slate-800/60 hover:bg-slate-50/60 dark:hover:bg-slate-800/20 transition-colors">
                                        <div className={cn("inline-flex items-center px-3 py-1.5 rounded-lg border font-black text-xs w-fit", d.color)}>
                                            {d.label}
                                        </div>
                                        <div className="flex justify-center">
                                            <input
                                                type="number" min="0"
                                                className="h-9 w-[66px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-center font-black text-sm focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-400/20 transition-all"
                                                placeholder="0"
                                                value={desglose[String(d.valor)] || ''}
                                                onChange={e => setDesglose(prev => ({ ...prev, [String(d.valor)]: e.target.value }))}
                                            />
                                        </div>
                                        <div className="text-right">
                                            <span className={cn("text-sm font-black tabular-nums", subtot > 0 ? "text-indigo-600 dark:text-indigo-400" : "text-slate-200 dark:text-slate-700")}>
                                                {subtot > 0 ? formatCurrency(subtot) : '—'}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}

                            {/* MONEDAS */}
                            <div className="grid grid-cols-[1fr_90px_110px] items-center px-4 py-2 bg-gradient-to-r from-slate-50/80 to-transparent dark:from-slate-800/40 border-b border-slate-100 dark:border-slate-800">
                                <div className="flex items-center gap-2">
                                    <Coins className="w-3.5 h-3.5 text-slate-400" />
                                    <span className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Monedas</span>
                                </div>
                                <div />
                                <div className="text-right text-[10px] font-black text-slate-400 tabular-nums">
                                    {formatCurrency(MONEDAS_CIERRE.reduce((acc, d) => acc + (parseInt(desglose[String(d.valor)] || '0') || 0) * d.valor, 0))}
                                </div>
                            </div>
                            {MONEDAS_CIERRE.map(d => {
                                const cant   = parseInt(desglose[String(d.valor)] || '0') || 0;
                                const subtot = cant * d.valor;
                                return (
                                    <div key={d.valor} className="grid grid-cols-[1fr_90px_110px] items-center px-4 py-2.5 border-b border-slate-50 dark:border-slate-800/60 last:border-0 hover:bg-slate-50/60 dark:hover:bg-slate-800/20 transition-colors">
                                        <div className={cn("inline-flex items-center px-3 py-1.5 rounded-lg border font-black text-xs w-fit", d.color)}>
                                            {d.label}
                                        </div>
                                        <div className="flex justify-center">
                                            <input
                                                type="number" min="0"
                                                className="h-9 w-[66px] bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-center font-black text-sm focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-400/20 transition-all"
                                                placeholder="0"
                                                value={desglose[String(d.valor)] || ''}
                                                onChange={e => setDesglose(prev => ({ ...prev, [String(d.valor)]: e.target.value }))}
                                            />
                                        </div>
                                        <div className="text-right">
                                            <span className={cn("text-sm font-black tabular-nums", subtot > 0 ? "text-indigo-600 dark:text-indigo-400" : "text-slate-200 dark:text-slate-700")}>
                                                {subtot > 0 ? formatCurrency(subtot) : '—'}
                                            </span>
                                        </div>
                                    </div>
                                );
                            })}

                            {/* Total contado */}
                            <div className="grid grid-cols-[1fr_90px_110px] items-center px-4 py-3.5 bg-indigo-50 dark:bg-indigo-900/20 border-t-2 border-indigo-200 dark:border-indigo-700">
                                <span className="text-xs font-black text-indigo-600 uppercase tracking-widest">Total Contado</span>
                                <div />
                                <div className="text-right">
                                    <span className={cn("text-xl font-black tabular-nums", hayConteo ? "text-indigo-700 dark:text-indigo-300" : "text-slate-300")}>
                                        {hayConteo ? formatCurrency(totalDesglose) : '—'}
                                    </span>
                                </div>
                            </div>
                        </div>
                    </div>

                    {/* Panel de cierre ciego */}
                    <div className="p-4 rounded-2xl border-2 transition-all bg-slate-50 dark:bg-slate-900/30 border-slate-100 dark:border-slate-800">
                        {hayConteo ? (
                            <div className="flex flex-col gap-3 py-2">
                                <div className="flex items-center gap-3 text-center justify-center">
                                    <CheckCircle className="w-5 h-5 text-indigo-500" />
                                    <p className="text-xs text-indigo-600 dark:text-indigo-400 font-bold uppercase">Monto ingresado. Listo para cerrar.</p>
                                </div>
                                <div className="p-3 bg-emerald-50 dark:bg-emerald-900/20 border border-emerald-200 dark:border-emerald-800 rounded-xl">
                                    <div className="flex items-center gap-2 mb-1">
                                        <AlertTriangle className="w-4 h-4 text-emerald-600" />
                                        <p className="text-xs font-black text-emerald-700 dark:text-emerald-400 uppercase tracking-widest">Retención de Crecimiento (10%)</p>
                                    </div>
                                    <p className="text-sm font-bold text-emerald-800 dark:text-emerald-300">
                                        Recuerda transferir <span className="font-black text-lg">{formatCurrency(retencionSugerida)}</span> al Fondo de Inversión. No te saltes este paso si quieres crecer.
                                    </p>
                                </div>
                            </div>
                        ) : (
                            <div className="flex items-center gap-3 text-center justify-center py-2">
                                <Banknote className="w-5 h-5 text-slate-300" />
                                <p className="text-xs text-slate-400 font-bold uppercase">Ingresa las cantidades para cerrar tu caja</p>
                            </div>
                        )}
                    </div>

                    {/* Observaciones */}
                    <div>
                        <label className="flex items-center gap-2 text-[10px] font-black text-slate-400 uppercase tracking-widest mb-2">
                            <FileText className="w-3.5 h-3.5" /> Observaciones del Cierre (opcional)
                        </label>
                        <textarea
                            value={observaciones}
                            onChange={e => setObservaciones(e.target.value)}
                            placeholder="Ej: Se realizó cierre anticipado por mantenimiento..."
                            rows={2}
                            className="w-full px-4 py-3 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-sm font-medium text-slate-700 dark:text-slate-300 placeholder-slate-300 focus:border-blue-400 focus:outline-none focus:ring-1 focus:ring-blue-400/20 resize-none transition-all"
                        />
                    </div>
                </div>

                {/* ── FOOTER ACCIONES ── */}
                <div className="px-6 pb-6 pt-2 space-y-3">
                    <Button
                        onClick={handleConfirm}
                        disabled={confirmando || (hayMesasAbiertas && !motivoValido)}
                        className={cn(
                            "w-full h-14 rounded-2xl text-white font-black uppercase tracking-widest text-sm shadow-lg transition-all active:scale-[0.98] border-none gap-2.5 disabled:opacity-60",
                            hayMesasAbiertas ? "bg-red-600 hover:bg-red-700" : "bg-slate-900 hover:bg-black"
                        )}
                    >
                        <Lock className="w-4 h-4" />
                        {confirmando ? 'Cerrando turno...' : hayMesasAbiertas ? 'Cerrar de todas formas' : 'Confirmar Cierre de Turno'}
                    </Button>
                    <button
                        onClick={onClose}
                        className="w-full text-xs font-black uppercase tracking-widest text-slate-300 hover:text-slate-500 transition-colors py-1"
                    >
                        Cancelar — Continuar Turno
                    </button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
