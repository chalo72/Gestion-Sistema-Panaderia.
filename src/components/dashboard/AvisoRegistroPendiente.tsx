import { useEffect, useState } from 'react';
import { db } from '@/lib/database';
import { getVentasDiarias } from '@/lib/finanzas-personales';
import { hoyLocal } from '@/lib/fecha-local';
import { irARegistrarAtrasado } from '@/lib/atrasado';
import { registroPendiente, DIAS_REVISADOS, type Pendiente } from '@/lib/registro-pendiente';

const CLAVE = 'dp_dias_sin_abrir';
const leerSinAbrir = (): string[] => {
    try { const l = JSON.parse(localStorage.getItem(CLAVE) || '[]'); return Array.isArray(l) ? l : []; } catch { return []; }
};
const fechaLarga = (f: string) => new Date(`${f}T12:00:00`).toLocaleDateString('es-CO', { weekday: 'long', day: 'numeric', month: 'short' });
const conMayuscula = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

export function AvisoRegistroPendiente({ onViewCaja }: { onViewCaja?: () => void }) {
    const [lista, setLista] = useState<Pendiente[]>([]);
    const [sinAbrir, setSinAbrir] = useState(leerSinAbrir);

    useEffect(() => {
        const cargar = () => {
            db.getAllSesionesCaja()
                .then((c) => setLista(registroPendiente(c as never, getVentasDiarias(), hoyLocal(), sinAbrir)))
                .catch(() => {});
        };
        cargar();
        const eventos = ['nexus-realtime-change', 'dp_ventas_diarias_changed', 'dp_sesiones_caja_changed'];
        eventos.forEach((e) => window.addEventListener(e, cargar));
        return () => eventos.forEach((e) => window.removeEventListener(e, cargar));
    }, [sinAbrir]);

    if (!lista.length) return null;

    const noAbrimos = (fecha: string) => {
        if (!window.confirm(`¿Seguro que el ${fechaLarga(fecha)} no se abrió la panadería?`)) return;
        const nueva = [...sinAbrir, fecha].slice(-60);
        localStorage.setItem(CLAVE, JSON.stringify(nueva));
        setSinAbrir(nueva);
    };

    return (
        <div role="alert" className="rounded-2xl border-2 border-amber-400 bg-amber-50 dark:bg-amber-950 p-3 mb-4 space-y-2 text-slate-900 dark:text-white">
            <p className="font-black">⚠️ Falta registrar ({lista.length})</p>
            {lista.slice(0, 6).map((p) => (
                <div key={`${p.fecha}-${p.texto}`} className="flex items-center justify-between gap-2 text-sm">
                    <span><b>{conMayuscula(fechaLarga(p.fecha))}</b>: {p.texto}</span>
                    {p.tipo !== 'abierta' && (
                        <span className="shrink-0 flex flex-col items-end gap-1">
                            <button type="button" className="rounded-lg bg-amber-600 text-white px-3 py-1 text-xs font-black" onClick={() => irARegistrarAtrasado({ fecha: p.fecha, turno: p.turno === 'mañana' ? 'Mañana' : p.turno ? 'Tarde-Noche' : 'Día Completo' })}>Registrar</button>
                            {p.tipo === 'dia' && <button type="button" className="text-xs font-bold underline" onClick={() => noAbrimos(p.fecha)}>No abrimos</button>}
                        </span>
                    )}
                </div>
            ))}
            {lista.length > 6 && <p className="text-xs">Y {lista.length - 6} más.</p>}
            {onViewCaja && (
                <button type="button" className="rounded-xl bg-amber-600 text-white px-4 py-2 text-sm font-black" onClick={onViewCaja}>Ir a Caja</button>
            )}
            <p className="text-xs">Revisa los últimos {DIAS_REVISADOS} días. Si ya se anotó en otro aparato, puede que aquí no haya llegado.</p>
        </div>
    );
}
