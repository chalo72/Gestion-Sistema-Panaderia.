import { useState } from 'react';
import { toast } from 'sonner';
import { Trash2 } from 'lucide-react';
import { generateUUID } from '@/lib/safe-utils';
import { diferenciaReemplazo, type DiaReemplazo } from '@/lib/dias-reemplazo';

const DIA_CORTO = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb'];
const etiquetaFecha = (f: string) => {
  const d = new Date(f + 'T00:00:00');
  return `${DIA_CORTO[d.getDay()]} ${d.getDate()}`;
};

/**
 * Días en que la persona hizo otro cargo (ej. el ayudante hizo de panadero) — 2026-12-01.
 * El valor de ese día REEMPLAZA su día normal; a la quincena entra solo la diferencia.
 */
export function DiasReemplazo({
  trabajadorId, inicio, fin, hoy, valorDiaNormal, reemplazos, onGuardar, formatCurrency, soloLectura = false,
}: {
  trabajadorId: string;
  inicio: string;
  fin: string;
  hoy: string;
  valorDiaNormal: number;
  /** Los de esta persona en esta quincena */
  reemplazos: DiaReemplazo[];
  onGuardar: (cambio: { agregar?: DiaReemplazo; quitarId?: string }) => void;
  formatCurrency: (n: number) => string;
  soloLectura?: boolean;
}) {
  const fechaInicial = hoy < inicio ? inicio : hoy > fin ? fin : hoy;
  const [abierto, setAbierto] = useState(false);
  const [fecha, setFecha] = useState(fechaInicial);
  const [valor, setValor] = useState('');
  const [motivo, setMotivo] = useState('Hizo de panadero');

  const valorNum = Number(String(valor).replace(/\D/g, '')) || 0;
  const guardar = () => {
    if (!fecha || fecha < inicio || fecha > fin) { toast.error('La fecha tiene que ser de esta quincena'); return; }
    if (!(valorNum > 0)) { toast.error('Escribe cuánto se le paga ese día'); return; }
    onGuardar({ agregar: { id: generateUUID(), trabajadorId, fecha, valorDia: valorNum, motivo: motivo.trim() || 'Reemplazo', creado: new Date().toISOString() } });
    toast.success(`Anotado: ${etiquetaFecha(fecha)} a ${formatCurrency(valorNum)}`);
    setValor(''); setAbierto(false);
  };

  return (
    <div className="space-y-2 rounded-lg border border-emerald-200 dark:border-emerald-800 p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-300">
          Días con otro cargo (ej. hizo de panadero)
          <span className="block text-[10px] font-normal text-gray-500 dark:text-gray-400">
            El valor de ese día reemplaza su día normal ({formatCurrency(valorDiaNormal)}). Solo se suma la diferencia.
          </span>
        </span>
        {!soloLectura && !abierto && (
          <button type="button" onClick={() => { setFecha(fechaInicial); setAbierto(true); }}
            className="shrink-0 h-8 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black">+ Anotar día</button>
        )}
      </div>

      {reemplazos.length > 0 && (
        <ul className="space-y-1">
          {reemplazos.map(r => {
            const dif = diferenciaReemplazo(r.valorDia, valorDiaNormal);
            return (
              <li key={r.id} className="flex items-center justify-between gap-2 text-xs rounded-md bg-emerald-50 dark:bg-emerald-900/20 px-2 py-1">
                <span className="text-gray-800 dark:text-gray-100">
                  <b>{etiquetaFecha(r.fecha)}</b> · {r.motivo} · día a <b>{formatCurrency(r.valorDia)}</b>
                </span>
                <span className="flex items-center gap-2 shrink-0">
                  <b className="text-emerald-700 dark:text-emerald-300">+{formatCurrency(dif)}</b>
                  {!soloLectura && (
                    <button type="button" aria-label="Quitar este día" onClick={() => onGuardar({ quitarId: r.id })}
                      className="p-1 rounded text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-900/30"><Trash2 className="w-3.5 h-3.5" /></button>
                  )}
                </span>
              </li>
            );
          })}
        </ul>
      )}

      {abierto && !soloLectura && (
        <div className="grid grid-cols-2 gap-2">
          <label className="text-[11px] font-semibold text-gray-600 dark:text-gray-300">Día
            <input type="date" value={fecha} min={inicio} max={fin} onChange={e => setFecha(e.target.value)}
              className="mt-0.5 w-full h-9 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 text-sm" />
          </label>
          <label className="text-[11px] font-semibold text-gray-600 dark:text-gray-300">Se le paga ese día
            <input type="text" inputMode="numeric" value={valor} placeholder="35000" onChange={e => setValor(e.target.value.replace(/\D/g, ''))}
              className="mt-0.5 w-full h-9 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 text-sm text-right" />
          </label>
          <label className="col-span-2 text-[11px] font-semibold text-gray-600 dark:text-gray-300">Motivo
            <input type="text" value={motivo} onChange={e => setMotivo(e.target.value)}
              className="mt-0.5 w-full h-9 rounded-lg border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2 text-sm" />
          </label>
          {valorNum > 0 && (
            <p className="col-span-2 text-xs text-gray-700 dark:text-gray-200">
              Ese día se le paga {formatCurrency(valorNum)} en vez de {formatCurrency(valorDiaNormal)}: se suman <b>{formatCurrency(diferenciaReemplazo(valorNum, valorDiaNormal))}</b>.
            </p>
          )}
          <button type="button" onClick={() => setAbierto(false)} className="h-9 rounded-lg border border-gray-300 dark:border-gray-700 text-sm font-semibold">Cancelar</button>
          <button type="button" onClick={guardar} className="h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-black">Guardar día</button>
        </div>
      )}
    </div>
  );
}
