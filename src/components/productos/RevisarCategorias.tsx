import { useMemo, useState } from 'react';
import { Tags } from 'lucide-react';
import { toast } from 'sonner';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { categoriasOrdenadas } from '@/lib/categorias-vista';
import { claveRevisado, revisarCategorias } from '@/lib/revisar-categorias';
import type { Categoria, Producto } from '@/types';

const CLAVE = 'dp_categorias_revisadas';
const leer = (): string[] => {
  try { const v = JSON.parse(localStorage.getItem(CLAVE) || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
};

interface Props {
  productos: Producto[];
  categorias: Categoria[];
  onCambiar: (productoId: string, categoria: string) => unknown;
}

export function RevisarCategorias({ productos, categorias, onCambiar }: Props) {
  const [abierto, setAbierto] = useState(false);
  const [revisados, setRevisados] = useState(() => new Set(leer()));
  const lista = useMemo(() => categoriasOrdenadas(categorias), [categorias]);
  const sospechas = useMemo(() => revisarCategorias(productos, categorias, revisados), [productos, categorias, revisados]);

  if (sospechas.length === 0 && !abierto) return null;

  const estaBien = (p: Producto) => {
    const nuevo = new Set(revisados).add(claveRevisado(p));
    setRevisados(nuevo);
    try { localStorage.setItem(CLAVE, JSON.stringify([...nuevo])); } catch { /* sin espacio: vale por esta sesión */ }
  };

  const cambiar = async (p: Producto, categoria: string) => {
    try {
      await onCambiar(p.id, categoria);
      toast.success(`${p.nombre} pasó a ${categoria}`);
    } catch {
      toast.error('No se pudo cambiar la categoría');
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setAbierto(true)}
        className="w-full sm:w-auto h-11 px-4 flex items-center justify-center gap-2 rounded-xl border-2 border-amber-400 bg-amber-50 text-amber-900 dark:bg-amber-500/15 dark:text-amber-100 font-bold"
      >
        <Tags className="w-5 h-5" /> Revisar categoría ({sospechas.length})
      </button>

      <Dialog open={abierto} onOpenChange={setAbierto}>
        <DialogContent className="w-[95vw] max-w-lg max-h-[85vh] overflow-y-auto rounded-2xl">
          <DialogHeader>
            <DialogTitle>Revisar categoría</DialogTitle>
            <DialogDescription>Son sospechas: nada cambia hasta que tú lo toques.</DialogDescription>
          </DialogHeader>
          {sospechas.length === 0 && <p className="py-6 text-center font-semibold">No queda nada por revisar.</p>}
          {sospechas.map(({ producto, motivo, sugerida }) => (
            <div key={producto.id} className="rounded-xl border border-slate-200 dark:border-slate-700 p-3 space-y-2">
              <p className="font-bold break-words">{producto.nombre}</p>
              <p className="text-sm text-slate-600 dark:text-slate-300">
                Está en <b>{producto.categoria || 'ninguna'}</b>. {motivo}.
              </p>
              <div className="flex flex-wrap gap-2">
                {sugerida && (
                  <button type="button" onClick={() => cambiar(producto, sugerida)} className="h-10 px-3 rounded-lg bg-pink-600 hover:bg-pink-700 text-white text-sm font-bold">
                    Pasar a {sugerida}
                  </button>
                )}
                <select
                  aria-label={`Otra categoría para ${producto.nombre}`}
                  value=""
                  onChange={e => { if (e.target.value) cambiar(producto, e.target.value); }}
                  className="h-10 px-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 text-sm font-semibold"
                >
                  <option value="">Elegir otra…</option>
                  {lista.map(c => <option key={c.id} value={c.nombre}>{c.nombre}</option>)}
                </select>
                <button type="button" onClick={() => estaBien(producto)} className="h-10 px-3 rounded-lg border border-slate-300 dark:border-slate-600 text-sm font-bold">
                  Está bien así
                </button>
              </div>
            </div>
          ))}
        </DialogContent>
      </Dialog>
    </>
  );
}
