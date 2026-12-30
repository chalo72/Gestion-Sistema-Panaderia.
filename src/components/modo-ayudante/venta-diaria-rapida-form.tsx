/**
 * Formulario mínimo y aislado de "Venta del Día", pensado para el Modo Ayudante
 * (registro/actualización de fechas atrasadas por alguien que NO debe ver
 * totales ni cifras grandes del negocio).
 *
 * Usa el MISMO hook (useReportesData) y las MISMAS funciones de guardado
 * (addVentaDiaria + sincronización a Bóveda) que la tarjeta "Ventas del Día"
 * de Reportes → Gestión de Control de Datos — no se reimplementa lógica de
 * negocio nueva, solo se muestra un formulario más chico, sin las tarjetas
 * de ingresos/compromisos/saldo de esa pantalla.
 *
 * Creado 2026-09-17 para el "Modo Ayudante" (backfill de ventas atrasadas).
 */
import { useState, useEffect } from 'react';
import { Plus } from 'lucide-react';
import { toast } from 'sonner';
import { getVentasDiarias, fechaLocalHoy, ventaDesdeCuadre } from '@/lib/finanzas-personales';
import { leerAtrasado, olvidarAtrasado } from '@/lib/atrasado';
import { DetalleCierre } from '@/components/caja/DetalleCierre';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { useReportesData, type ReportesProps } from '@/hooks/useReportesData';
import { CAJAS_POS_DEFAULT, claveCaja } from '@/lib/boveda-pos-sync';
import { cajasCerradas, sinCajasRepetidas } from '@/lib/atrasado';
import { db } from '@/lib/database';
import { resumenCajasDelDia } from '@/lib/historial-cajas';
import { simularDigital } from '@/lib/digital-dia';
import { diaDeLaCaja } from '@/lib/fecha-local';

type Props = Pick<
    ReportesProps,
    'ventas' | 'gastos' | 'formatCurrency' | 'generarReporte' | 'productos' | 'categorias' | 'proveedores'
>;

const CAJAS_BASE: readonly string[] = CAJAS_POS_DEFAULT;

// 🩹 2026-10-09: control de días repetidos al poner al día los cierres atrasados
const DIAS_A_REVISAR = 30;
const sumarDias = (fecha: string, n: number): string => {
    const [y, m, d] = fecha.split('-').map(Number);
    const dt = new Date(y, (m || 1) - 1, d || 1);
    dt.setDate(dt.getDate() + n);
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
};
/** Mismo cálculo de total que addVentaDiaria (las salidas restan) */
const totalDelFormulario = (f: any): number => {
    const nq = Number(f.totalNequi) || 0;
    const tr = Number(f.totalTransferencia) || 0;
    const cr = Number(f.totalCredito) || 0;
    const cajas = f.cajas && typeof f.cajas === 'object' ? f.cajas : null;
    if (cajas && Object.keys(cajas).length > 0) {
        const sumCajas = Object.entries(cajas).reduce(
            (s: number, [k, v]) => (k === 'Gastos/Salidas' ? s - (Number(v) || 0) : s + (Number(v) || 0)),
            0
        );
        return sumCajas + nq + tr + cr;
    }
    return (Number(f.totalEfectivo) || 0) + nq + tr + cr;
};
const fmtPesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;

const formatearMiles = (valor: unknown): string => {
    const soloDigitos = String(valor ?? '').replace(/[^0-9]/g, '');
    return soloDigitos ? soloDigitos.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : '';
};

/**
 * Formulario de Venta del Día — versión reducida para el Modo Ayudante.
 * Todo lo que "cajas" añade dinámicamente al estado no está en el tipo
 * original de `formVenta` (viene de useReportesData), así que se usa un
 * setter "casteado" — mismo truco que ya usa DiagnosticoFinanciero.tsx.
 */
