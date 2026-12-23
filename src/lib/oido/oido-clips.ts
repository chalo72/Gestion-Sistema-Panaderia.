/**
 * Guarda los clips de audio en una base local PROPIA del navegador ("dp-oido"),
 * separada de PriceControlDB: así no se toca DB_VERSION ni la sincronización.
 * Los clips NO se suben a ninguna nube. Se borran solos pasado el tiempo de retención.
 */

export type ClipOido = {
    id: string;
    /** Cuándo pasó el momento (ISO). */
    fecha: string;
    /** Por qué se guardó: 'venta', 'retiro', 'cierre_caja', 'manual'... */
    motivo: string;
    /** Id de la venta, caja o movimiento que lo causó (para unirlo con el video y las ventas). */
    ref?: string;
    dispositivo: string;
    duracionSeg: number;
    nivelDb: number;
    /** false si el clip es silencio o una línea plana (micrófono mudo). */
    haySonido: boolean;
    audio: Blob;
};

const DB_NOMBRE = 'dp-oido';
const TABLA = 'clips';
export const RETENCION_DIAS_DEFAULT = 7;

function abrir(): Promise<IDBDatabase> {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') { reject(new Error('Este equipo no tiene base local')); return; }
        const req = indexedDB.open(DB_NOMBRE, 1);
        req.onupgradeneeded = () => {
            const db = req.result;
            if (!db.objectStoreNames.contains(TABLA)) {
                const s = db.createObjectStore(TABLA, { keyPath: 'id' });
                s.createIndex('fecha', 'fecha');
            }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

function pedido<T>(db: IDBDatabase, modo: IDBTransactionMode, f: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
    return new Promise((resolve, reject) => {
        const tx = db.transaction(TABLA, modo);
        const r = f(tx.objectStore(TABLA));
        tx.oncomplete = () => resolve(r.result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
    });
}

/** Tope de clips guardados en el equipo; al pasarse se borran los más viejos (cuida el espacio del celular). */
export const MAX_CLIPS = 300;

export async function guardarClip(c: ClipOido): Promise<void> {
    const db = await abrir();
    try {
        await pedido(db, 'readwrite', s => s.put(c));
        const ids = await pedido<IDBValidKey[]>(db, 'readonly', s => s.index('fecha').getAllKeys());
        for (const id of ids.slice(0, Math.max(0, ids.length - MAX_CLIPS))) {
            await pedido(db, 'readwrite', s => s.delete(id));
        }
    } finally { db.close(); }
}

export async function listarClips(): Promise<ClipOido[]> {
    const db = await abrir();
    try {
        const todos = await pedido<ClipOido[]>(db, 'readonly', s => s.getAll());
        return todos.sort((a, b) => b.fecha.localeCompare(a.fecha));
    } finally { db.close(); }
}

/** Clips cercanos a un momento (para "mírame a las 10:51": traer lo que se oyó entonces). */
export async function clipsCercanos(isoMomento: string, ventanaSeg = 60): Promise<ClipOido[]> {
    const t = new Date(isoMomento).getTime();
    if (Number.isNaN(t)) return [];
    return (await listarClips()).filter(c => Math.abs(new Date(c.fecha).getTime() - t) <= ventanaSeg * 1000);
}

export async function borrarClip(id: string): Promise<void> {
    const db = await abrir();
    try { await pedido(db, 'readwrite', s => s.delete(id)); } finally { db.close(); }
}

/** Borra los clips más viejos que `dias`. Devuelve cuántos borró. */
export async function limpiarClipsViejos(dias = RETENCION_DIAS_DEFAULT, ahora = Date.now()): Promise<number> {
    const corte = ahora - dias * 86400000;
    const viejos = (await listarClips()).filter(c => new Date(c.fecha).getTime() < corte);
    for (const c of viejos) await borrarClip(c.id);
    return viejos.length;
}
