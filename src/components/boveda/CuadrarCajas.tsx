import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { conPuntos } from '@/components/ui/input-pesos';
import { toast } from 'sonner';
import type { Boveda } from '@/lib/boveda-store';
import { calcularCuadre, cuadrarCajas } from '@/lib/cuadrar-cajas';
import { formatCurrency } from '@/lib/utils';

interface Props {
    abierta: boolean;
    bovedas: Boveda[];
    usuarioNombre: string;
    onCerrar: () => void;
    onGuardado: () => void;
}

export function CuadrarCajas({ abierta, bovedas, usuarioNombre, onCerrar, onGuardado }: Props) {
    // Solo dígitos por caja; vacío = no se contó, "0" = está vacía.
    const [texto, setTexto] = useState<Record<string, string>>({});
    const contado = Object.fromEntries(
        Object.entries(texto).filter(([, t]) => t !== '').map(([id, t]) => [id, Number(t)]),
    );
    const { diferencias, falta, sobra } = calcularCuadre(bovedas, contado);

    const cerrar = () => { setTexto({}); onCerrar(); };

    const guardar = () => {
        const r = cuadrarCajas(contado, usuarioNombre);
        toast.success(`Cajas cuadradas: ${r.diferencias.length} con diferencia`);
        onGuardado();
        cerrar();
    };

    return (
        <Dialog open={abierta} onOpenChange={(v) => { if (!v) cerrar(); }}>
            <DialogContent className="max-w-md rounded-3xl max-h-[90vh] overflow-y-auto">
                <DialogHeader>
                    <DialogTitle>Cuadrar todas las cajas</DialogTitle>
                    <DialogDescription>
                        Escriba lo que hay en cada caja. La que deje vacía no cambia; si no tiene nada, escriba 0.
                    </DialogDescription>
                </DialogHeader>
                <div className="space-y-2">
                    {bovedas.map((b) => {
                        const dif = diferencias.find((d) => d.boveda.id === b.id)?.diferencia;
                        const igual = contado[b.id] !== undefined && dif === undefined;
                        return (
                            <label key={b.id} className="flex items-center gap-3 rounded-xl border border-slate-200 dark:border-slate-700 p-3">
                                <span className="flex-1 min-w-0">
                                    <span className="block text-sm font-black truncate text-foreground">{b.nombre}</span>
                                    <span className="block text-[11px] text-slate-500">Sistema: {formatCurrency(b.saldo)}</span>
                                    {dif !== undefined && (
                                        <span className={`block text-[11px] font-black ${dif < 0 ? 'text-rose-600' : 'text-amber-600'}`}>
                                            {dif < 0 ? 'Faltan' : 'Sobran'} {formatCurrency(Math.abs(dif))}
                                        </span>
                                    )}
                                    {igual && <span className="block text-[11px] font-black text-emerald-600">Cuadra</span>}
                                </span>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    autoComplete="off"
                                    aria-label={`Lo que hay en ${b.nombre}`}
                                    placeholder="Hay…"
                                    className="w-32 h-11 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 text-right font-black text-foreground"
                                    value={conPuntos(texto[b.id] ?? '')}
                                    onChange={(e) => setTexto((p) => ({ ...p, [b.id]: e.target.value.replace(/\D/g, '') }))}
                                />
                            </label>
                        );
                    })}
                </div>
                <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-sm font-black space-y-1 text-foreground">
                    <p>Salidas sin anotar: {formatCurrency(falta)}</p>
                    <p>Sobrante: {formatCurrency(sobra)}</p>
                </div>
                <Button onClick={guardar} disabled={!diferencias.length} className="w-full h-12 rounded-xl font-black uppercase">
                    {diferencias.length ? `Guardar cuadre (${diferencias.length})` : 'No hay diferencias'}
                </Button>
            </DialogContent>
        </Dialog>
    );
}
