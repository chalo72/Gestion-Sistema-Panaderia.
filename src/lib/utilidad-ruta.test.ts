import { describe, it, expect } from 'vitest';
import { utilidadRuta, resumenDespacho, contextoRutaIA, type Despacho } from './rutas-reparto';

// 30 panes cargados a costo 500; tienda paga 1.000; casa en casa a 1.200
const despacho = (dejado: number, recogido: number, casa: number, extra: Partial<Despacho> = {}): Despacho => ({
  id: 'd', fecha: '2026-12-12', vendedor: 'Ana', rutaNombre: 'Limón', estado: 'liquidado',
  carga: [{ productoId: 'p', nombre: 'Pan', cantidad: 30, precioUnit: 1000, costoUnit: 500, precioPublico: 1200 }],
  paradas: [{ clienteId: 't', clienteNombre: 'Tienda', visitada: true, cobrado: 0, metodoCobro: 'efectivo',
    lineas: [{ productoId: 'p', nombre: 'Pan', dejado, recogido, motivo: 'sobrante', precioUnit: 1000, costoUnit: 500 }] }],
  ventasCasa: casa > 0 ? [{ id: 'v', hora: '10:00', productoId: 'p', nombre: 'Pan', cantidad: casa, precioUnit: 1200, costoUnit: 500, metodo: 'efectivo' }] : [],
  regreso: [], actualizadoEn: 1, ...extra,
});

describe('cuentas de la ruta (2026-12-12)', () => {
  it('el vendedor gana el 20% de TODA la venta (tiendas + casa en casa)', () => {
    const u = utilidadRuta(resumenDespacho(despacho(20, 0, 5)));
    // venta = 20×1000 + 5×1200 = 26.000 · costo = 25×500 = 12.500 · vendedor = 5.200
    expect(u.venta).toBe(26000);
    expect(u.costoPan).toBe(12500);
    expect(u.comisionVendedor).toBe(5200);
    expect(u.utilidad).toBe(8300);
    expect(u.veredicto).toBe('gano');
  });
  it('se puede cambiar el % del vendedor', () => {
    expect(utilidadRuta(resumenDespacho(despacho(20, 0, 0)), 10).comisionVendedor).toBe(2000);
  });
  it('si la utilidad sale negativa, dice que perdió y por qué', () => {
    const d = despacho(20, 0, 0);
    d.paradas[0].lineas[0].costoUnit = 900; d.carga[0].costoUnit = 900;
    const u = utilidadRuta(resumenDespacho(d));
    expect(u.veredicto).toBe('perdio');
    expect(u.motivos.join(' ')).toMatch(/costo|comisión/);
  });
  it('ganancia pequeña = término medio', () => {
    const d = despacho(20, 0, 0);
    d.paradas[0].lineas[0].costoUnit = 720; d.carga[0].costoUnit = 720;
    expect(utilidadRuta(resumenDespacho(d)).veredicto).toBe('medio');
  });
  it('sin ventas no inventa resultado', () => {
    expect(utilidadRuta(resumenDespacho(despacho(0, 0, 0))).veredicto).toBe('sin_ventas');
  });
  it('avisa cuando devolvieron mucho', () => {
    expect(utilidadRuta(resumenDespacho(despacho(20, 8, 0))).motivos.join(' ')).toMatch(/Devolvieron/);
  });
  it('el tendero se queda su 20% SOLO de lo vendido en tiendas (casa en casa no)', () => {
    // tiendas pagan 20.000 → al público 25.000 → tendero 5.000 · casa en casa 6.000 sin tendero
    const u = utilidadRuta(resumenDespacho(despacho(20, 0, 5)));
    expect(u.ventaTiendas).toBe(20000);
    expect(u.ventaTiendasPublico).toBe(25000);
    expect(u.parteTienda).toBe(5000);
    expect(u.ventaCasa).toBe(6000);
    expect(u.ventaAlPublico).toBe(31000);
    // lo que entra = 26.000; al tendero no se le vuelve a restar
    expect(u.utilidad).toBe(26000 - 12500 - 5200);
  });
  it('la gasolina se resta de tu utilidad', () => {
    const u = utilidadRuta(resumenDespacho(despacho(20, 0, 5)), 20, { gasolina: 15000 });
    expect(u.gasolina).toBe(15000);
    expect(u.utilidad).toBe(26000 - 12500 - 5200 - 15000);
    expect(u.veredicto).toBe('perdio');
    expect(u.motivos.join(' ')).toMatch(/gasolina/);
  });
  it('el contexto para la IA lleva los números reales', () => {
    const d = despacho(20, 0, 5);
    const r = resumenDespacho(d);
    const txt = contextoRutaIA(d, r, utilidadRuta(r));
    expect(txt).toContain('Ruta Limón');
    expect(txt).toContain('comisión vendedor 20% $5200');
  });
});
