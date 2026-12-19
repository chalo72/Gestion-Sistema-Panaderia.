import { describe, it, expect } from 'vitest';
import type { Despacho } from './rutas-reparto';
import {
  esMismoVendedor, despachosDelUsuario, enElCarro, maxDejado, actualizarLinea, aplicarCobro,
  tipoCobroActual, vistaRepartidor,
} from './mi-ruta';
import { creditoParada } from './rutas-reparto';

// Escenario de Gonzalo (2026-12-18): 5 panes de cada uno en el carro, dos tiendas.
const carga = ['Pan A', 'Pan B'].map((nombre, i) => ({ productoId: 'p' + i, nombre, cantidad: 5, precioUnit: 1000, costoUnit: 600, precioPublico: 1250 }));
const parada = (id: string, pueblo?: string) => ({ clienteId: id, clienteNombre: 'Tienda ' + id, pueblo, visitada: false, cobrado: 0, metodoCobro: 'efectivo' as const, lineas: [] });
const base = (extra: Partial<Despacho> = {}): Despacho => ({
  id: 'd1', fecha: '2026-12-18', vendedor: 'Leyder Guzmán', rutaNombre: 'Limón', estado: 'en_ruta', carga,
  paradas: [parada('t1', 'Momil'), parada('t2', 'Momil'), parada('t3', 'Chimá')],
  ventasCasa: [], regreso: [], actualizadoEn: 1, ...extra,
});

describe('esMismoVendedor', () => {
  it('tolera tildes, mayúsculas y nombre parcial', () => {
    expect(esMismoVendedor('Leyder Guzmán', 'leyder')).toBe(true);
    expect(esMismoVendedor('LEYDER GUZMAN', 'Leyder Guzmán')).toBe(true);
    expect(esMismoVendedor('Leyder', 'Leyder Guzman')).toBe(true);
    expect(esMismoVendedor('José Pérez', 'jose')).toBe(true);
  });
  it('no confunde con otro vendedor ni con vacío', () => {
    expect(esMismoVendedor('Leyder Guzmán', 'Carlos')).toBe(false);
    expect(esMismoVendedor('', 'Leyder')).toBe(false);
    expect(esMismoVendedor('Ana', 'Anabel')).toBe(false);
  });
});

describe('despachosDelUsuario', () => {
  const lista: Despacho[] = [
    base({ id: 'hoy', fecha: '2026-12-18' }),
    base({ id: 'ayer', fecha: '2026-12-17', estado: 'liquidado' }),
    base({ id: 'otro', vendedor: 'Carlos', fecha: '2026-12-18' }),
    base({ id: 'viejo-abierto', fecha: '2026-12-10' }),
  ];
  it('repartidor: solo los suyos de hoy', () => {
    expect(despachosDelUsuario(lista, 'leyder', false, '2026-12-18').map(d => d.id)).toEqual(['hoy']);
  });
  it('repartidor sin ruta hoy: el más reciente no liquidado', () => {
    expect(despachosDelUsuario(lista, 'Leyder', false, '2026-12-20').map(d => d.id)).toEqual(['hoy']);
    expect(despachosDelUsuario(lista, 'Pedro', false, '2026-12-18')).toEqual([]);
  });
  it('jefe: todos los no liquidados', () => {
    expect(despachosDelUsuario(lista, 'Gonzalo', true, '2026-12-18').map(d => d.id).sort()).toEqual(['hoy', 'otro', 'viejo-abierto']);
  });
});

