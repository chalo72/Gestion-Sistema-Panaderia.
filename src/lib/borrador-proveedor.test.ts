import { describe, it, expect } from 'vitest';
import { mezclarCatalogo, mezclarDatos } from './borrador-proveedor';

const fila = (uid: string, precio: number) => ({ uid, productoId: `p-${uid}`, precio });

describe('borrador del proveedor', () => {
  it('abrir y cerrar sin tocar nada no devuelve el precio viejo', () => {
    const r = mezclarCatalogo([fila('a', 2000)], [fila('a', 1700)], [fila('a', 1700)]);
    expect(r).toEqual({ items: [fila('a', 2000)], descartados: 0 });
  });

  it('recupera lo que sí se editó si el dato real no cambió', () => {
    expect(mezclarCatalogo([fila('a', 1700)], [fila('a', 1900)], [fila('a', 1700)]).items).toEqual([fila('a', 1900)]);
  });

  it('si ambos cambiaron, gana el dato real y se avisa', () => {
    const r = mezclarCatalogo([fila('a', 2000)], [fila('a', 1900)], [fila('a', 1700)]);
    expect(r).toEqual({ items: [fila('a', 2000)], descartados: 1 });
  });

  it('suma productos nuevos del borrador y no revive los borrados', () => {
    const r = mezclarCatalogo([], [fila('a', 1700), fila('n', 500)], [fila('a', 1700)]);
    expect(r.items).toEqual([fila('n', 500)]);
  });

  it('un borrador antiguo (sin base) no pisa filas existentes', () => {
    expect(mezclarCatalogo([fila('a', 2000)], [fila('a', 1700), fila('n', 500)], undefined).items)
      .toEqual([fila('a', 2000), fila('n', 500)]);
  });

  it('los datos del proveedor siguen la misma regla', () => {
    const base = { nombre: 'A', telefono: '1' };
    expect(mezclarDatos({ nombre: 'A', telefono: '2' }, { nombre: 'B', telefono: '1' }, base))
      .toEqual({ nombre: 'B', telefono: '2' });
    expect(mezclarDatos({ nombre: 'A', telefono: '2' }, base, undefined)).toEqual({ nombre: 'A', telefono: '2' });
  });
});
