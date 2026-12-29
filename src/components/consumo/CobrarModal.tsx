import { useEffect, useState } from 'react';
import { Loader2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { cn } from '@/lib/utils';
import type { MetodoPago } from '@/types';
import { METODOS_COBRO, montoCobrable } from '@/lib/cobro-consumo';

/**
 * Cobrar un consumo o préstamo (2026-12-12): "Pagó todo" o "Abono", y cómo pagó.
 * Pesos enteros como en Caja: en el celular "20.000" se lee bien.
 */
interface CobrarModalProps {
  abierto: boolean;
  nombre: string;
  /** Qué se cobra, para que quede claro (ej. "Préstamo para el gas"). */
  detalle?: string;
  debe: number;
  /** Sin abono: para pagar de una vez lo de varias personas. */
  soloTodo?: boolean;
  formatCurrency: (n: number) => string;
  onCerrar: () => void;
  onCobrar: (monto: number, metodo: MetodoPago) => Promise<void>;
}

const soloDigitos = (s: string) => s.replace(/\D/g, '');
const conMiles = (d: string) => d.replace(/\B(?=(\d{3})+(?!\d))/g, '.');

export function CobrarModal({ abierto, nombre, detalle, debe, soloTodo, formatCurrency, onCerrar, onCobrar }: CobrarModalProps) {
  const [modo, setModo] = useState<'todo' | 'abono'>('todo');
  const [abono, setAbono] = useState('');
  const [metodo, setMetodo] = useState<MetodoPago>('efectivo');
  const [guardando, setGuardando] = useState(false);

  useEffect(() => {
    if (abierto) { setModo('todo'); setAbono(''); setMetodo('efectivo'); }
  }, [abierto]);

  const pedido = modo === 'todo' ? debe : parseInt(abono, 10) || 0;
  const monto = montoCobrable(pedido, debe);
  const sePasa = modo === 'abono' && pedido > debe;
  const falta = monto === null ? 'Escriba cuánto abonó' : '';
  const queda = monto === null ? debe : Math.max(0, debe - monto);

  const confirmar = async () => {
    if (monto === null || guardando) return;
    setGuardando(true);
    try {
      await onCobrar(monto, metodo);
      onCerrar();
    } finally {
      setGuardando(false);
    }
  };

  const opcion = (activo: boolean) => cn(
    'flex-1 h-12 rounded-xl border-2 text-sm font-black transition-all',
    activo
      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200'
      : 'border-slate-200 bg-white text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200',
  );

  return (
    <Dialog open={abierto} onOpenChange={o => { if (!o) onCerrar(); }}>
      <DialogContent className="max-w-md rounded-2xl p-0 overflow-hidden border-none shadow-2xl bg-white dark:bg-slate-900">
        <div className="p-5 bg-emerald-600 text-white relative">
          <DialogTitle className="text-lg font-black">Cobrar a {nombre}</DialogTitle>
          <DialogDescription className="text-white/90 font-bold text-sm">
            Debe {formatCurrency(debe)}{detalle ? ` · ${detalle}` : ''}
          </DialogDescription>
          <button type="button" onClick={onCerrar} aria-label="Cerrar" className="absolute right-3 top-3 p-2 text-white/80 hover:text-white">
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          <div className="flex gap-2">
            <button type="button" className={opcion(modo === 'todo')} onClick={() => setModo('todo')}>
              Pagó todo<br /><span className="font-bold text-xs">{formatCurrency(debe)}</span>
            </button>
            {!soloTodo && (
              <button type="button" className={opcion(modo === 'abono')} onClick={() => setModo('abono')}>
                Abono<br /><span className="font-bold text-xs">pagó una parte</span>
              </button>
            )}
          </div>

          {modo === 'abono' && (
            <div className="space-y-1">
              <label htmlFor="monto-abono" className="text-xs font-black uppercase tracking-wide text-slate-600 dark:text-slate-300">¿Cuánto abonó?</label>
              <input
                id="monto-abono"
                type="text"
                inputMode="numeric"
                autoFocus
                value={conMiles(abono)}
                onChange={e => setAbono(soloDigitos(e.target.value))}
                placeholder="0"
                className="w-full h-12 px-3 text-xl font-black rounded-xl border-2 border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 outline-none focus:border-emerald-500 tabular-nums"
              />
              {sePasa && <p className="text-xs font-bold text-amber-700 dark:text-amber-300">Es más de lo que debe: se cobra solo {formatCurrency(debe)}.</p>}
            </div>
          )}

          <div className="space-y-1">
            <p className="text-xs font-black uppercase tracking-wide text-slate-600 dark:text-slate-300">¿Cómo pagó?</p>
            <div className="grid grid-cols-2 gap-2">
              {METODOS_COBRO.map(m => (
                <button key={m.valor} type="button" onClick={() => setMetodo(m.valor)}
                  className={cn('h-10 rounded-xl border-2 text-sm font-bold',
                    metodo === m.valor
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-900/30 dark:text-emerald-200'
                      : 'border-slate-200 text-slate-700 dark:border-slate-700 dark:text-slate-200')}>
                  {m.etiqueta}
                </button>
              ))}
            </div>
          </div>

          <p className="text-sm font-bold text-slate-700 dark:text-slate-200" role="status">
            {falta || (queda > 0 ? `Después de este pago queda debiendo ${formatCurrency(queda)}` : 'Queda a paz y salvo')}
          </p>

          <div className="flex gap-3">
            <Button variant="outline" className="flex-1 h-11 rounded-xl font-black" onClick={onCerrar}>Cancelar</Button>
            <Button disabled={monto === null || guardando} onClick={confirmar}
              className="flex-[2] h-11 rounded-xl font-black bg-emerald-600 hover:bg-emerald-700 text-white">
              {guardando ? <Loader2 className="w-4 h-4 animate-spin" /> : `Registrar pago${monto !== null ? ` ${formatCurrency(monto)}` : ''}`}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
