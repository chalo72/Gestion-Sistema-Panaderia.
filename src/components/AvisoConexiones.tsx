import { useEffect, useRef, useState } from 'react';
import { CloudOff, VideoOff } from 'lucide-react';
import { contarPendientesOutbox } from '@/lib/sync-outbox';
import {
  INTERVALO_CHEQUEO_MS,
  TEXTO_AVISO_CAMARAS,
  contarFallos,
  estadoCamarasDesdeRespuesta,
  estadoNubeDesdeRespuesta,
  hayQueAvisar,
  textoAvisoNube,
} from '@/lib/salud-conexiones';

/**
 * Aviso fijo cuando la nube o las cámaras se caen (2026-12-11).
 * Antes las fallas de la nube se silenciaban y nadie se enteraba (9 días sin sincronizar).
 * Es una franja tranquila arriba, no ventanas rojas; se quita sola cuando todo vuelve.
 */

const conTiempo = async (url: string, init: RequestInit = {}, ms = 8000): Promise<Response | null> => {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try {
    return await fetch(url, { ...init, signal: ctrl.signal, cache: 'no-store' });
  } catch {
    return null;
  } finally {
    clearTimeout(t);
  }
};

async function revisarNube(): Promise<ReturnType<typeof estadoNubeDesdeRespuesta>> {
  const url = import.meta.env.VITE_SUPABASE_URL;
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY;
  if (!url || !key) return 'no_aplica';
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return 'caida';
  const r = await conTiempo(`${url}/rest/v1/`, { headers: { apikey: key, Authorization: `Bearer ${key}` } });
  return estadoNubeDesdeRespuesta(r ? r.status : null);
}

async function revisarCamaras(): Promise<ReturnType<typeof estadoCamarasDesdeRespuesta>> {
  // El puente del DVR solo existe en la versión local del PC de la panadería
  const host = typeof location !== 'undefined' ? location.hostname : '';
  const esLocal = host === 'localhost' || host === '127.0.0.1' || /^192\.168\./.test(host) || /^100\./.test(host);
  if (!esLocal) return 'no_aplica';
  const r = await conTiempo('/__dvr?op=info', {}, 15000);
  if (!r) return 'no_aplica';
  let cuerpo: unknown = null;
  try { cuerpo = await r.json(); } catch { cuerpo = null; }
  return estadoCamarasDesdeRespuesta(r.status, cuerpo);
}

export default function AvisoConexiones() {
  const [nubeCaida, setNubeCaida] = useState(false);
  const [camarasCaidas, setCamarasCaidas] = useState(false);
  const [pendientes, setPendientes] = useState(0);
  const fallosNube = useRef(0);
  const fallosCam = useRef(0);

  useEffect(() => {
    let vivo = true;
    const revisar = async () => {
      const [nube, cam] = await Promise.all([revisarNube(), revisarCamaras()]);
      if (!vivo) return;
      fallosNube.current = contarFallos(fallosNube.current, nube);
      fallosCam.current = contarFallos(fallosCam.current, cam);
      setNubeCaida(hayQueAvisar(fallosNube.current));
      setCamarasCaidas(hayQueAvisar(fallosCam.current));
      try { setPendientes(contarPendientesOutbox()); } catch { /* ignorar */ }
      // Primer fallo: se confirma a los 15 s en vez de esperar el minuto completo
      const porConfirmar = [fallosNube.current, fallosCam.current].some(f => f > 0 && !hayQueAvisar(f));
      if (porConfirmar) setTimeout(() => { if (vivo) revisar(); }, 15_000);
    };
    revisar();
    const id = setInterval(revisar, INTERVALO_CHEQUEO_MS);
    const alVolver = () => { if (document.visibilityState === 'visible') revisar(); };
    window.addEventListener('online', revisar);
    window.addEventListener('offline', revisar);
    document.addEventListener('visibilitychange', alVolver);
    return () => {
      vivo = false;
      clearInterval(id);
      window.removeEventListener('online', revisar);
      window.removeEventListener('offline', revisar);
      document.removeEventListener('visibilitychange', alVolver);
    };
  }, []);

  if (!nubeCaida && !camarasCaidas) return null;

  return (
    <div
      // Arriba: abajo están el carrito flotante de Ventas y el botón de sincronizar
      className="fixed left-0 right-0 top-0 z-[99980] px-3 pt-2 pointer-events-none"
      role="status"
      aria-live="polite"
      aria-label="Estado de las conexiones"
    >
      <div className="max-w-xl mx-auto space-y-2 pointer-events-auto">
        {nubeCaida && (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-400 bg-amber-50 dark:bg-amber-950/95 dark:border-amber-600 shadow-lg px-3 py-2.5 text-amber-950 dark:text-amber-50">
            <CloudOff className="w-5 h-5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
            <p className="text-sm font-semibold leading-snug">{textoAvisoNube(pendientes)}</p>
          </div>
        )}
        {camarasCaidas && (
          <div className="flex items-start gap-2 rounded-2xl border border-amber-400 bg-amber-50 dark:bg-amber-950/95 dark:border-amber-600 shadow-lg px-3 py-2.5 text-amber-950 dark:text-amber-50">
            <VideoOff className="w-5 h-5 shrink-0 mt-0.5 text-amber-700 dark:text-amber-300" />
            <p className="text-sm font-semibold leading-snug">{TEXTO_AVISO_CAMARAS}</p>
          </div>
        )}
      </div>
    </div>
  );
}
