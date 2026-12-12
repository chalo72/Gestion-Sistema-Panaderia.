import { describe, it, expect } from 'vitest';
import { CATEGORIAS_DEFAULT } from '@/lib/seed-data';
import type { Categoria } from '@/types';
import { esListaDeFabrica, unirCategorias } from './unir-categorias';

const c = (nombre: string, tipo: 'venta' | 'insumo' = 'venta'): Categoria => ({ id: nombre, nombre, tipo } as Categoria);
const nombres = (r: { categorias: { nombre: string }[] }) => r.categorias.map(x => x.nombre);

describe('unirCategorias', () => {
  it('la lista de fábrica (PC sin nube) no borra Postobón ni Cocacola de la nube', () => {
    const pc = { categorias: CATEGORIAS_DEFAULT };
    const nube = { categorias: [c('Panes'), c('Postobón'), c('Cocacola')], categoriasBorradas: ['Pastelería'] };
    const r = unirCategorias(pc, nube);
    // queda la lista real tal cual: no se le meten las de fábrica que Gonzalo ya había quitado
    expect(nombres(r)).toEqual(['Panes', 'Postobón', 'Cocacola']);
    expect(unirCategorias(nube, pc).categorias.map(x => x.nombre)).toEqual(['Panes', 'Postobón', 'Cocacola']);
  });

  it('una categoría nueva en un aparato y otra en la nube: quedan las dos', () => {
    const r = unirCategorias({ categorias: [c('Postobón'), c('Colanta')] }, { categorias: [c('Postobón'), c('Big Cola')] });
    expect(nombres(r).sort()).toEqual(['Big Cola', 'Colanta', 'Postobón']);
  });

  it('lo borrado en la copia más nueva no revive desde la otra', () => {
    const r = unirCategorias({ categorias: [c('Postobón')], categoriasBorradas: ['Electrónica'] }, { categorias: [c('Postobón'), c('Electrónica')] });
    expect(nombres(r)).toEqual(['Postobón']);
    expect(r.categoriasBorradas).toEqual(['Electrónica']);
  });

  it('si la copia más nueva la volvió a crear, vale aunque la otra la tenga como borrada', () => {
    const r = unirCategorias({ categorias: [c('Fritos')] }, { categorias: [], categoriasBorradas: ['Fritos'] });
    expect(nombres(r)).toEqual(['Fritos']);
    expect(r.categoriasBorradas).toEqual([]);
  });

  it('no repite por tildes y se queda con la versión de la copia más nueva (también el tipo)', () => {
    const r = unirCategorias({ categorias: [c('Postobón', 'venta')] }, { categorias: [c('postobon', 'insumo')] });
    expect(r.categorias).toEqual([c('Postobón', 'venta')]);
  });

  it('sin ninguna copia devuelve lista vacía', () => {
    expect(unirCategorias(null, undefined)).toEqual({ categorias: [], categoriasBorradas: [] });
  });

  it('esListaDeFabrica', () => {
    expect(esListaDeFabrica(CATEGORIAS_DEFAULT)).toBe(true);
    expect(esListaDeFabrica([])).toBe(true);
    expect(esListaDeFabrica([...CATEGORIAS_DEFAULT, c('Postobón')])).toBe(false);
  });
});
