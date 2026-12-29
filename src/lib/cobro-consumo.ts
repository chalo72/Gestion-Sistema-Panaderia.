/**
 * Cobrar en Consumo y Préstamos (2026-12-12, pedido de Gonzalo).
 *
 * Jairo (cliente de confianza) y Sorcela (trabajadora) pagaron y no había botón para
 * registrarlo. Aquí se calcula el pago: "Pagó todo" o "Abono" (parte), con el método.
 * Queda en `pagos` del crédito (y en el historial de la trabajadora), así se ve después
 * quién cobró, cuánto y cuándo. Lo pagado ya no se descuenta en Nómina (saldo 0 / estado pagado).
 */
import type { CreditoCliente, CreditoTrabajador, MetodoPago, PagoCredito } from '@/types';
import { nuevoEvento, conEvento } from '@/lib/historial-credito';

export const METODOS_COBRO: { valor: MetodoPago; etiqueta: string }[] = [
  { valor: 'efectivo', etiqueta: 'Efectivo' },
  { valor: 'nequi', etiqueta: 'Nequi' },
  { valor: 'daviplata', etiqueta: 'Daviplata' },
  { valor: 'transferencia', etiqueta: 'Transferencia' },
];

const r2 = (n: number) => Math.round(n * 100) / 100;
const pesos = (n: number) => `$${Math.round(n).toLocaleString('es-CO')}`;
const etiquetaMetodo = (m: MetodoPago) => METODOS_COBRO.find(x => x.valor === m)?.etiqueta ?? m;
const uid = () =>
  (typeof crypto !== 'undefined' && 'randomUUID' in crypto)
    ? crypto.randomUUID()
    : `p-${Date.now()}-${Math.random().toString(36).slice(2)}`;

/** Monto válido: mayor que 0, sin pasarse de lo que debe. null si no sirve. */
export function montoCobrable(monto: number, debe: number): number | null {
  if (!Number.isFinite(monto) || monto <= 0 || debe <= 0) return null;
  return r2(Math.min(monto, debe));
}

const notaPago = (monto: number, saldoAntes: number, metodo: MetodoPago) =>
  `${monto >= saldoAntes ? 'Pagó todo' : 'Abono'} ${pesos(monto)} en ${etiquetaMetodo(metodo).toLowerCase()}`;

/** Pago de una trabajadora sobre un consumo o préstamo. Devuelve los cambios a guardar. */
export function pagoTrabajador(
  c: CreditoTrabajador,
  montoPedido: number,
  metodo: MetodoPago,
  ahora: Date = new Date(),
): Partial<CreditoTrabajador> | null {
  const saldoAntes = Number(c.saldo) || 0;
  const monto = montoCobrable(montoPedido, saldoAntes);
  if (monto === null) return null;
  const saldo = r2(Math.max(0, saldoAntes - monto));
  const nota = notaPago(monto, saldoAntes, metodo);
  const pago: PagoCredito = { id: uid(), creditoId: c.id, monto, fecha: ahora.toISOString(), metodoPago: metodo, nota };
  const conHist = conEvento(
    { historial: c.historial } as { historial?: unknown },
    nuevoEvento('cobrado', `${nota} · queda debiendo ${pesos(saldo)}`, ahora),
  );
  return {
    saldo,
    estado: saldo <= 0 ? 'pagado' : c.estado,
    pagos: [...(c.pagos || []), pago],
    historial: conHist.historial as CreditoTrabajador['historial'],
  };
}

/** Al corregir el valor, lo ya abonado sigue descontado. */
export function saldoTrasEditar(c: CreditoTrabajador, monto: number): { monto: number; saldo: number; estado: CreditoTrabajador['estado'] } {
  if (c.estado !== 'activo') return { monto, saldo: 0, estado: c.estado };
  const abonado = Math.max(0, (Number(c.monto) || 0) - (Number(c.saldo) || 0));
  const saldo = r2(Math.max(0, monto - abonado));
  return { monto, saldo, estado: saldo > 0 ? 'activo' : 'pagado' };
}

