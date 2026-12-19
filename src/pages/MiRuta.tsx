import { useEffect, useMemo, useRef, useState } from 'react';
import { Truck, MapPin, Minus, Plus, Banknote, Package, ChevronUp, AlertTriangle } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { cn } from '@/lib/utils';
import { useAuth } from '@/contexts/AuthContext';
import { dbNube } from '@/lib/nube-kv';
import { VentasCasaEnCasa } from '@/components/mayoristas/DespachoExtras';
import {
  cargarDespachosLocal, cargarDesdeNube, guardarDespachos, mezclarPorId, fechaLocal, SIN_PUEBLO,
  type Despacho, type MetodoCobro, type MotivoRecogida,
} from '@/lib/rutas-reparto';
import {
  despachosDelUsuario, vistaRepartidor, actualizarLinea, actualizarParada, aplicarCobro,
  type ParadaVista,
} from '@/lib/mi-ruta';

/**
 * «Mi ruta»: pantalla del repartidor en el celular (2026-12-18, pedido de Gonzalo).
 * Anota tienda por tienda lo que deja, lo que le devuelven y lo que le pagan.
 * No muestra costos, ganancia ni comisión: solo cantidades, precio a la tienda y lo cobrado.
 */

const MOTIVOS: { id: MotivoRecogida; label: string }[] = [
  { id: 'sobrante', label: 'Sobrante (vuelve al stock)' },
  { id: 'cambio', label: 'Cambio (se repone)' },
  { id: 'danado', label: 'Dañado / vencido' },
];

const METODOS: { id: MetodoCobro; label: string }[] = [
  { id: 'efectivo', label: 'Efectivo' },
  { id: 'nequi', label: 'Nequi' },
  { id: 'transferencia', label: 'Transferencia' },
];

const ESTADO: Record<Despacho['estado'], { label: string; cls: string }> = {
  cargado: { label: 'Cargado', cls: 'bg-slate-200 text-slate-900' },
  en_ruta: { label: 'En ruta', cls: 'bg-indigo-100 text-indigo-900' },
  liquidado: { label: 'Cerrado', cls: 'bg-emerald-100 text-emerald-900' },
};

const campo = 'h-11 rounded-xl border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 text-base font-bold text-slate-900 dark:text-slate-100 outline-none focus:border-indigo-500 [color-scheme:light] dark:[color-scheme:dark]';

/** Pone la hora del cambio (para que gane lo más nuevo al mezclar con la nube). */
const sellar = (d: Despacho): Despacho => ({ ...d, actualizadoEn: Date.now() });

const soloEntero = (v: string): number => {
  const x = parseInt(v.replace(/[^\d]/g, ''), 10);
  return Number.isFinite(x) && x > 0 ? x : 0;
};

function Contador({ etiqueta, valor, max, bloqueado, onCambiar, nombrePan }: {
  etiqueta: string; valor: number; max?: number; bloqueado: boolean; onCambiar: (v: number) => void; nombrePan: string;
}) {
  const tope = max ?? Infinity;
  return (
    <div className="flex flex-col items-center gap-1">
      <span className="text-xs font-black uppercase text-slate-700 dark:text-slate-200">{etiqueta}</span>
      <div className="flex items-center gap-1">
        <button type="button" disabled={bloqueado || valor <= 0} onClick={() => onCambiar(valor - 1)}
          aria-label={`${etiqueta} ${nombrePan}: uno menos`}
          className="h-11 w-11 rounded-xl border-2 border-slate-300 bg-white text-slate-900 flex items-center justify-center active:scale-95 disabled:opacity-40 dark:bg-slate-900 dark:text-white dark:border-slate-600">
          <Minus className="w-5 h-5" />
        </button>
        <input type="text" inputMode="numeric" disabled={bloqueado} aria-label={`${etiqueta} ${nombrePan}`}
          className={cn(campo, 'w-14 px-1 text-center text-lg tabular-nums')}
          value={valor ? String(valor) : ''} placeholder="0"
          onChange={e => onCambiar(Math.min(tope, soloEntero(e.target.value)))} />
        <button type="button" disabled={bloqueado || valor >= tope} onClick={() => onCambiar(valor + 1)}
          aria-label={`${etiqueta} ${nombrePan}: uno más`}
          className="h-11 w-11 rounded-xl bg-indigo-600 text-white flex items-center justify-center active:scale-95 disabled:opacity-40">
          <Plus className="w-5 h-5" />
        </button>
      </div>
    </div>
  );
}

