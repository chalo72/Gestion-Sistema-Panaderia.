import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ear, ShieldAlert, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { revisarCajaYVentas, type CajaMin, type VentaMin } from '@/lib/reglas-fraude-caja';
import { CATALOGO_SITUACIONES, resumenCatalogo } from '@/lib/catalogo-situaciones-caja';
import { borrarClip, listarClips, type ClipOido } from '@/lib/oido/oido-clips';
import {
    alCambiarEstadoOido, detenerOido, estadoOido, guardarConsentimiento, iniciarOido,
    leerConsentimiento, quitarConsentimiento, type EstadoOido,
} from '@/lib/oido/oido-dispositivo';

const TEXTO_ESTADO: Record<EstadoOido, string> = {
    apagado: 'Apagado en este equipo',
    iniciando: 'Encendiendo…',
    escuchando: 'Escuchando (guarda solo clips alrededor de ventas, retiros y cierres)',
    sin_permiso: 'El navegador no dio permiso al micrófono. Permítalo en el candado de la barra de direcciones.',
    sin_microfono: 'Este equipo no tiene micrófono disponible.',
    error: 'No se pudo encender el micrófono.',
};

const MOTIVO: Record<string, string> = { venta: 'Venta', retiro: 'Retiro de caja', cierre_caja: 'Cierre de caja', manual: 'Manual' };

type Props = { ventas?: unknown[]; sesionesCaja?: unknown[]; onClose: () => void };