describe('carro y líneas', () => {
  it('actualiza sin mutar, marca visitada y hora', () => {
    const d = base();
    const d2 = actualizarLinea(d, 't1', 'p0', { dejado: 3 }, '09:15');
    expect(d.paradas[0].lineas).toEqual([]);
    expect(d.paradas[0].visitada).toBe(false);
    const p = d2.paradas[0];
    expect(p.visitada).toBe(true);
    expect(p.hora).toBe('09:15');
    expect(p.lineas.find(l => l.productoId === 'p0')?.dejado).toBe(3);
    // no toca otras tiendas
    expect(d2.paradas[1].visitada).toBe(false);
  });
  it('en el carro = carga − dejado − casa en casa + recogido', () => {
    let d = actualizarLinea(base(), 't1', 'p0', { dejado: 3 }, '09:00');
    d = actualizarLinea(d, 't2', 'p0', { recogido: 1 }, '09:30');
    d = { ...d, ventasCasa: [{ id: 'v', hora: '10:00', productoId: 'p0', nombre: 'Pan A', cantidad: 1, precioUnit: 1250, costoUnit: 600, metodo: 'efectivo' }] };
    expect(enElCarro(d, 'p0')).toBe(5 - 3 - 1 + 1);
    expect(maxDejado(d, 't1', 'p0')).toBe(2 + 3);
    expect(maxDejado(d, 't2', 'p0')).toBe(2);
  });
  it('«Le dejé» no puede pasar lo que hay en el carro ni bajar de 0', () => {
    let d = actualizarLinea(base(), 't1', 'p0', { dejado: 4 }, '09:00');
    d = actualizarLinea(d, 't2', 'p0', { dejado: 9 }, '09:10');
    expect(d.paradas[1].lineas.find(l => l.productoId === 'p0')?.dejado).toBe(1);
    d = actualizarLinea(d, 't2', 'p0', { dejado: -3 }, '09:10');
    expect(d.paradas[1].lineas.find(l => l.productoId === 'p0')?.dejado).toBe(0);
  });
});

describe('cobro', () => {
  const conVenta = () => actualizarLinea(actualizarLinea(base(), 't1', 'p0', { dejado: 3 }, '09:00'), 't1', 'p1', { dejado: 2 }, '09:00');
  it('pagó todo / parte / fiado', () => {
    const p = conVenta().paradas[0]; // neto 5.000
    const todo = aplicarCobro(p, 'todo');
    expect(todo.cobrado).toBe(5000);
    expect(creditoParada(todo)).toBe(0);
    expect(tipoCobroActual(todo)).toBe('todo');
    const parte = aplicarCobro(p, 'parte', 2000);
    expect(parte.cobrado).toBe(2000);
    expect(creditoParada(parte)).toBe(3000);
    expect(tipoCobroActual(parte)).toBe('parte');
    const fiado = aplicarCobro(p, 'fiado');
    expect(fiado.cobrado).toBe(0);
    expect(creditoParada(fiado)).toBe(5000);
    expect(tipoCobroActual(fiado)).toBe('fiado');
  });
  it('si ya pagó todo y cambia lo dejado, lo cobrado sigue al nuevo valor', () => {
    let d = conVenta();
    d = { ...d, paradas: d.paradas.map((x, i) => (i === 0 ? aplicarCobro(x, 'todo') : x)) };
    d = actualizarLinea(d, 't1', 'p0', { recogido: 1 }, '09:05');
    expect(d.paradas[0].cobrado).toBe(4000);
  });
});

describe('vistaRepartidor', () => {
  it('agrupa por pueblo, resume efectivo y pan del carro', () => {
    let d = actualizarLinea(base(), 't1', 'p0', { dejado: 3 }, '09:00');
    d = { ...d, paradas: d.paradas.map((x, i) => (i === 0 ? aplicarCobro(x, 'todo') : x)) };
    const v = vistaRepartidor(d);
    expect(v.grupos.map(g => g.pueblo)).toEqual(['Momil', 'Chimá']);
    expect(v.visitadas).toBe(1);
    expect(v.totalTiendas).toBe(3);
    expect(v.efectivoEntregar).toBe(3000);
    expect(v.panesEnCarro).toBe(10 - 3);
    expect(v.grupos[0].paradas[0].neto).toBe(3000);
  });
  it('el repartidor NO recibe costos, ganancia ni comisión', () => {
    const d = actualizarLinea(base(), 't1', 'p0', { dejado: 3 }, '09:00');
    const texto = JSON.stringify(vistaRepartidor(d)).toLowerCase();
    expect(texto).not.toMatch(/costo|ganancia|utilidad|comision|margen/);
  });
  it('liquidado queda solo lectura', () => {
    expect(vistaRepartidor(base({ estado: 'liquidado' })).soloLectura).toBe(true);
  });
});