export default function MiRuta({ formatCurrency }: { formatCurrency: (v: number) => string }) {
  const { usuario, role } = useAuth();
  const esJefe = role === 'ADMIN' || role === 'GERENTE';

  // Se muestra de una vez lo guardado en este aparato; la nube se mezcla cuando responda.
  const [despachos, setDespachos] = useState<Despacho[]>(() => cargarDespachosLocal());
  const [buscandoNube, setBuscandoNube] = useState(true);
  const despachosRef = useRef<Despacho[]>(despachos);
  const [sucio, setSucio] = useState(false);
  const sucioRef = useRef(false);
  // Las refs se sincronizan después de pintar (no durante el render)
  useEffect(() => { despachosRef.current = despachos; sucioRef.current = sucio; });

  useEffect(() => {
    let vivo = true;
    cargarDesdeNube(dbNube)
      .then(r => { if (vivo) setDespachos(prev => mezclarPorId(prev, r.despachos)); })
      .catch(() => { /* sin nube: queda lo de este aparato */ })
      .finally(() => { if (vivo) setBuscandoNube(false); });
    return () => { vivo = false; };
  }, []);

  // Autoguardado (el repartidor puede perder señal): local siempre, la nube cuando se pueda.
  useEffect(() => {
    if (!sucio) return;
    const t = setTimeout(() => { guardarDespachos(dbNube, despachosRef.current); setSucio(false); }, 700);
    return () => clearTimeout(t);
  }, [despachos, sucio]);
  useEffect(() => () => { if (sucioRef.current) guardarDespachos(dbNube, despachosRef.current); }, []);

  const cambiar = (nuevo: Despacho) => {
    const sellado = sellar(nuevo);
    const lista = despachosRef.current.map(x => (x.id === sellado.id ? sellado : x));
    despachosRef.current = lista;
    setDespachos(lista);
    setSucio(true);
  };

  const hoy = fechaLocal();
  const lista = useMemo(
    () => despachosDelUsuario(despachos, usuario?.nombre || '', esJefe, hoy),
    [despachos, usuario?.nombre, esJefe, hoy],
  );
  const [selId, setSelId] = useState<string | null>(null);
  const d = lista.find(x => x.id === selId) || lista[0] || null;
  const v = useMemo(() => (d ? vistaRepartidor(d) : null), [d]);

  const [abierta, setAbierta] = useState<string | null>(null);
  const [modoParte, setModoParte] = useState<Record<string, boolean>>({});

  if (!d || !v) {
    return (
      <div className="p-4 max-w-xl mx-auto">
        <Card className="rounded-3xl border-2 border-dashed border-slate-300 bg-white dark:bg-slate-900">
          <CardContent className="p-6 text-center space-y-3">
            <Truck className="w-10 h-10 mx-auto text-indigo-600" />
            <p className="text-lg font-black text-slate-900 dark:text-white">No tienes ruta asignada hoy.</p>
            <p className="text-base font-bold text-slate-700 dark:text-slate-200">Pídele al administrador que cree tu despacho.</p>
            {buscandoNube && <p className="text-sm font-bold text-slate-600 dark:text-slate-300">Buscando en la nube…</p>}
          </CardContent>
        </Card>
      </div>
    );
  }

  const bloqueado = v.soloLectura;
  // Siempre sobre lo último guardado en memoria (dos toques seguidos no se pisan)
  const actual = (): Despacho => despachosRef.current.find(x => x.id === d.id) || d;
  const cambiarParada = (clienteId: string, fn: Parameters<typeof actualizarParada>[2]) => cambiar(actualizarParada(actual(), clienteId, fn));

  const tarjeta = (p: ParadaVista) => {
    const abre = abierta === p.clienteId;
    const verParte = p.tipoCobro === 'parte' || !!modoParte[p.clienteId];
    return (
      <div key={p.clienteId} className={cn('rounded-2xl border-2 bg-white dark:bg-slate-900',
        p.visitada ? 'border-emerald-400' : 'border-slate-300 dark:border-slate-600')}>
        <button type="button" onClick={() => setAbierta(abre ? null : p.clienteId)}
          className="w-full min-h-[56px] flex items-center justify-between gap-2 px-3 py-2 text-left">
          <span className="min-w-0">
            <span className="block text-base font-black text-slate-900 dark:text-white truncate">{p.clienteNombre}</span>
            <span className="block text-sm font-bold text-slate-700 dark:text-slate-300">
              {p.hora ? `${p.hora} · ` : ''}{p.panesVendidos !== 0 ? `${p.panesVendidos} panes · ${formatCurrency(p.neto)}` : 'Sin anotar'}
            </span>
          </span>
          <span className="flex items-center gap-2 shrink-0">
            {p.visitada
              ? <span className="text-xs font-black px-2 py-1 rounded-full bg-emerald-100 text-emerald-900">✓ Visitada</span>
              : <span className="text-xs font-black px-2 py-1 rounded-full bg-amber-100 text-amber-900">Pendiente</span>}
            {abre
              ? <ChevronUp className="w-5 h-5 text-slate-700" />
              : <span className="h-11 px-4 rounded-xl bg-indigo-600 text-white text-sm font-black flex items-center">{bloqueado ? 'Ver' : 'Anotar'}</span>}
          </span>
        </button>

        {abre && (
          <div className="px-3 pb-4 space-y-3 border-t border-slate-200 dark:border-slate-700 pt-3">
            {p.lineas.length === 0 && (
              <p className="text-base font-bold text-slate-800 dark:text-slate-100">Este despacho no tiene pan cargado. Avísale al administrador.</p>
            )}
            {p.lineas.map(l => (
              <div key={l.productoId} className="rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 p-3 space-y-2">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-base font-black text-slate-900 dark:text-white">{l.nombre}</p>
                  <p className="text-sm font-bold text-slate-700 dark:text-slate-300 shrink-0">En el carro: <b className="text-slate-900 dark:text-white">{l.enCarro}</b></p>
                </div>
                <p className="text-sm font-bold text-slate-700 dark:text-slate-300">A la tienda: {formatCurrency(l.precioUnit)} c/u</p>
                <div className="grid grid-cols-2 gap-2">
                  <Contador etiqueta="Le dejé" nombrePan={l.nombre} valor={l.dejado} max={l.maxDejado} bloqueado={bloqueado}
                    onCambiar={n => cambiar(actualizarLinea(actual(), p.clienteId, l.productoId, { dejado: n }))} />
                  <Contador etiqueta="Me devolvió" nombrePan={l.nombre} valor={l.recogido} bloqueado={bloqueado}
                    onCambiar={n => cambiar(actualizarLinea(actual(), p.clienteId, l.productoId, { recogido: n }))} />
                </div>
                {l.recogido > 0 && (
                  <label className="block text-sm font-bold text-slate-800 dark:text-slate-100">¿Por qué lo devolvió?
                    <select disabled={bloqueado} className={cn(campo, 'w-full mt-1')} value={l.motivo}
                      onChange={e => cambiar(actualizarLinea(actual(), p.clienteId, l.productoId, { motivo: e.target.value as MotivoRecogida }))}>
                      {MOTIVOS.map(m => <option key={m.id} value={m.id}>{m.label}</option>)}
                    </select>
                  </label>
                )}
              </div>
            ))}

            <div className="rounded-xl bg-indigo-50 dark:bg-indigo-950/40 border border-indigo-200 dark:border-indigo-800 p-3">
              <p className="text-base font-black text-slate-900 dark:text-white">
                Vendido a esta tienda: {p.panesVendidos} panes · {formatCurrency(p.neto)}
              </p>
            </div>

            <div className="space-y-2">
              <p className="text-base font-black text-slate-900 dark:text-white">¿Cuánto pagó?</p>
              <div className="grid grid-cols-3 gap-2">
                {([['todo', 'Pagó todo'], ['parte', 'Pagó una parte'], ['fiado', 'Quedó fiado']] as const).map(([t, txt]) => {
                  const activo = t === 'parte' ? verParte : p.tipoCobro === t && !modoParte[p.clienteId];
                  return (
                    <button key={t} type="button" disabled={bloqueado}
                      onClick={() => {
                        setModoParte(m => ({ ...m, [p.clienteId]: t === 'parte' }));
                        if (t !== 'parte') cambiarParada(p.clienteId, x => aplicarCobro(x, t));
                      }}
                      className={cn('min-h-[48px] rounded-xl border-2 px-1 text-sm font-black leading-tight disabled:opacity-50',
                        activo ? 'bg-indigo-600 border-indigo-600 text-white' : 'bg-white border-slate-300 text-slate-900 dark:bg-slate-900 dark:text-white dark:border-slate-600')}>
                      {txt}
                    </button>
                  );
                })}
              </div>
              {verParte && (
                <label className="block text-sm font-bold text-slate-800 dark:text-slate-100">¿Cuánto le pagó?
                  <input type="text" inputMode="numeric" disabled={bloqueado} className={cn(campo, 'w-full mt-1')} placeholder="Ej: 5000"
                    value={p.cobrado ? String(p.cobrado) : ''}
                    onChange={e => cambiarParada(p.clienteId, x => aplicarCobro(x, 'parte', soloEntero(e.target.value)))} />
                </label>
              )}
              <div className="flex gap-2 flex-wrap" role="group" aria-label="Cómo pagó">
                {METODOS.map(m => (
                  <button key={m.id} type="button" disabled={bloqueado}
                    onClick={() => cambiarParada(p.clienteId, x => ({ ...x, metodoCobro: m.id }))}
                    className={cn('h-11 px-4 rounded-full border-2 text-sm font-black disabled:opacity-50',
                      p.metodoCobro === m.id ? 'bg-slate-900 border-slate-900 text-white dark:bg-white dark:text-slate-900' : 'bg-white border-slate-300 text-slate-800 dark:bg-slate-900 dark:text-slate-100 dark:border-slate-600')}>
                    {m.label}
                  </button>
                ))}
              </div>
              <p className="text-base font-bold text-slate-800 dark:text-slate-100">Cobrado: {formatCurrency(p.cobrado)}</p>
              {p.debe > 0 && (
                <p className="text-base font-black text-rose-800 bg-rose-50 border border-rose-300 rounded-xl px-3 py-2 dark:bg-rose-950/40 dark:text-rose-100 dark:border-rose-800">
                  Queda debiendo {formatCurrency(p.debe)}
                </p>
              )}
            </div>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="max-w-xl mx-auto p-3 sm:p-4 space-y-3 pb-4">
      {esJefe && lista.length > 1 && (
        <label className="block text-sm font-black text-slate-800 dark:text-slate-100">Ver la ruta de
          <select className={cn(campo, 'w-full mt-1')} value={d.id} onChange={e => { setSelId(e.target.value); setAbierta(null); }}>
            {lista.map(x => <option key={x.id} value={x.id}>{x.rutaNombre} · {x.vendedor} · {x.fecha}</option>)}
          </select>
        </label>
      )}

      <Card className="rounded-3xl border-2 border-indigo-300 bg-white dark:bg-slate-900">
        <CardContent className="p-4 space-y-2">
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <h1 className="text-xl font-black text-slate-900 dark:text-white flex items-center gap-2">
              <Truck className="w-6 h-6 text-indigo-600" /> {v.rutaNombre}
            </h1>
            <span className={cn('text-xs font-black px-2.5 py-1 rounded-full', ESTADO[v.estado].cls)}>{ESTADO[v.estado].label}</span>
          </div>
          <p className="text-base font-bold text-slate-700 dark:text-slate-300">{v.fecha} · {v.vendedor}</p>
          <p className="text-lg font-black text-slate-900 dark:text-white">{v.visitadas} de {v.totalTiendas} tiendas visitadas</p>
          {v.estado === 'cargado' && (
            <p className="text-sm font-bold text-amber-900 bg-amber-50 border border-amber-300 rounded-xl px-3 py-2 flex items-start gap-2 dark:bg-amber-950/40 dark:text-amber-100 dark:border-amber-800">
              <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" /> El administrador aún no marcó la salida. Igual puedes ir anotando.
            </p>
          )}
          {bloqueado && (
            <p className="text-sm font-bold text-emerald-900 bg-emerald-50 border border-emerald-300 rounded-xl px-3 py-2 dark:bg-emerald-950/40 dark:text-emerald-100">
              Esta ruta ya se cerró. Solo puedes mirarla.
            </p>
          )}
        </CardContent>
      </Card>

      {v.totalTiendas === 0 && (
        <p className="text-base font-bold text-slate-800 dark:text-slate-100">Esta ruta no tiene tiendas. Avísale al administrador.</p>
      )}
      {v.grupos.map(g => (
        <section key={g.pueblo} className="space-y-2">
          {(v.grupos.length > 1 || g.pueblo !== SIN_PUEBLO) && (
            <h2 className="pt-1 text-sm font-black uppercase tracking-wide text-indigo-900 dark:text-indigo-200 flex items-center gap-1">
              <MapPin className="w-4 h-4" /> {g.pueblo}
              <span className="normal-case font-bold text-slate-700 dark:text-slate-300">· {g.paradas.filter(x => x.visitada).length}/{g.paradas.length} visitadas</span>
            </h2>
          )}
          {g.paradas.map(tarjeta)}
        </section>
      ))}

      <section className="space-y-1">
        <h2 className="text-base font-black text-slate-900 dark:text-white">Venta casa en casa</h2>
        <VentasCasaEnCasa d={d} bloqueado={bloqueado} formatCurrency={formatCurrency} onCambiar={cambiar} />
      </section>

      <div className="sticky bottom-0 z-10 rounded-2xl border-2 border-emerald-600 bg-white dark:bg-slate-900 p-3 shadow-lg space-y-1">
        <p className="text-lg font-black text-slate-900 dark:text-white flex items-center gap-2">
          <Banknote className="w-5 h-5 text-emerald-700" /> Efectivo que debes entregar: {formatCurrency(v.efectivoEntregar)}
        </p>
        {v.efectivoCasa > 0 && (
          <p className="text-sm font-bold text-slate-700 dark:text-slate-300">Tiendas {formatCurrency(v.efectivoTiendas)} + casa en casa {formatCurrency(v.efectivoCasa)}</p>
        )}
        <p className="text-base font-bold text-slate-800 dark:text-slate-100 flex items-center gap-2">
          <Package className="w-5 h-5 text-indigo-700" /> Panes en el carro: {v.panesEnCarro}
        </p>
        {sucio && <p className="text-xs font-bold text-slate-600 dark:text-slate-400">Guardando…</p>}
      </div>
    </div>
  );
}
