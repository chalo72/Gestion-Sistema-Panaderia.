/**
 * Qué falta por registrar: días sin ninguna venta anotada, turnos que faltan y cajas que
 * quedaron abiertas. Mira los últimos 7 días completos (hoy no: todavía se está vendiendo).
 */
import { dia } from '@/lib/capital-funcionar';
import { diaDeLaCaja } from '@/lib/fecha-local';

export const DIAS_REVISADOS = 7;
type Turno = 'mañana' | 'tarde-noche';
interface Caja { estado: string; turno?: string; cajaNombre?: string; fechaApertura?: string; fechaCierre?: string }
interface Venta { fecha: string; turno?: string; total?: number }
export interface Pendiente { fecha: string; tipo: 'dia' | 'turno' | 'abierta'; texto: string }

const turnosDe = (turno?: string): Turno[] =>
    turno === 'Mañana' ? ['mañana'] : turno === 'Tarde' || turno === 'Noche' || turno === 'Tarde-Noche' ? ['tarde-noche'] : ['mañana', 'tarde-noche'];

export function registroPendiente(cajas: Caja[], ventas: Venta[], hoy: string, sinAbrir: string[] = [], ahora = Date.now()): Pendiente[] {
    const fin = dia(hoy);
    const anotado = new Map<number, Set<Turno>>();
    let primero = fin;
    const anotar = (d: number, turno?: string) => {
        if (!d) return;
        primero = Math.min(primero, d);
        const s = anotado.get(d) || new Set<Turno>();
        turnosDe(turno).forEach((t) => s.add(t));
        anotado.set(d, s);
    };
    cajas.filter((c) => c.estado === 'cerrada').forEach((c) => anotar(dia(diaDeLaCaja(c)), c.turno));
    ventas.filter((v) => (Number(v.total) || 0) > 0).forEach((v) => anotar(dia(v.fecha), v.turno));

    // Turnos que se usan de costumbre: los que salen en 6 de cada 10 días anotados de las dos últimas semanas.
    const recientes = [...anotado].filter(([d]) => d >= fin - 14 && d < fin).map(([, s]) => s);
    const costumbre = (['mañana', 'tarde-noche'] as Turno[]).filter(
        (t) => recientes.length >= 5 && recientes.filter((s) => s.has(t)).length >= recientes.length * 0.6,
    );

    const abiertas = cajas.filter((c) => c.estado === 'abierta' && diaDeLaCaja(c) < hoy && ahora - new Date(c.fechaApertura || 0).getTime() > 16 * 3600000);
    const conAbierta = new Set(abiertas.map((c) => dia(diaDeLaCaja(c))));
    const lista: Pendiente[] = abiertas.map((c) => ({
        fecha: diaDeLaCaja(c), tipo: 'abierta', texto: `Quedó sin cerrar la caja${c.cajaNombre ? ` «${c.cajaNombre}»` : ''}`,
    }));

    for (let d = fin - 1; d >= Math.max(fin - DIAS_REVISADOS, primero); d--) {
        const fecha = new Date(d * 86400000).toISOString().slice(0, 10);
        if (sinAbrir.includes(fecha) || conAbierta.has(d)) continue;
        const turnos = anotado.get(d);
        if (!turnos) lista.push({ fecha, tipo: 'dia', texto: 'No hay ninguna venta anotada' });
        else costumbre.filter((t) => !turnos.has(t)).forEach((t) => lista.push({ fecha, tipo: 'turno', texto: `Falta el turno de la ${t === 'mañana' ? 'mañana' : 'tarde o noche'}` }));
    }
    return lista.sort((a, b) => b.fecha.localeCompare(a.fecha));
}
