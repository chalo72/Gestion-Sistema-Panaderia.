import { describe, it, expect } from 'vitest';
import { agruparPorPueblo, aplanarPueblos, SIN_PUEBLO } from './rutas-reparto';

const t = (id: string, pueblo?: string) => ({ clienteId: id, clienteNombre: id, pueblo });

describe('ruta → pueblos → tiendas (2026-12-12)', () => {
  it('agrupa las tiendas por pueblo en el orden de visita', () => {
    const g = agruparPorPueblo([t('A', 'Limón'), t('B', 'Limón'), t('C', 'Guineo'), t('D', 'Guineo')]);
    expect(g.map(x => x.pueblo)).toEqual(['Limón', 'Guineo']);
    expect(g[0].paradas.map(p => p.clienteId)).toEqual(['A', 'B']);
  });
  it('un pueblo repetido más adelante se junta con su grupo (sin importar mayúsculas)', () => {
    const g = agruparPorPueblo([t('A', 'Limón'), t('B', 'Guineo'), t('C', 'limón')]);
    expect(g).toHaveLength(2);
    expect(g[0].paradas.map(p => p.clienteId)).toEqual(['A', 'C']);
  });
  it('las tiendas viejas sin pueblo quedan en el pueblo de la ruta o en «Sin pueblo»', () => {
    expect(agruparPorPueblo([t('A')], 'Cadillo')[0].pueblo).toBe('Cadillo');
    expect(agruparPorPueblo([t('A')])[0].pueblo).toBe(SIN_PUEBLO);
  });
  it('al aplanar, cada tienda guarda su pueblo y conserva el orden', () => {
    const plano = aplanarPueblos([{ pueblo: 'Guineo', paradas: [t('C')] }, { pueblo: 'Limón', paradas: [t('A'), t('B')] }]);
    expect(plano.map(p => `${p.pueblo}:${p.clienteId}`)).toEqual(['Guineo:C', 'Limón:A', 'Limón:B']);
  });
  it('«Sin pueblo» no se guarda como nombre de pueblo', () => {
    expect(aplanarPueblos([{ pueblo: SIN_PUEBLO, paradas: [t('A')] }])[0].pueblo).toBeUndefined();
  });
});
