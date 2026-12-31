import { mergeHydrateItem } from './sync-merge-local-gana';

/** Cajas con el turno cambiado, partiendo de la copia más nueva: un cierre nunca se pierde. */
export function conTurno(pedidas: any[], locales: any[], nube: any[], turno: 'Mañana' | 'Tarde'): any[] {
    return pedidas.map(p => {
        const local = locales.find(x => x.id === p.id) || p;
        const remota = nube.find(x => x.id === p.id);
        const base = remota ? mergeHydrateItem('sesiones_caja', local, remota) : local;
        return { ...(base as any), turno };
    });
}
