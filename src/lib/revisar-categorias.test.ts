import { describe, it, expect } from 'vitest';
import { claveRevisado, revisarCategorias } from './revisar-categorias';
import { categoriasOrdenadas, esCategoriaDeInsumo } from './categorias-vista';

const cats = [
  { id: '1', nombre: 'Panes', color: '#000' },
  { id: '2', nombre: 'Mekatos', color: '#000' },
  { id: '3', nombre: 'INS: Harinas', color: '#000', tipo: 'insumo' },
] as any[];
const p = (id: string, nombre: string, categoria: string, extra: object = {}) =>
  ({ id, nombre, categoria, precioVenta: 1000, tipo: 'elaborado', ...extra }) as any;
const yupis = [p('1', 'Yupi Queso', 'Mekatos'), p('2', 'Yupi Limón', 'Mekatos'), p('3', 'Yupis Gigante', 'Mekatos')];

describe('revisar categorías', () => {
  it('marca el que se sale de sus parecidos y sugiere la mayoría', () => {
    const r = revisarCategorias([...yupis, p('4', 'Yupi Picante', 'Panes')], cats);
    expect(r.map(s => [s.producto.id, s.sugerida])).toEqual([['4', 'Mekatos']]);
  });

  it('sin mayoría clara no sugiere nada', () => {
    expect(revisarCategorias([p('1', 'Yupi A', 'Mekatos'), p('2', 'Yupi B', 'Panes')], cats)).toEqual([]);
  });

  it('señala categoría inexistente y productos de venta en insumos', () => {
    const r = revisarCategorias([p('1', 'Ponky', 'Borrada'), p('2', 'Chocolatina', 'INS: Harinas')], cats);
    expect(r.map(s => s.producto.id)).toEqual(['2', '1']);
  });

  it('"Está bien así" vale mientras no cambie la categoría', () => {
    const raro = p('4', 'Yupi Picante', 'Panes');
    const ok = new Set([claveRevisado(raro)]);
    expect(revisarCategorias([...yupis, raro], cats, ok)).toEqual([]);
  });

  it('la lista se ordena, sin repetidas por tilde y sin recetas', () => {
    const r = categoriasOrdenadas([{ nombre: 'Postobón' }, { nombre: 'Aguas' }, { nombre: 'postobon' }, { nombre: 'Mogolla', ingredientes: [] } as any]);
    expect(r.map(c => c.nombre)).toEqual(['Aguas', 'Postobón']);
  });

  it('solo es insumo si lo dice de verdad, no por empezar con "ins"', () => {
    expect(['INS: Harinas', 'Insumos', 'Instantáneos'].map(nombre => esCategoriaDeInsumo({ nombre }))).toEqual([true, true, false]);
  });
});
