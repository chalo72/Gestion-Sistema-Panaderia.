/** Un cierre de Venta del Día, renglón por renglón: cajas, suma, gastos que restan y total. */
interface Cierre {
    total?: number; totalEfectivo?: number; totalNequi?: number; totalTransferencia?: number; totalCredito?: number;
    cajas?: Record<string, number | string>;
}

const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;

export function DetalleCierre({ v }: { v: Cierre }) {
    const cajas = Object.entries(v.cajas || {});
    const entradas = [
        ...(cajas.length ? cajas.filter(([k]) => k !== 'Gastos/Salidas') : [['Efectivo', v.totalEfectivo]]),
        ['Nequi', v.totalNequi], ['Transferencia', v.totalTransferencia], ['Crédito', v.totalCredito],
    ].map(([k, m]) => [String(k), Number(m) || 0] as const).filter(([, m]) => m);
    const gastos = Number(v.cajas?.['Gastos/Salidas']) || 0;
    const suma = entradas.reduce((s, [, m]) => s + m, 0);
    const fila = 'flex justify-between gap-2 px-3 py-1.5';

    return (
        <div className="divide-y divide-slate-200 text-sm text-slate-900 tabular-nums" data-detalle-cierre>
            {entradas.map(([k, m]) => (
                <p key={k} className={fila}><span className="font-bold">{k}</span><span className="font-black">{pesos(m)}</span></p>
            ))}
            {gastos > 0 && (
                <>
                    <p className={`${fila} bg-slate-100 font-black`}><span>Suma antes de gastos</span><span>{pesos(suma)}</span></p>
                    <p className={`${fila} font-black text-rose-700`}><span>Gastos/Salidas</span><span>−{pesos(gastos)}</span></p>
                </>
            )}
            <p className={`${fila} text-base font-black`}><span>Total</span><span>{pesos(Number(v.total) || 0)}</span></p>
        </div>
    );
}
