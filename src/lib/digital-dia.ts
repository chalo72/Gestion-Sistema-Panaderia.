/**
 * La plata de un día (efectivo por caja, y lo digital junto) llega por dos caminos: el cierre de cada caja y «Ventas del día».
 * Se lleva lo declarado por cada uno (aunque no se deposite) y a la Bóveda solo entra lo que
 * haga subir el mayor de los dos totales. Así no importa el orden ni cuántos turnos haya.
 */
const CLAVE = 'dp_digital_dia';

interface Dia {
    cierre: number;
    arqueo: number;
    turnos: string[];
}

const leer = (): Record<string, Dia> => {
    try {
        return JSON.parse(localStorage.getItem(CLAVE) || '{}');
    } catch {
        return {};
    }
};

/** Cuánto entraría, sin anotar nada. */
export function simularDigital(fecha: string, camino: 'cierre' | 'arqueo', monto: number, turno?: string): number {
    const dia = leer()[fecha] || { cierre: 0, arqueo: 0, turnos: [] };
    if (turno && dia.turnos.includes(turno)) return 0;
    const despues = { ...dia, [camino]: dia[camino] + Math.max(0, monto) };
    return Math.round((Math.max(despues.cierre, despues.arqueo) - Math.max(dia.cierre, dia.arqueo)) * 100) / 100;
}

/** Devuelve cuánto hay que depositar. Con `turno`, el mismo cierre no cuenta dos veces. */
export function declararDigital(fecha: string, camino: 'cierre' | 'arqueo', monto: number, turno?: string): number {
    const dias = leer();
    const dia = dias[fecha] || { cierre: 0, arqueo: 0, turnos: [] };
    if (turno && dia.turnos.includes(turno)) return 0;
    const antes = Math.max(dia.cierre, dia.arqueo);
    dia[camino] += Math.max(0, monto);
    if (turno) dia.turnos.push(turno);
    localStorage.setItem(CLAVE, JSON.stringify({ ...dias, [fecha]: dia }));
    return Math.round((Math.max(dia.cierre, dia.arqueo) - antes) * 100) / 100;
}