/** Separa los consumos en sin pagar y pagados, con sus totales (los abonos cuentan como pagado). */
export function dividirPorPago(creditos: CreditoTrabajador[]) {
  const sinPagar = creditos.filter(c => c.estado === 'activo' && (Number(c.saldo) || 0) > 0);
  const pagados = creditos.filter(c => !sinPagar.includes(c));
  const totalSinPagar = r2(sinPagar.reduce((s, c) => s + (Number(c.saldo) || 0), 0));
  const total = r2(creditos.reduce((s, c) => s + (Number(c.monto) || 0), 0));
  return { sinPagar, pagados, totalSinPagar, totalPagado: r2(total - totalSinPagar), total };
}

/** Un solo pago repartido entre varios consumos, del más viejo al más nuevo. */
export function pagoVarios(
  creditos: CreditoTrabajador[],
  montoPedido: number,
  metodo: MetodoPago,
  ahora: Date = new Date(),
): { credito: CreditoTrabajador; cambios: Partial<CreditoTrabajador> }[] {
  let resto = montoPedido;
  const out: { credito: CreditoTrabajador; cambios: Partial<CreditoTrabajador> }[] = [];
  for (const c of [...creditos].sort((a, b) => String(a.fecha).localeCompare(String(b.fecha)))) {
    const cambios = pagoTrabajador(c, resto, metodo, ahora);
    if (!cambios) continue;
    resto = r2(resto - (Number(c.saldo) - Number(cambios.saldo)));
    out.push({ credito: c, cambios });
  }
  return out;
}

/**
 * Pago de un cliente de confianza: se reparte en sus créditos activos, del más viejo al
 * más nuevo. Devuelve los cambios a guardar en cada crédito tocado.
 */
export function pagoCliente(
  creditos: CreditoCliente[],
  clienteId: string,
  montoPedido: number,
  metodo: MetodoPago,
  ahora: Date = new Date(),
): { id: string; cambios: Partial<CreditoCliente> }[] {
  const activos = creditos
    .filter(c => c.clienteId === clienteId && c.estado === 'activo' && (Number(c.saldo) || 0) > 0)
    .sort((a, b) => String(a.fecha || a.createdAt).localeCompare(String(b.fecha || b.createdAt)));
  const debe = r2(activos.reduce((s, c) => s + (Number(c.saldo) || 0), 0));
  let resto = montoCobrable(montoPedido, debe);
  if (resto === null) return [];
  const pagaTodo = resto >= debe;
  const out: { id: string; cambios: Partial<CreditoCliente> }[] = [];
  for (const c of activos) {
    if (resto <= 0) break;
    const saldoAntes = Number(c.saldo) || 0;
    const parte = r2(Math.min(resto, saldoAntes));
    resto = r2(resto - parte);
    const saldo = r2(saldoAntes - parte);
    const nota = `${pagaTodo ? 'Pagó todo' : 'Abono'} ${pesos(parte)} en ${etiquetaMetodo(metodo).toLowerCase()}`;
    out.push({
      id: c.id,
      cambios: {
        saldo,
        estado: saldo <= 0 ? 'pagado' : c.estado,
        pagos: [...(c.pagos || []), { id: uid(), creditoId: c.id, monto: parte, fecha: ahora.toISOString(), metodoPago: metodo, nota }],
      },
    });
  }
  return out;
}

/** Últimos pagos de un cliente (de todos sus créditos, también los ya pagados), más reciente primero. */
export function ultimosPagosCliente(creditos: CreditoCliente[], clienteId: string, max = 3): PagoCredito[] {
  return creditos
    .filter(c => c.clienteId === clienteId)
    .flatMap(c => c.pagos || [])
    .filter(p => (Number(p.monto) || 0) > 0)
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)))
    .slice(0, max);
}
