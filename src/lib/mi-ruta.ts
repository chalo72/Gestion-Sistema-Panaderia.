/**
 * «Mi ruta» del repartidor (2026-12-18, pedido de Gonzalo).
 *
 * El repartidor anota en el celular, tienda por tienda, cuánto dejó, cuánto le devolvieron
 * y cuánto le pagaron. Lógica pura (sin React) para poder probarla.
 *
 * PRIVACIDAD: el modelo de vista (`vistaRepartidor`) NO lleva costos, ganancia, comisión ni márgenes.
 */
import {
  agruparPorPueblo, creditoParada, horaLocal, netoParada, resumenDespacho, sincronizarLineasConCarga,
  type Despacho, type EstadoDespacho, type MetodoCobro, type MotivoRecogida, type ParadaDespacho,
} from '@/lib/rutas-reparto';

const num = (v: unknown): number => {
  const x = Number(v);
  return Number.isFinite(x) ? x : 0;
};
const redondear = (v: number) => Math.round(v * 100) / 100;

/** minúsculas, sin tildes y sin espacios de más. */
export function normalizarNombre(s: string | undefined | null): string {
  return String(s || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

/** ¿El vendedor del despacho es este usuario? Tolera tildes, mayúsculas y nombres partidos ("leyder" ~ "Leyder Guzmán"). */
export function esMismoVendedor(vendedor: string | undefined | null, usuario: string | undefined | null): boolean {
  const a = normalizarNombre(vendedor);
  const b = normalizarNombre(usuario);
  if (!a || !b) return false;
  if (a === b) return true;
  // Uno contiene al otro como palabras completas ("leyder" dentro de "leyder guzman")
  const pa = a.split(' ');
  const pb = b.split(' ');
  const [corto, largo] = pa.length <= pb.length ? [pa, pb] : [pb, pa];
  for (let i = 0; i + corto.length <= largo.length; i++) {
    if (corto.every((t, j) => t === largo[i + j])) return true;
  }
  // Mismo primer nombre (≥3 letras): "Leyder G." ~ "Leyder Guzman"
  return pa[0].length >= 3 && pa[0] === pb[0];
}

/**
 * Despachos que ve el usuario en «Mi ruta».
 *  - Jefe (ADMIN/GERENTE): todos los no liquidados, del más nuevo al más viejo.
 *  - Repartidor: los suyos de hoy; si no tiene de hoy, el más reciente no liquidado.
 */
export function despachosDelUsuario(despachos: Despacho[], usuario: string, esJefe: boolean, hoy: string): Despacho[] {
  const orden = (a: Despacho, b: Despacho) => (b.fecha.localeCompare(a.fecha)) || (num(b.actualizadoEn) - num(a.actualizadoEn));
  if (esJefe) return despachos.filter(d => d.estado !== 'liquidado').sort(orden);
  const mios = despachos.filter(d => esMismoVendedor(d.vendedor, usuario)).sort(orden);
  const deHoy = mios.filter(d => d.fecha === hoy);
  if (deHoy.length > 0) return deHoy;
  const abierto = mios.find(d => d.estado !== 'liquidado');
  return abierto ? [abierto] : [];
}

/** Panes de este tipo que siguen en el carro: carga − dejado − casa en casa + recogido. */
export function enElCarro(d: Despacho, productoId: string): number {
  const f = resumenDespacho(d).filas.find(x => x.productoId === productoId);
  return f ? f.esperadoRegreso : 0;
}

/** Lo máximo que se le puede dejar a esta tienda de este pan (lo del carro + lo que ya se le anotó). */
export function maxDejado(d: Despacho, clienteId: string, productoId: string): number {
  const p = d.paradas.find(x => x.clienteId === clienteId);
  const ya = num(p?.lineas.find(l => l.productoId === productoId)?.dejado);
  return Math.max(0, enElCarro(d, productoId) + ya);
}

/** Cambia una parada sin mutar el despacho. */
export function actualizarParada(d: Despacho, clienteId: string, fn: (p: ParadaDespacho) => ParadaDespacho): Despacho {
  return { ...d, paradas: d.paradas.map(p => (p.clienteId === clienteId ? fn(p) : p)) };
}

/**
 * Cambia «Le dejé» / «Me devolvió» / motivo de un pan en una tienda.
 * Marca la tienda como visitada (y la hora, si no la tenía). «Le dejé» no pasa lo que hay en el carro.
 * Si la tienda ya había «pagado todo», lo cobrado sigue al nuevo valor.
 */
export function actualizarLinea(
  d0: Despacho, clienteId: string, productoId: string,
  cambios: { dejado?: number; recogido?: number; motivo?: MotivoRecogida },
  hora: string = horaLocal(),
): Despacho {
  const d = sincronizarLineasConCarga(d0);
  const tope = maxDejado(d, clienteId, productoId);
  return actualizarParada(d, clienteId, p => {
    const netoAntes = netoParada(p);
    const lineas = p.lineas.map(l => {
      if (l.productoId !== productoId) return l;
      const nuevo = { ...l };
      if (cambios.dejado !== undefined) nuevo.dejado = Math.min(tope, Math.max(0, Math.floor(num(cambios.dejado))));
      if (cambios.recogido !== undefined) nuevo.recogido = Math.max(0, Math.floor(num(cambios.recogido)));
      if (cambios.motivo) nuevo.motivo = cambios.motivo;
      return nuevo;
    });
    const sig: ParadaDespacho = { ...p, lineas, visitada: true, hora: p.hora || hora };
    const pagabaTodo = netoAntes > 0 && num(p.cobrado) === redondear(netoAntes);
    if (pagabaTodo) sig.cobrado = Math.max(0, redondear(netoParada(sig)));
    return sig;
  });
}

export type TipoCobro = 'todo' | 'parte' | 'fiado';

/** «Pagó todo» = neto · «Pagó una parte» = el monto escrito · «Quedó fiado» = 0. */
export function aplicarCobro(p: ParadaDespacho, tipo: TipoCobro, monto = 0): ParadaDespacho {
  const neto = Math.max(0, redondear(netoParada(p)));
  const cobrado = tipo === 'todo' ? neto : tipo === 'fiado' ? 0 : Math.max(0, redondear(num(monto)));
  return { ...p, cobrado, visitada: true, hora: p.hora || horaLocal() };
}

/** Qué botón de pago corresponde a lo anotado (null si aún no hay venta ni cobro). */
export function tipoCobroActual(p: ParadaDespacho): TipoCobro | null {
  const neto = Math.max(0, redondear(netoParada(p)));
  const c = num(p.cobrado);
  if (neto <= 0 && c <= 0) return null;
  if (c <= 0) return 'fiado';
  if (c >= neto) return 'todo';
  return 'parte';
}

// ─── Modelo de vista SIN costos ─────────────────────────────────────────────

export interface LineaVista {
  productoId: string;
  nombre: string;
  dejado: number;
  recogido: number;
  motivo: MotivoRecogida;
  precioUnit: number; // precio de venta a la tienda
  enCarro: number;
  maxDejado: number;
}
export interface ParadaVista {
  clienteId: string;
  clienteNombre: string;
  pueblo?: string;
  visitada: boolean;
  hora?: string;
  lineas: LineaVista[];
  panesVendidos: number;
  neto: number;
  cobrado: number;
  metodoCobro: MetodoCobro;
  debe: number;
  tipoCobro: TipoCobro | null;
}
export interface VistaRepartidor {
  id: string;
  rutaNombre: string;
  vendedor: string;
  fecha: string;
  estado: EstadoDespacho;
  soloLectura: boolean;
  visitadas: number;
  totalTiendas: number;
  grupos: { pueblo: string; paradas: ParadaVista[] }[];
  efectivoEntregar: number;
  efectivoTiendas: number;
  efectivoCasa: number;
  panesEnCarro: number;
}

export function vistaRepartidor(d0: Despacho): VistaRepartidor {
  const d = sincronizarLineasConCarga(d0);
  const r = resumenDespacho(d);
  const carro = new Map(r.filas.map(f => [f.productoId, f.esperadoRegreso]));
  const paradas: ParadaVista[] = d.paradas.map(p => ({
    clienteId: p.clienteId,
    clienteNombre: p.clienteNombre,
    pueblo: p.pueblo,
    visitada: !!p.visitada,
    hora: p.hora,
    lineas: p.lineas.map(l => ({
      productoId: l.productoId,
      nombre: l.nombre,
      dejado: num(l.dejado),
      recogido: num(l.recogido),
      motivo: l.motivo || 'sobrante',
      precioUnit: num(l.precioUnit),
      enCarro: carro.get(l.productoId) ?? 0,
      maxDejado: Math.max(0, (carro.get(l.productoId) ?? 0) + num(l.dejado)),
    })),
    panesVendidos: p.lineas.reduce((s, l) => s + num(l.dejado) - num(l.recogido), 0),
    neto: redondear(netoParada(p)),
    cobrado: num(p.cobrado),
    metodoCobro: p.metodoCobro || 'efectivo',
    debe: creditoParada(p),
    tipoCobro: tipoCobroActual(p),
  }));
  const grupos = agruparPorPueblo(paradas);
  return {
    id: d.id,
    rutaNombre: d.rutaNombre,
    vendedor: d.vendedor,
    fecha: d.fecha,
    estado: d.estado,
    soloLectura: d.estado === 'liquidado',
    visitadas: r.tiendasVisitadas,
    totalTiendas: r.tiendasTotal,
    grupos,
    efectivoEntregar: r.cobradoEfectivo,
    efectivoTiendas: redondear(r.cobradoEfectivo - r.ventaCasaEfectivo),
    efectivoCasa: r.ventaCasaEfectivo,
    panesEnCarro: r.filas.reduce((s, f) => s + Math.max(0, f.esperadoRegreso), 0),
  };
}