export function VentaDiariaRapidaForm(props: Props) {
    const { formVenta, setFormVenta, handleAddVentaDiaria } = useReportesData(props);
    const setFormVentaLibre = setFormVenta as unknown as (updater: (prev: any) => any) => void;

    const [cajaExtraNombre, setCajaExtraNombre] = useState('');

    // Las mismas cajas que muestra el Historial de Caja.
    const [sesiones, setSesiones] = useState<any[] | null>(null);
    useEffect(() => {
        const cargar = () => { db.getAllSesionesCaja().then(setSesiones).catch(() => {}); };
        cargar();
        window.addEventListener('dp_sesiones_caja_changed', cargar);
        window.addEventListener('nexus-realtime-change', cargar);
        return () => {
            window.removeEventListener('dp_sesiones_caja_changed', cargar);
            window.removeEventListener('nexus-realtime-change', cargar);
        };
    }, []);
    // 🩹 2026-10-09: ¿qué días ya tienen cierre? (para no repetir días)
    const cierres = getVentasDiarias();
    const fechasConCierre = new Set(cierres.map((v) => (v.fecha || '').slice(0, 10)));
    const hoy = fechaLocalHoy();
    const ultimosDias = Array.from({ length: DIAS_A_REVISAR }, (_, i) => sumarDias(hoy, -(DIAS_A_REVISAR - 1) + i));
    // Turnos con plata cerrada en Caja, tal como salen en el Historial.
    const enCaja = (d: string) => resumenCajasDelDia(sesiones || [], [], d).turnos.filter((t) => t.cierre > 0);
    const fechasEnCaja = new Set([...ultimosDias, formVenta.fecha].filter((d) => enCaja(d).length > 0));
    const diasFaltantes = ultimosDias.filter((d) => !fechasConCierre.has(d) && !fechasEnCaja.has(d));
    // A medias: entre lo anotado y la Caja solo aparece la Mañana o solo la Tarde-Noche.
    const turnoUnicoDe = (d: string) => {
        const anotados = cierres.filter((v) => (v.fecha || '').slice(0, 10) === d).map((v) => v.turno || 'Día Completo');
        const turnos = new Set([...anotados, ...enCaja(d).map((t) => (t.turno === 'Mañana' ? 'Mañana' : 'Tarde-Noche'))]);
        return turnos.size === 1 && !turnos.has('Día Completo') ? [...turnos][0] : null;
    };
    const diasAMedias = ultimosDias.filter((d) => turnoUnicoDe(d));
    const cierresDelDia = cierres.filter((v) => (v.fecha || '').slice(0, 10) === formVenta.fecha);
    const irAlSiguienteDiaFaltante = (desde?: string) => {
        const base = desde || formVenta.fecha;
        const siguiente = diasFaltantes.find((d) => d > base) || diasFaltantes[0];
        if (!siguiente) {
            toast.success(`¡Listo! Los últimos ${DIAS_A_REVISAR} días ya tienen cierre.`);
            return;
        }
        setFormVenta((p) => ({ ...p, fecha: siguiente }));
        toast.info(`Pasando al ${siguiente}`);
    };

    const yaCerradas = cajasCerradas(sesiones || [], formVenta.fecha, { clave: claveCaja, dia: (c) => diaDeLaCaja(c as never), cuadre: (c) => ventaDesdeCuadre(c as never) });
    const [repetidas, setRepetidas] = useState<string[] | null>(null);
    useEffect(() => setRepetidas(null), [formVenta.fecha, formVenta.turno, (formVenta as any).cajas]);

    const escritas = () => Object.entries((formVenta as any).cajas || {})
        .filter(([k, v]) => k !== 'Gastos/Salidas' && Number(v) > 0).map(([k, v]) => [k, Number(v)] as const);

    /** Última mirada antes de guardar: qué se anota y cuánto entra a la Bóveda. */
    const confirmarResumen = (aparte: boolean) => {
        const turno = formVenta.turno || 'Día Completo';
        const propia = aparte ? '|aparte' : '';
        const lineas = escritas().map(([k, v]) => {
            const entra = simularDigital(`${formVenta.fecha}|${claveCaja(k)}${propia}`, 'arqueo', v, aparte ? turno : undefined);
            return `• ${k}: ${fmtPesos(v)} (a la Bóveda ${fmtPesos(entra)})`;
        });
        const digital = [['Nequi', (formVenta as any).totalNequi], ['Transferencia', (formVenta as any).totalTransferencia]]
            .filter(([, v]) => Number(v) > 0).map(([k, v]) => `\n• ${k}: ${fmtPesos(Number(v))}`).join('');
        return window.confirm(`${formVenta.fecha} · ${turno}\n${lineas.join('\n')}${digital}\nTotal: ${fmtPesos(totalDelFormulario(formVenta))}\n\n¿Guardar?`);
    };

    const guardarOtroTurno = () => {
        const turno = formVenta.turno || 'Día Completo';
        if (turno === 'Día Completo') { toast.error('Arriba elige el turno: Mañana o Tarde-Noche.', { duration: 6000 }); return; }
        // Solo las que ya cerraron: una caja sin cerrar, marcada aparte, entraría doble al cerrarla.
        const sinCerrar = escritas().map(([k]) => k).filter((k) => !yaCerradas.has(claveCaja(k)));
        if (sinCerrar.length) { toast.error(`Borra ${sinCerrar.join(', ')} y guárdala aparte: esa no ha cerrado ese día.`, { duration: 8000 }); return; }
        const nuevas = new Set(escritas().map(([k]) => claveCaja(k)));
        if (cierresDelDia.some((v) => v.aparte && (v.turno || 'Día Completo') === turno && Object.entries(v.cajas || {}).some(([k, m]) => Number(m) > 0 && nuevas.has(claveCaja(k))))) {
            toast.info(`El otro turno (${turno}) de esa caja ya está anotado. No se guardó otra vez.`, { duration: 6000 });
            return;
        }
        if (!confirmarResumen(true)) return;
        setRepetidas(null);
        handleAddVentaDiaria({ aparte: true });
    };

    const quitarRepetidas = () => {
        setFormVentaLibre((prev) => {
            const copia = { ...(prev.cajas || {}) };
            (repetidas || []).forEach((k) => delete copia[k]);
            return { ...prev, cajas: copia, ...(repetidas?.includes('Principal') ? { totalEfectivo: '' } : {}) };
        });
        setRepetidas(null);
        toast.info('Esas cajas no se guardan. Si el valor estaba mal, corrígelo en el cuadre de la caja.', { duration: 6000 });
    };

    // Reemplazar un cierre existente: se pone su id y se guarda en el siguiente render
    // (así cuenta como EDICIÓN y no se suma dos veces a la Bóveda).
    const [reemplazarId, setReemplazarId] = useState<string | null>(null);
    useEffect(() => {
        if (reemplazarId && formVenta.id === reemplazarId) {
            setReemplazarId(null);
            handleAddVentaDiaria();
        }
    }, [reemplazarId, formVenta.id, handleAddVentaDiaria]);

    // Ver y corregir un cierre guardado: se carga en el formulario y se guarda sobre el mismo.
    const [editando, setEditando] = useState<{ id: string; antes: number } | null>(null);
    const texto = (n: unknown) => (Number(n) ? String(Number(n)) : '');

    const corregir = (v: any) => {
        const cajas = v.cajas && Object.keys(v.cajas).length ? { ...v.cajas }
            : Number(v.totalEfectivo) ? { Principal: Number(v.totalEfectivo) } : {};
        setFormVentaLibre(() => ({
            id: v.id, fecha: v.fecha, turno: v.turno || 'Día Completo', evento: v.evento || 'Ninguno',
            totalEfectivo: texto(cajas.Principal), totalNequi: texto(v.totalNequi), totalTransferencia: texto(v.totalTransferencia),
            totalCredito: texto(v.totalCredito), notas: v.notas || '', cajas,
        }));
        setEditando({ id: v.id, antes: Number(v.total) || 0 });
        document.getElementById('venta-rapida-inicio')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    };

    // Si se llegó desde Caja o desde un aviso: la fecha y el turno vienen puestos, o el cierre a corregir.
    useEffect(() => {
        const pedido = leerAtrasado();
        if (!pedido) return;
        olvidarAtrasado();
        const guardado = pedido.corregir ? getVentasDiarias().find((v) => v.id === pedido.corregir) : undefined;
        if (guardado) { corregir(guardado); return; }
        setFormVenta((p) => ({ ...p, fecha: pedido.fecha || p.fecha, turno: pedido.turno || p.turno }));
    }, [setFormVenta]); // eslint-disable-line react-hooks/exhaustive-deps

    const cancelarCorreccion = () => {
        setEditando(null);
        setFormVentaLibre((prev) => ({
            ...prev, id: undefined, totalEfectivo: '', totalNequi: '', totalTransferencia: '', totalCredito: '', notas: '', cajas: {},
        }));
    };

    const guardarCorreccion = () => {
        const total = totalDelFormulario(formVenta);
        if (total <= 0) { toast.error('Escribe al menos un valor.'); return; }
        if (!window.confirm(`Corregir el ${formVenta.fecha} · ${formVenta.turno}\nAntes: ${fmtPesos(editando!.antes)}\nAhora: ${fmtPesos(total)}\n\n¿Guardar la corrección?`)) return;
        handleAddVentaDiaria();
        setEditando(null);
    };

    const registrarSinRepetir = () => {
        if (editando) { guardarCorreccion(); return; }
        const turno = formVenta.turno || 'Día Completo';
        const total = totalDelFormulario(formVenta);
        if (total <= 0) {
            handleAddVentaDiaria(); // muestra su propio aviso de "ingresa un monto"
            return;
        }
        // Un cierre por turno: hay que decir si es la mañana o la tarde.
        if (turno === 'Día Completo') { toast.error('Arriba elige el turno: Mañana o Tarde-Noche.', { duration: 6000 }); return; }
        if (!sesiones) { toast.info('Un momento: todavía estoy leyendo las cajas.'); return; }
        const chocan = escritas().map(([k]) => k).filter((k) => yaCerradas.has(claveCaja(k)));
        if (chocan.length) { setRepetidas(chocan); return; }
        const mismoTurno = cierresDelDia.find((v) => !v.aparte && (v.turno || 'Día Completo') === turno);
        // Cajas que faltaban ese día: se agregan aparte (así llegan a la Bóveda), sin tocar lo anotado.
        const nuevas = Object.entries((formVenta as any).cajas || {}).filter(([k, v]) => k !== 'Gastos/Salidas' && Number(v) > 0).map(([k]) => k);
        const sonOtrasCajas = sinCajasRepetidas(nuevas, cierresDelDia.map((v) => v.cajas as Record<string, number> | undefined), claveCaja);
        if (mismoTurno && sonOtrasCajas) {
            if (!confirmarResumen(false)) return;
            handleAddVentaDiaria();
            return;
        }
        if (mismoTurno) {
            if (Math.round(mismoTurno.total) === Math.round(total)) {
                toast.info(`El ${formVenta.fecha} (${turno}) ya está registrado igual: ${fmtPesos(total)}. No se guardó otra vez.`, { duration: 5000 });
                irAlSiguienteDiaFaltante();
                return;
            }
            const ok = window.confirm(
                `El ${formVenta.fecha} (${turno}) YA tiene un cierre por ${fmtPesos(mismoTurno.total)}.\n` +
                `Lo que escribiste suma ${fmtPesos(total)}.\n\n` +
                `¿Quieres REEMPLAZAR el anterior por este?\n(Cancelar = no se guarda nada)`
            );
            if (!ok) return;
            setReemplazarId(mismoTurno.id);
            setFormVentaLibre((prev) => ({ ...prev, id: mismoTurno.id }));
            return;
        }
        if (cierresDelDia.length > 0) {
            const lista = cierresDelDia.map((v) => `• ${v.turno || 'Día Completo'}: ${fmtPesos(v.total)}`).join('\n');
            const ok = window.confirm(
                `El ${formVenta.fecha} ya tiene cierre:\n${lista}\n\n` +
                `¿Agregar además este de "${turno}" por ${fmtPesos(total)}?`
            );
            if (!ok) return;
        }
        handleAddVentaDiaria();
    };
    const cajasGuardadas: Record<string, number> = (formVenta as any).cajas || {};
    const cajasExtra = Object.keys(cajasGuardadas).filter(
        (k) => !CAJAS_BASE.includes(k) && k !== 'Gastos/Salidas'
    );

    const setMontoCaja = (caja: string, raw: string) => {
        const val = parseInt(raw.replace(/[^0-9]/g, ''), 10) || 0;
        setFormVentaLibre((prev) => ({
            ...prev,
            ...(caja === 'Principal' ? { totalEfectivo: String(val) } : {}),
            cajas: { ...(prev.cajas || {}), [caja]: val },
        }));
    };

    const quitarCajaExtra = (caja: string) => {
        setFormVentaLibre((prev) => {
            const copia = { ...(prev.cajas || {}) };
            delete copia[caja];
            return { ...prev, cajas: copia };
        });
    };

    return (
        <div id="venta-rapida-inicio" className="space-y-3">
            {editando && (
                <div role="status" className="rounded-xl border-2 border-indigo-500 bg-indigo-50 dark:bg-indigo-950 p-3 space-y-1 text-slate-900 dark:text-white">
                    <p className="text-sm font-black">Corrigiendo el {formVenta.fecha} · {formVenta.turno}</p>
                    <p className="text-xs font-bold">Antes: {fmtPesos(editando.antes)} · Ahora: {fmtPesos(totalDelFormulario(formVenta))}</p>
                    <p className="text-xs">Revisa cada caja abajo y guarda. Corregir no mueve plata en la Bóveda.</p>
                    <button type="button" onClick={cancelarCorreccion} className="text-xs font-black underline py-2">Cancelar</button>
                </div>
            )}
            <div className="grid grid-cols-2 gap-2">
                <div>
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">Fecha</Label>
                    <Input
                        type="date"
                        disabled={!!editando}
                        value={formVenta.fecha}
                        onChange={(e) => setFormVenta((p) => ({ ...p, fecha: e.target.value }))}
                        className="h-10 text-sm rounded-xl mt-1"
                    />
                </div>
                <div>
                    <Label className="text-[10px] font-black uppercase text-muted-foreground">Turno</Label>
                    <select
                        disabled={!!editando}
                        value={formVenta.turno}
                        onChange={(e) => setFormVenta((p) => ({ ...p, turno: e.target.value as typeof p.turno }))}
                        className="flex h-10 w-full rounded-xl border border-input bg-background px-3 py-1 text-sm shadow-sm transition-colors mt-1"
                    >
                        <option value="Día Completo">{editando ? 'Día Completo' : 'Elige el turno…'}</option>
                        <option value="Mañana">Mañana</option>
                        <option value="Tarde-Noche">Tarde-Noche</option>
                    </select>
                </div>
            </div>

            {/* 🩹 2026-10-09: ¿este día ya está registrado? */}
            {cierresDelDia.length > 0 ? (
                <div className="rounded-xl border-2 border-emerald-400 bg-emerald-50 dark:bg-emerald-950/30 p-2.5 space-y-1">
                    <p className="text-xs font-black text-emerald-800 dark:text-emerald-200">
                        {turnoUnicoDe(formVenta.fecha)
                            ? `🟡 El ${formVenta.fecha} tiene solo un turno: ${turnoUnicoDe(formVenta.fecha)}`
                            : `✅ El ${formVenta.fecha} ya está registrado`}
                    </p>
                    {cierresDelDia.map((v) => (
                        <div key={v.id} className="rounded-lg border border-emerald-300 bg-white overflow-hidden">
                            <div className="flex items-center justify-between gap-2 px-3 py-2">
                                <p className="text-sm font-black text-emerald-900">{v.turno || 'Día Completo'}: {fmtPesos(v.total)}</p>
                                <button type="button" onClick={() => corregir(v)} className="shrink-0 rounded-lg border border-emerald-600 px-3 py-2 text-xs font-black text-emerald-800">
                                    Ver y corregir
                                </button>
                            </div>
                            <div className="border-t border-emerald-200"><DetalleCierre v={v} /></div>
                        </div>
                    ))}
                    {new Set(cierresDelDia.map((v) => v.turno || 'Día Completo')).size < cierresDelDia.length && (
                        <p className="text-xs font-black text-rose-700 dark:text-rose-300">⚠ Hay un turno anotado más de una vez. Revisa que no sea la misma plata.</p>
                    )}
                    <button
                        type="button"
                        disabled={!!editando}
                        onClick={() => irAlSiguienteDiaFaltante()}
                        className="w-full mt-1 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black"
                    >
                        Pasar al siguiente día que falta →
                    </button>
                </div>
            ) : (
                <div className={fechasEnCaja.has(formVenta.fecha)
                    ? 'rounded-xl border-2 border-sky-500 bg-sky-50 dark:bg-sky-950 p-2 text-xs font-bold text-sky-900 dark:text-sky-100'
                    : 'rounded-xl border border-amber-300 bg-amber-50 dark:bg-amber-950/30 p-2 text-xs font-bold text-amber-800 dark:text-amber-200'}>
                    {fechasEnCaja.has(formVenta.fecha)
                        ? `🔵 El ${formVenta.fecha} ya tiene cierre en Caja. No lo anotes otra vez.${turnoUnicoDe(formVenta.fecha) ? ` Ojo: solo está el turno ${turnoUnicoDe(formVenta.fecha)}.` : ''}`
                        : `⬜ El ${formVenta.fecha} todavía no tiene cierre. Puedes registrarlo.`}
                </div>
            )}

            {fechasEnCaja.has(formVenta.fecha) && (
                <div className="rounded-xl border border-sky-300 bg-white dark:bg-slate-900 p-2.5 space-y-1 text-slate-900 dark:text-white">
                    <p className="text-[10px] font-black uppercase">En el Historial de Caja</p>
                    {enCaja(formVenta.fecha).map((t) => (
                        <p key={t.turno} className="text-xs font-bold">
                            Turno {t.turno}: {fmtPesos(t.cierre)} · {t.cajas.length} cajas{t.abiertas > 0 && `, ${t.abiertas} abiertas`}
                        </p>
                    ))}
                </div>
            )}

            {/* Últimos días: verde = ya registrado, rojo = falta. Toca uno para ir a ese día. */}
            <div>
                <Label className="text-[10px] font-black uppercase text-muted-foreground">
                    Últimos {DIAS_A_REVISAR} días — faltan {diasFaltantes.length}{diasAMedias.length > 0 && `, ${diasAMedias.length} con un solo turno`}
                </Label>
                <div className="flex flex-wrap gap-1 mt-1">
                    {ultimosDias.map((d) => {
                        const tiene = fechasConCierre.has(d);
                        const soloTurno = turnoUnicoDe(d);
                        const soloCaja = !tiene && fechasEnCaja.has(d);
                        const elegido = d === formVenta.fecha;
                        return (
                            <button
                                disabled={!!editando}
                                key={d}
                                type="button"
                                onClick={() => setFormVenta((p) => ({ ...p, fecha: d }))}
                                title={soloTurno ? `${d}: solo ${soloTurno}` : tiene ? `${d}: ya registrado` : soloCaja ? `${d}: cerrado en Caja` : `${d}: falta`}
                                className={
                                    'w-9 h-9 rounded-lg text-[11px] font-black tabular-nums border-2 ' +
                                    (soloTurno
                                        ? 'bg-amber-200 dark:bg-amber-800/60 text-amber-900 dark:text-amber-100 border-amber-500'
                                        : soloCaja
                                        ? 'bg-sky-200 dark:bg-sky-800/60 text-sky-900 dark:text-sky-100 border-sky-500'
                                        : tiene
                                        ? 'bg-emerald-100 dark:bg-emerald-900/40 text-emerald-800 dark:text-emerald-200 border-emerald-300'
                                        : 'bg-rose-50 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300 border-rose-300') +
                                    (elegido ? ' ring-2 ring-indigo-500' : '')
                                }
                            >
                                {Number(d.slice(8, 10))}
                            </button>
                        );
                    })}
                </div>
                <p className="mt-1 text-[11px] font-bold text-muted-foreground">Verde: listo · Azul: cerrado en Caja · Amarillo: un solo turno · Rojo: falta</p>
            </div>

            <div className="space-y-2 border-t border-b border-white/5 py-2">
                <Label className="text-[10px] font-black uppercase text-amber-500">Efectivo por Cajas</Label>
                <div className="grid grid-cols-2 gap-2">
                    {CAJAS_BASE.map((caja) => (
                        <div key={caja}>
                            <Label className="text-[9px] font-bold text-muted-foreground">{caja}</Label>
                            <Input
                                placeholder="Ej: 50.000"
                                type="text"
                                inputMode="numeric"
                                value={formatearMiles(
                                    cajasGuardadas[caja] ?? (caja === 'Principal' ? formVenta.totalEfectivo : '')
                                )}
                                onChange={(e) => setMontoCaja(caja, e.target.value)}
                                className="h-9 text-sm rounded-xl mt-0.5"
                            />
                        </div>
                    ))}
                    <div>
                        <Label className="text-[9px] font-bold text-muted-foreground">Gastos/Salidas</Label>
                        <Input
                            placeholder="Ej: 10.000"
                            type="text"
                            inputMode="numeric"
                            value={formatearMiles(cajasGuardadas['Gastos/Salidas'])}
                            onChange={(e) => setMontoCaja('Gastos/Salidas', e.target.value)}
                            className="h-9 text-sm rounded-xl mt-0.5"
                        />
                    </div>
                </div>

                {cajasExtra.map((key) => (
                    <div key={key} className="grid grid-cols-2 gap-2 mt-1">
                        <div className="col-span-2">
                            <div className="flex items-center justify-between mb-0.5">
                                <Label className="text-[9px] font-bold text-muted-foreground">{key}</Label>
                                <button
                                    type="button"
                                    onClick={() => quitarCajaExtra(key)}
                                    className="text-[9px] text-rose-400 hover:text-rose-600 font-black transition-colors"
                                >
                                    ✕ quitar
                                </button>
                            </div>
                            <Input
                                type="text"
                                inputMode="numeric"
                                value={formatearMiles(cajasGuardadas[key])}
                                onChange={(e) => setMontoCaja(key, e.target.value)}
                                className="h-9 text-sm rounded-xl mt-0.5"
                            />
                        </div>
                    </div>
                ))}

                <div className="flex gap-1.5 mt-2">
                    <Input
                        value={cajaExtraNombre}
                        onChange={(e) => setCajaExtraNombre(e.target.value)}
                        placeholder="Nombre nueva caja (opcional)"
                        className="h-8 text-xs rounded-xl"
                    />
                    <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="h-8 rounded-xl px-2 text-xs font-black uppercase"
                        onClick={() => {
                            const name = cajaExtraNombre.trim();
                            if (name && !CAJAS_BASE.includes(name) && name !== 'Gastos/Salidas') {
                                setFormVentaLibre((prev) => ({ ...prev, cajas: { ...(prev.cajas || {}), [name]: 0 } }));
                                setCajaExtraNombre('');
                            }
                        }}
                    >
                        + Caja
                    </Button>
                </div>
            </div>

            <div className="space-y-2">
                <Label className="text-[10px] font-black uppercase text-indigo-500">Otros Medios de Pago</Label>
                <div className="grid grid-cols-3 gap-2">
                    <Input
                        placeholder="Nequi ($)"
                        type="number"
                        value={formVenta.totalNequi}
                        onChange={(e) => setFormVenta((p) => ({ ...p, totalNequi: e.target.value }))}
                        className="h-9 text-sm rounded-xl"
                    />
                    <Input
                        placeholder="Transf. ($)"
                        type="number"
                        value={formVenta.totalTransferencia}
                        onChange={(e) => setFormVenta((p) => ({ ...p, totalTransferencia: e.target.value }))}
                        className="h-9 text-sm rounded-xl"
                    />
                    <Input
                        placeholder="Crédito ($)"
                        type="number"
                        value={formVenta.totalCredito}
                        onChange={(e) => setFormVenta((p) => ({ ...p, totalCredito: e.target.value }))}
                        className="h-9 text-sm rounded-xl"
                    />
                </div>
            </div>

            <Input
                placeholder="Notas (opcional)"
                value={formVenta.notas}
                onChange={(e) => setFormVenta((p) => ({ ...p, notas: e.target.value }))}
                className="h-9 text-sm rounded-xl"
            />

            {yaCerradas.size > 0 && (
                <p className="rounded-xl bg-sky-50 dark:bg-sky-950 p-2 text-xs font-bold text-slate-900 dark:text-white">
                    Ya cerradas ese día en Caja: {[...yaCerradas.values()].map((c) => `${c.nombre} ${fmtPesos(c.monto)}`).join(' · ')}
                </p>
            )}

            {repetidas && (
                <div role="alert" className="space-y-2 rounded-2xl border-2 border-amber-500 bg-amber-50 dark:bg-amber-950 p-3 text-slate-900 dark:text-white">
                    <p className="text-sm font-black">{repetidas.join(', ')} ya cerró ese día. ¿Qué es lo que escribiste?</p>
                    <Button onClick={guardarOtroTurno} className="w-full h-auto min-h-11 whitespace-normal rounded-xl font-black">Es otro turno: sumar completo</Button>
                    <p className="text-xs">Solo si ese turno no se va a cerrar en Caja.</p>
                    <Button variant="outline" onClick={quitarRepetidas} className="w-full h-auto min-h-11 whitespace-normal rounded-xl font-black">Es la misma plata: no guardar esas</Button>
                    <Button variant="ghost" onClick={() => setRepetidas(null)} className="w-full h-10 rounded-xl font-bold">Cancelar</Button>
                </div>
            )}

            <Button
                onClick={registrarSinRepetir}
                size="sm"
                className="w-full rounded-xl text-white font-black text-xs h-10 shadow-lg bg-indigo-600 hover:bg-indigo-700"
            >
                <Plus className="w-4 h-4 mr-1" /> {editando ? 'Guardar corrección' : 'Registrar cierre del día'}
            </Button>

            {/* Historial al instante de ventas guardadas */}
            <div className="mt-4 pt-3 border-t border-slate-100 dark:border-white/5 space-y-2">
                <div className="flex items-center justify-between">
                    <Label className="text-[10px] font-black uppercase text-muted-foreground tracking-wider">
                        Historial de Cierres ({props.ventas?.length ? 'Guardados' : 'Registros'})
                    </Label>
                    <span className="text-[9px] font-bold text-slate-400">Actualizado al instante</span>
                </div>
                {(() => {
                    const localVentas = (() => {
                        try {
                            const raw = localStorage.getItem('dp_ventas_diarias');
                            return raw ? JSON.parse(raw) : [];
                        } catch {
                            return [];
                        }
                    })();

                    if (localVentas.length === 0) {
                        return (
                            <p className="text-[11px] text-slate-400 text-center py-2 italic bg-slate-50 dark:bg-white/5 rounded-xl border border-slate-100 dark:border-white/5">
                                No hay cierres registrados aún
                            </p>
                        );
                    }

                    const ultimas = [...localVentas].sort((a: any, b: any) => (b.fecha || '').localeCompare(a.fecha || '')).slice(0, 5);

                    return (
                        <div className="space-y-1.5">
                            {ultimas.map((vd: any, idx: number) => {
                                // El total guardado manda: las «Gastos/Salidas» restan, no suman.
                                const total = Number(vd.total) || 0;
                                const salidas = Number(vd.cajas?.['Gastos/Salidas']) || 0;
                                const totalOtros = (Number(vd.totalNequi) || 0) + (Number(vd.totalTransferencia) || 0) + (Number(vd.totalCredito) || 0);

                                return (
                                    <div
                                        key={vd.id || idx}
                                        className="flex items-center justify-between bg-slate-50 dark:bg-white/5 p-2.5 rounded-xl border border-slate-200/70 dark:border-white/5 text-xs"
                                    >
                                        <div className="min-w-0">
                                            <div className="flex items-center gap-1.5">
                                                <span className="font-black text-slate-800 dark:text-slate-200 text-xs">
                                                    📅 {vd.fecha}
                                                </span>
                                                <span className="text-[9px] font-bold px-1.5 py-0.2 bg-indigo-100 dark:bg-indigo-900/40 text-indigo-700 dark:text-indigo-300 rounded-md">
                                                    {vd.turno || 'Día Completo'}
                                                </span>
                                            </div>
                                            {vd.notas && (
                                                <p className="text-[10px] text-slate-400 truncate max-w-[200px] mt-0.5">
                                                    {vd.notas}
                                                </p>
                                            )}
                                        </div>
                                        <div className="text-right shrink-0">
                                            <span className="text-xs font-black text-emerald-600 dark:text-emerald-400 tabular-nums">
                                                {props.formatCurrency(total)}
                                            </span>
                                            <button type="button" onClick={() => corregir(vd)} className="ml-2 rounded-lg border border-slate-300 dark:border-slate-600 px-2 py-2 text-[11px] font-black">
                                                Ver y corregir
                                            </button>
                                            {(salidas > 0 || totalOtros > 0) && (
                                                <p className="text-[9px] text-slate-400">
                                                    Cajas: {props.formatCurrency(total - totalOtros + salidas)}
                                                    {totalOtros > 0 && ` · Dig: ${props.formatCurrency(totalOtros)}`}
                                                    {salidas > 0 && ` · Salidas: −${props.formatCurrency(salidas)}`}
                                                </p>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    );
                })()}
            </div>
        </div>
    );
}