export function PanelVigilanteCaja({ ventas = [], sesionesCaja = [], onClose }: Props) {
    const hallazgos = useMemo(
        () => revisarCajaYVentas(sesionesCaja as CajaMin[], ventas as VentaMin[]),
        [ventas, sesionesCaja],
    );
    const [estado, setEstado] = useState<EstadoOido>(estadoOido());
    const [consentimiento, setConsentimiento] = useState(leerConsentimiento());
    const [quien, setQuien] = useState('');
    const [confirmo, setConfirmo] = useState(false);
    const [clips, setClips] = useState<ClipOido[]>([]);
    const [urls, setUrls] = useState<Record<string, string>>({});
    const resumen = resumenCatalogo();

    const cargarClips = useCallback(async () => {
        try { setClips(await listarClips()); } catch { setClips([]); }
    }, []);

    useEffect(() => alCambiarEstadoOido(setEstado), []);
    useEffect(() => { void cargarClips(); }, [cargarClips]);

    // Cada clip se reproduce desde una dirección temporal; se libera al cerrar o recargar.
    useEffect(() => {
        const nuevas: Record<string, string> = {};
        for (const c of clips) nuevas[c.id] = URL.createObjectURL(c.audio);
        setUrls(nuevas);
        return () => { Object.values(nuevas).forEach(u => URL.revokeObjectURL(u)); };
    }, [clips]);

    const activar = async () => {
        guardarConsentimiento(quien);
        setConsentimiento(leerConsentimiento());
        await iniciarOido();
    };
    const apagar = () => { quitarConsentimiento(); detenerOido(); setConsentimiento(null); setConfirmo(false); };
    const quitar = async (id: string) => { await borrarClip(id); await cargarClips(); };

    return (
        <div className="fixed inset-0 z-[200] bg-black/70 backdrop-blur-sm flex items-center justify-center p-3" role="dialog" aria-label="Vigilante de caja">
            <div className="bg-slate-900 text-white border border-white/10 rounded-2xl w-full max-w-3xl max-h-[92vh] overflow-y-auto p-5 space-y-5">
                <div className="flex items-start justify-between gap-3">
                    <div>
                        <h2 className="text-lg font-black flex items-center gap-2"><ShieldAlert className="w-5 h-5 text-amber-400" /> Vigilante de caja</h2>
                        <p className="text-xs text-slate-400">Avisos para revisar con el video y el cuadre. Un aviso no acusa a nadie.</p>
                    </div>
                    <Button type="button" variant="ghost" onClick={onClose} aria-label="Cerrar" className="text-slate-300"><X className="w-5 h-5" /></Button>
                </div>

                <section>
                    <h3 className="text-sm font-black mb-2">Avisos de caja ({hallazgos.length})</h3>
                    {hallazgos.length === 0 ? (
                        <p className="text-sm text-emerald-300 bg-emerald-500/10 rounded-lg p-3">Sin avisos: no se ve nada raro en las ventas y cierres que tiene este equipo.</p>
                    ) : (
                        <ul className="space-y-2">
                            {hallazgos.map((h, i) => (
                                <li key={`${h.regla}-${h.quien}-${i}`} className={cn('rounded-lg p-3 border text-sm', h.gravedad === 'alta' ? 'border-red-500/40 bg-red-500/10' : 'border-amber-500/30 bg-amber-500/10')}>
                                    <p className="font-bold">{h.gravedad === 'alta' ? '🔴' : '🟡'} {h.titulo} · {h.quien}</p>
                                    <p className="text-slate-300 mt-1">{h.detalle}</p>
                                    <p className="text-xs text-slate-400 mt-1">Días para revisar el video: {h.dias.join(', ')}</p>
                                </li>
                            ))}
                        </ul>
                    )}
                    <p className="text-[11px] text-slate-500 mt-2">
                        Catálogo: {resumen.total} situaciones, {resumen.listas} con regla lista y {resumen.pendientes} pendientes (video, anulaciones y descuentos aún no se guardan).
                    </p>
                </section>

                <section className="space-y-3">
                    <h3 className="text-sm font-black flex items-center gap-2"><Ear className="w-4 h-4 text-sky-400" /> Oído de este equipo</h3>
                    <p className={cn('text-sm rounded-lg p-3', estado === 'escuchando' ? 'bg-emerald-500/10 text-emerald-300' : 'bg-white/5 text-slate-300')}>{TEXTO_ESTADO[estado]}</p>
                    {consentimiento ? (
                        <div className="text-xs text-slate-400 space-y-2">
                            <p>Activado por <b className="text-slate-200">{consentimiento.activadoPor}</b> el {new Date(consentimiento.fecha).toLocaleString('es-CO')}. Los clips se guardan solo en este equipo y se borran a los {consentimiento.retencionDias} días.</p>
                            {estado !== 'escuchando' && estado !== 'iniciando' && (
                                <Button type="button" onClick={() => void iniciarOido()} className="h-9 bg-sky-600 hover:bg-sky-700 text-white rounded-lg">Volver a encender</Button>
                            )}
                            <Button type="button" variant="outline" onClick={apagar} className="h-9 ml-2 border-white/15 text-slate-200 rounded-lg">Apagar y quitar permiso</Button>
                        </div>
                    ) : (
                        <div className="space-y-2 bg-white/5 rounded-lg p-3">
                            <label className="block text-xs text-slate-300">¿Quién lo activa en este equipo?
                                <input value={quien} onChange={e => setQuien(e.target.value)} placeholder="Nombre del administrador"
                                    className="mt-1 w-full rounded-lg bg-slate-800 border border-white/10 px-3 py-2 text-sm text-white" />
                            </label>
                            <label className="flex items-start gap-2 text-xs text-slate-300">
                                <input type="checkbox" checked={confirmo} onChange={e => setConfirmo(e.target.checked)} className="mt-0.5" />
                                <span>Confirmo que los empleados fueron informados y firmaron la autorización para grabar audio, y que hay un aviso visible en la panadería.</span>
                            </label>
                            <Button type="button" disabled={!confirmo || quien.trim().length < 2} onClick={() => void activar()}
                                className="h-9 bg-sky-600 hover:bg-sky-700 text-white rounded-lg disabled:opacity-40">Activar el oído en este equipo</Button>
                            <p className="text-[11px] text-slate-500">El navegador va a pedir permiso del micrófono la primera vez. Con la app cerrada o el celular bloqueado no graba.</p>
                        </div>
                    )}
                </section>

                <section>
                    <h3 className="text-sm font-black mb-2">Clips de audio guardados ({clips.length})</h3>
                    {clips.length === 0 ? (
                        <p className="text-sm text-slate-400">Todavía no hay clips. Aparecen solos cuando hay una venta, un retiro o un cierre de caja con el oído encendido.</p>
                    ) : (
                        <ul className="space-y-2">
                            {clips.slice(0, 40).map(c => (
                                <li key={c.id} className="bg-white/5 rounded-lg p-3 text-sm">
                                    <div className="flex items-center justify-between gap-2">
                                        <p className="font-bold">{MOTIVO[c.motivo] || c.motivo} · {new Date(c.fecha).toLocaleString('es-CO')}</p>
                                        <Button type="button" variant="ghost" onClick={() => void quitar(c.id)} aria-label="Borrar clip" className="h-8 w-8 p-0 text-slate-400"><Trash2 className="w-4 h-4" /></Button>
                                    </div>
                                    <p className="text-xs text-slate-400">{c.duracionSeg} s · {c.nivelDb} dB · equipo {c.dispositivo}{c.ref ? ` · ref ${c.ref.slice(0, 8)}` : ''}{!c.haySonido ? ' · sin sonido (¿micrófono mudo?)' : ''}</p>
                                    {urls[c.id] && <audio controls src={urls[c.id]} className="w-full mt-2 h-9" />}
                                </li>
                            ))}
                        </ul>
                    )}
                </section>

                <details className="text-xs text-slate-400">
                    <summary className="cursor-pointer font-bold text-slate-300">Ver el catálogo de situaciones</summary>
                    <ul className="mt-2 space-y-1">
                        {CATALOGO_SITUACIONES.map(s => (
                            <li key={s.id}>{s.estado === 'lista' ? '✅' : '⏳'} <b className="text-slate-200">{s.nombre}</b> — {s.comoSeVe}</li>
                        ))}
                    </ul>
                </details>
            </div>
        </div>
    );
}
