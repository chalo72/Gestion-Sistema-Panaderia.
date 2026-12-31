import { useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { InputPesos } from '@/components/ui/input-pesos';
import { toast } from 'sonner';
import { db } from '@/lib/database';
import type { Boveda } from '@/lib/boveda-store';
import { cajasQuePrestan, pagarDesdeCaja } from '@/lib/pagar-desde-caja';
import { formatCurrency } from '@/lib/utils';
import { pagoParecido } from '@/lib/capital-funcionar';
import { hoyLocal } from '@/lib/fecha-local';
import type { Gasto, GastoCategoria } from '@/types';

// Nómina no está: se paga en el módulo Nómina, que ya la descuenta y la anota.
const CATEGORIAS: GastoCategoria[] = ['Materia Prima', 'Productos', 'Servicios', 'Arriendo', 'Mantenimiento', 'Familia', 'Otros'];
const CASILLA =
    'w-full h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-sm font-bold text-foreground';

interface Props {
    /** Caja escogida; null = ventana cerrada, '' = sin escoger. */
    cajaId: string | null;
    bovedas: Boveda[];
    usuarioId: string;
    usuarioNombre: string;
    onCerrar: () => void;
    onPagado: () => void;
}

export function PagarDesdeCaja({ cajaId, bovedas, usuarioId, usuarioNombre, onCerrar, onPagado }: Props) {
    const [caja, setCaja] = useState('');
    const [monto, setMonto] = useState(0);
    const [concepto, setConcepto] = useState('');
    const [categoria, setCategoria] = useState<GastoCategoria>('Materia Prima');
    const [proveedorId, setProveedorId] = useState('');
    const [prestaId, setPrestaId] = useState('');
    const [proveedores, setProveedores] = useState<{ id: string; nombre: string }[]>([]);
    const [guardando, setGuardando] = useState(false);
    const [gastos, setGastos] = useState<Gasto[]>([]);
    const abierta = cajaId !== null;

    useEffect(() => {
        if (cajaId === null) return;
        setCaja(cajaId);
        setMonto(0);
        setConcepto('');
        setProveedorId('');
        setPrestaId('');
        db.getAllGastos().then((l) => setGastos(l as Gasto[])).catch(() => setGastos([]));
        db.getAllProveedores()
            .then((l) => setProveedores((l as { id: string; nombre: string }[]).slice().sort((a, b) => String(a.nombre).localeCompare(String(b.nombre)))))
            .catch(() => setProveedores([]));
    }, [cajaId]);

    const pagadora = bovedas.find((b) => b.id === caja);
    const faltante = pagadora ? Math.max(0, monto - pagadora.saldo) : 0;
    const prestan = faltante > 0 ? cajasQuePrestan(bovedas, caja, faltante) : [];
    const nombreProveedor = proveedores.find((p) => p.id === proveedorId)?.nombre;
    const conceptoFinal = concepto.trim() || (nombreProveedor ? `Pago a ${nombreProveedor}` : '');

    const repetido = pagoParecido(gastos, proveedorId, monto, hoyLocal());

    const pagar = async () => {
        if (guardando) return;
        setGuardando(true);
        try {
            const { prestado } = await pagarDesdeCaja({
                bovedaId: caja, monto, concepto: conceptoFinal, categoria, proveedorId, prestaId,
                usuarioId, usuarioNombre,
            });
            toast.success(
                `Pagado ${formatCurrency(monto)} desde ${pagadora?.nombre}` +
                (prestado ? ` (${formatCurrency(prestado)} completado con otra caja)` : ''),
            );
            onPagado();
            onCerrar();
        } catch (e) {
            toast.error(e instanceof Error ? e.message : 'No se pudo guardar el pago');
        } finally {
            setGuardando(false);
        }
    };

    return (
        <Dialog open={abierta} onOpenChange={(v) => { if (!v) onCerrar(); }}>
            <DialogContent className="max-w-md rounded-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Pagar desde una caja</DialogTitle>
                    <DialogDescription>Se anota el gasto y se descuenta de la caja. La nómina se paga en Nómina.</DialogDescription>
                </DialogHeader>
                <div className="space-y-3">
                    <label className="block space-y-1 text-xs font-black uppercase">
                        ¿De qué caja?
                        <select className={CASILLA} value={caja} onChange={(e) => { setCaja(e.target.value); setPrestaId(''); }}>
                            <option value="">Escoja la caja</option>
                            {bovedas.map((b) => (
                                <option key={b.id} value={b.id}>{b.nombre} — {formatCurrency(b.saldo)}</option>
                            ))}
                        </select>
                    </label>
                    <label className="block space-y-1 text-xs font-black uppercase">
                        Proveedor (si aplica)
                        <select className={CASILLA} value={proveedorId} onChange={(e) => setProveedorId(e.target.value)}>
                            <option value="">Sin proveedor</option>
                            {proveedores.map((p) => <option key={p.id} value={p.id}>{p.nombre}</option>)}
                        </select>
                    </label>
                    <label className="block space-y-1 text-xs font-black uppercase">
                        ¿Cuánto?
                        <InputPesos className={CASILLA} value={monto} onValor={setMonto} placeholder="0" />
                    </label>
                    <label className="block space-y-1 text-xs font-black uppercase">
                        ¿Qué está pagando?
                        <input
                            className={CASILLA}
                            value={concepto}
                            onChange={(e) => setConcepto(e.target.value)}
                            placeholder={nombreProveedor ? `Pago a ${nombreProveedor}` : 'Ej: gaseosa, harina'}
                        />
                    </label>
                    <label className="block space-y-1 text-xs font-black uppercase">
                        Tipo de gasto
                        <select className={CASILLA} value={categoria} onChange={(e) => setCategoria(e.target.value as GastoCategoria)}>
                            {CATEGORIAS.map((c) => <option key={c} value={c}>{c}</option>)}
                        </select>
                    </label>
                    {faltante > 0 && (
                        <label className="block space-y-1 text-xs font-black uppercase text-amber-700 dark:text-amber-400">
                            Faltan {formatCurrency(faltante)}. ¿Qué caja completa?
                            <select className={CASILLA} value={prestaId} onChange={(e) => setPrestaId(e.target.value)}>
                                <option value="">{prestan.length ? 'Escoja la caja' : 'Ninguna caja alcanza'}</option>
                                {prestan.map((b) => (
                                    <option key={b.id} value={b.id}>{b.nombre} — {formatCurrency(b.saldo)}</option>
                                ))}
                            </select>
                        </label>
                    )}
                    {repetido && (
                        <p role="alert" className="rounded-xl bg-amber-100 dark:bg-amber-900/40 p-3 text-sm font-bold text-amber-800 dark:text-amber-300">
                            Ojo: ya está anotado {formatCurrency(repetido.monto)} el {repetido.fecha.slice(0, 10)} («{repetido.descripcion}»).
                            Si es el mismo pago, no lo anote otra vez.
                        </p>
                    )}
                    <Button onClick={pagar} disabled={guardando} className="w-full h-12 rounded-xl font-black uppercase">
                        {guardando ? 'Guardando…' : repetido ? 'Pagar de todas formas' : 'Pagar'}
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}
