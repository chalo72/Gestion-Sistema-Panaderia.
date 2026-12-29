/**
 * Qué falta por registrar: días sin ninguna venta anotada, turnos que faltan y cajas que
 * quedaron abiertas. Mira los últimos 7 días completos (hoy no: todavía se está vendiendo).
 */
import { dia } from '@/lib/capital-funcionar';
import { diaDeLaCaja } from '@/lib/fecha-local';

export const DIAS_REVISADOS = 7;
type Turno = 'mañana' | 'tarde-noche';
interface Caja { estado: string; turno?: string; cajaNombre?: string; fechaApertura?: string; fechaCierre?: string; totalVentas?: number; montoCierre?: number; montoApertura?: number }
interface Venta { fecha: string; turno?: string; total?: number }
export interface Pendiente { fecha: string; tipo: 'dia' | 'turno' | 'abierta'; texto: string; turno?: Turno }

const turnosDe = (turno?: string): Turno[] =>
    turno === 'Mañana' ? ['mañana'] : turno === 'Tarde' || turno === 'Noche' || turno === 'Tarde-Noche' ? ['tarde-noche'] : ['mañana', 'tarde-noche'];

/** Una caja cerrada sin venta ni plata de más no cuenta como registrada (puede haberla cerrado el sistema). */
const tieneVenta = (c: Caja) => (Number(c.totalVentas) || 0) > 0 || (Number(c.montoCierre) || 0) > (Number(c.montoApertura) || 0);

/** La hora manda sobre la etiqueta «Mañana»: a veces queda heredada de otro turno. */
function turnosDeCaja(c: Caja): Turno[] {
    const abre = new Date(c.fechaApertura || '');
    if (Number.isNaN(abre.getTime()) || (c.turno && c.turno !== 'Mañana')) return turnosDe(c.turno);
    if (abre.getHours() >= 14) return ['tarde-noche'];
    // Abierta en la mañana y cerrada ya de noche el mismo día: cubrió todo el día.
    const cierra = new Date(c.fechaCierre || '');
    const todoElDia = cierra.toDateString() === abre.toDateString() && cierra.getHours() >= 19;
    return todoElDia ? ['mañana', 'tarde-noche'] : ['mañana'];
}

export function registroPendiente(cajas: Caja[], ventas: Venta[], hoy: string, sinAbrir: string[] = [], ahora = Date.now()): Pendiente[] {
    const fin = dia(hoy);
    const anotado = new Map<number, Set<Turno>>();
    let primero = fin;
    const anotar = (d: number, turnos: Turno[]) => {
        if (!d) return;
        primero = Math.min(primero, d);
        const s = anotado.get(d) || new Set<Turno>();
        turnos.forEach((t) => s.add(t));
        anotado.set(d, s);
    };
    const cerradas = cajas.filter((c) => c.estado === 'cerrada');
    cerradas.filter(tieneVenta).forEach((c) => anotar(dia(diaDeLaCaja(c)), turnosDeCaja(c)));
    ventas.filter((v) => (Number(v.total) || 0) > 0).forEach((v) => anotar(dia(v.fecha), turnosDe(v.turno)));
    const enCero = new Set(cerradas.filter((c) => !tieneVenta(c)).map((c) => dia(diaDeLaCaja(c))).filter(Boolean));
    enCero.forEach((d) => { primero = Math.min(primero, d); });

    // Turnos que se usan de costumbre: los que salen en 6 de cada 10 días anotados de las dos últimas semanas.
    const recientes = [...anotado].filter(([d]) => d >= fin - 14 && d < fin).map(([, s]) => s);
    const costumbre = (['mañana', 'tarde-noche'] as Turno[]).filter(
        (t) => recientes.length >= 5 && recientes.filter((s) => s.has(t)).length >= recientes.length * 0.6,
    );

    const abiertas = cajas.filter((c) => c.estado === 'abierta' && !!diaDeLaCaja(c) && diaDeLaCaja(c) < hoy && ahora - new Date(c.fechaApertura || 0).getTime() > 16 * 3600000);
    const conAbierta = new Set(abiertas.map((c) => dia(diaDeLaCaja(c))));
    const lista: Pendiente[] = abiertas.map((c) => ({
        fecha: diaDeLaCaja(c), tipo: 'abierta', texto: `Quedó sin cerrar la caja${c.cajaNombre ? ` «${c.cajaNombre}»` : ''}`,
    }));

    for (let d = fin - 1; d >= Math.max(fin - DIAS_REVISADOS, primero); d--) {
        const fecha = new Date(d * 86400000).toISOString().slice(0, 10);
        if (sinAbrir.includes(fecha) || conAbierta.has(d)) continue;
        const turnos = anotado.get(d);
        const cero = enCero.has(d) ? ' (hay una caja cerrada en $0)' : '';
        if (!turnos) lista.push({ fecha, tipo: 'dia', texto: `No hay ninguna venta anotada${cero}` });
        else costumbre.filter((t) => !turnos.has(t)).forEach((t) => lista.push({ fecha, tipo: 'turno', turno: t, texto: `Falta el turno de la ${t === 'mañana' ? 'mañana' : 'tarde o noche'}${cero}` }));
    }
    return lista.sort((a, b) => b.fecha.localeCompare(a.fecha));
}
