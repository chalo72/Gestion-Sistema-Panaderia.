// Atiende el salto de la Búsqueda rápida y muestra "Volver a la búsqueda" (2026-12-27).
// Vive en el Sidebar porque es lo único que sigue montado al cambiar de pantalla.
import { useEffect, useRef, useState, type ComponentProps } from 'react';
import { ArrowLeft } from 'lucide-react';
import { BusquedaRapida } from './BusquedaRapida';
import { EVENTO_SALTO, destinoDeSalto, type Salto } from '@/lib/salto-catalogo';
import type { ViewType } from '@/types';

type Props = Omit<ComponentProps<typeof BusquedaRapida>, 'sinBoton' | 'terminoInicial' | 'onCerrar'> & {
  currentView: ViewType;
  onViewChange: (view: ViewType) => void;
};

export function RegresoBusqueda({ currentView, onViewChange, ...busqueda }: Props) {
  const [vuelta, setVuelta] = useState<{ termino: string; origen: ViewType; destino: ViewType } | null>(null);
  const [reabrir, setReabrir] = useState<string | null>(null);
  const actual = useRef({ currentView, onViewChange });
  actual.current = { currentView, onViewChange };

  useEffect(() => {
    const alSaltar = (e: Event) => {
      const salto = (e as CustomEvent<Salto>).detail;
      const destino = destinoDeSalto(salto);
      const { currentView: desde, onViewChange: ir } = actual.current;
      setReabrir(null);
      // Si ya veníamos de un salto, se conserva la pantalla original
      setVuelta(v => ({ termino: salto.termino, destino, origen: v && desde === v.destino ? v.origen : desde }));
      ir(destino);
    };
    window.addEventListener(EVENTO_SALTO, alSaltar);
    return () => window.removeEventListener(EVENTO_SALTO, alSaltar);
  }, []);

  // Si se va a otra pantalla por su cuenta, el botón ya no aplica
  useEffect(() => {
    if (vuelta && currentView !== vuelta.destino) setVuelta(null);
  }, [currentView, vuelta]);

  const volver = () => {
    if (!vuelta) return;
    setReabrir(vuelta.termino);
    setVuelta(null);
    onViewChange(vuelta.origen);
  };

  return (
    <>
      {vuelta && currentView === vuelta.destino && (
        <button
          type="button"
          onClick={volver}
          className="fixed bottom-24 md:bottom-6 left-1/2 -translate-x-1/2 z-40 h-12 px-5 flex items-center gap-2 whitespace-nowrap rounded-full bg-pink-600 hover:bg-pink-700 text-white text-sm font-bold shadow-2xl shadow-pink-500/40 active:scale-95"
        >
          <ArrowLeft className="w-5 h-5" /> Volver a la búsqueda
        </button>
      )}
      {reabrir !== null && (
        <BusquedaRapida {...busqueda} sinBoton terminoInicial={reabrir} onCerrar={() => setReabrir(null)} />
      )}
    </>
  );
}
