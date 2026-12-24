/**
 * El "oído" de ESTE equipo (portátil, PC del punto de venta o celular).
 *
 * Cómo funciona:
 *  1. Un administrador lo enciende una vez en el equipo y deja constancia (consentimiento).
 *  2. Desde entonces, cada vez que se abre la app, el oído arranca solo (el navegador
 *     recuerda el permiso del micrófono).
 *  3. Solo guarda en memoria los últimos ~30 s. Cuando ocurre algo (venta, retiro, cierre),
 *     recorta un clip de unos segundos antes y después y lo guarda LOCAL, con la hora y la
 *     referencia de la venta, para unirlo luego con el video.
 *
 * Límites reales: el navegador no deja grabar con la app cerrada ni con la pantalla del
 * celular apagada; el permiso del micrófono lo pide el sistema la primera vez en cada equipo.
 */
import { AnilloAudio, bajarMuestreo, floatAInt16, haySonido, nivelDb, pcmAWav } from './anillo-audio';
import { guardarClip, limpiarClipsViejos, RETENCION_DIAS_DEFAULT } from './oido-clips';

const CLAVE_CONSENTIMIENTO = 'dp_oido_consentimiento';
const CLAVE_ID_EQUIPO = 'dp_oido_equipo_id';
const SEGUNDOS_BUFFER = 30;
const RATE_VOZ = 16000;

export type OpcionesMomento = {
    /** Segundos de audio de ANTES del momento (default 10). */
    antesSeg?: number;
    /** Segundos de DESPUÉS (default 10). */
    despuesSeg?: number;
    /** true: no guardar el clip si es silencio o línea plana (ahorra espacio en ventas comunes). */
    soloConSonido?: boolean;
};

export type ConsentimientoOido = {
    aceptado: boolean;
    /** Cuándo se activó (ISO). */
    fecha: string;
    /** Quién lo activó en este equipo. */
    activadoPor: string;
    /** Días que se guardan los clips. */
    retencionDias: number;
};

export type EstadoOido = 'apagado' | 'iniciando' | 'escuchando' | 'sin_permiso' | 'sin_microfono' | 'error';

let estado: EstadoOido = 'apagado';
let anillo: AnilloAudio | null = null;
let flujo: MediaStream | null = null;
let contexto: AudioContext | null = null;
let procesador: ScriptProcessorNode | null = null;
const oyentes = new Set<(e: EstadoOido) => void>();

function poner(e: EstadoOido) { estado = e; oyentes.forEach(f => f(e)); }
export const estadoOido = (): EstadoOido => estado;
export function alCambiarEstadoOido(f: (e: EstadoOido) => void): () => void { oyentes.add(f); return () => { oyentes.delete(f); }; }

export function idEquipo(): string {
    try {
        let id = localStorage.getItem(CLAVE_ID_EQUIPO);
        if (!id) {
            id = `equipo-${Math.random().toString(36).slice(2, 8)}`;
            localStorage.setItem(CLAVE_ID_EQUIPO, id);
        }
        return id;
    } catch { return 'equipo-sin-nombre'; }
}

export function leerConsentimiento(): ConsentimientoOido | null {
    try {
        const raw = localStorage.getItem(CLAVE_CONSENTIMIENTO);
        if (!raw) return null;
        const c = JSON.parse(raw) as ConsentimientoOido;
        return c && c.aceptado ? c : null;
    } catch { return null; }
}

/** Deja constancia de que un administrador activó el oído en este equipo. */
export function guardarConsentimiento(activadoPor: string, retencionDias = RETENCION_DIAS_DEFAULT): ConsentimientoOido {
    const c: ConsentimientoOido = { aceptado: true, fecha: new Date().toISOString(), activadoPor: activadoPor.trim() || 'administrador', retencionDias };
    localStorage.setItem(CLAVE_CONSENTIMIENTO, JSON.stringify(c));
    return c;
}

export function quitarConsentimiento(): void {
    try { localStorage.removeItem(CLAVE_CONSENTIMIENTO); } catch { /* sin acceso, nada que quitar */ }
    detenerOido();
}

/** Enciende el micrófono de este equipo. Solo funciona si hay consentimiento guardado. */
export async function iniciarOido(): Promise<EstadoOido> {
    if (estado === 'escuchando' || estado === 'iniciando') return estado;
    if (!leerConsentimiento()) { poner('apagado'); return estado; }
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) { poner('sin_microfono'); return estado; }
    poner('iniciando');
    try {
        flujo = await navigator.mediaDevices.getUserMedia({
            // Quitar eco y ruido ya lo hace el navegador; así la voz queda más clara para pasarla a texto.
            audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
        });
        const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        contexto = new Ctx();
        const rateEquipo = contexto.sampleRate;
        // Se guarda a calidad de voz (16 kHz): clips ~3 veces más livianos, suficiente para entender y pasar a texto.
        anillo = new AnilloAudio(Math.min(rateEquipo, RATE_VOZ), SEGUNDOS_BUFFER);
        const fuente = contexto.createMediaStreamSource(flujo);
        procesador = contexto.createScriptProcessor(4096, 1, 1);
        procesador.onaudioprocess = (e) => {
            anillo?.agregar(floatAInt16(bajarMuestreo(e.inputBuffer.getChannelData(0), rateEquipo, RATE_VOZ)));
        };
        fuente.connect(procesador);
        procesador.connect(contexto.destination); // necesario en algunos navegadores; la salida va en silencio
        void limpiarClipsViejos(leerConsentimiento()?.retencionDias ?? RETENCION_DIAS_DEFAULT).catch(() => undefined);
        poner('escuchando');
    } catch (e) {
        const nombre = (e as { name?: string })?.name || '';
        poner(nombre === 'NotAllowedError' || nombre === 'SecurityError' ? 'sin_permiso' : nombre === 'NotFoundError' ? 'sin_microfono' : 'error');
    }
    return estado;
}

export function detenerOido(): void {
    try { procesador?.disconnect(); } catch { /* ya estaba desconectado */ }
    flujo?.getTracks().forEach(t => t.stop());
    void contexto?.close().catch(() => undefined);
    procesador = null; flujo = null; contexto = null; anillo?.vaciar(); anillo = null;
    poner('apagado');
}

/** Se llama al abrir la app: arranca solo si este equipo ya tiene el consentimiento. */
export function arrancarOidoSiAutorizado(): Promise<EstadoOido> {
    return leerConsentimiento() ? iniciarOido() : Promise.resolve(estado);
}

/**
 * Marca un momento: guarda un clip de `antesSeg` antes y `despuesSeg` después de ahora.
 * `ref` es el id de la venta/caja/movimiento, para unirlo luego con el video y las ventas.
 */
export function marcarMomento(motivo: string, ref?: string, opciones: OpcionesMomento = {}): void {
    if (estado !== 'escuchando' || !anillo || !contexto) return;
    const { antesSeg = 10, despuesSeg = 10, soloConSonido = false } = opciones;
    const momento = new Date().toISOString();
    const rate = anillo.sampleRate;
    window.setTimeout(() => {
        if (!anillo) return;
        const pcm = anillo.ultimos(antesSeg + despuesSeg);
        if (!pcm.length) return;
        if (soloConSonido && !haySonido(pcm)) return;
        const wav = pcmAWav(pcm, rate);
        void guardarClip({
            id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            fecha: momento, motivo, ref, dispositivo: idEquipo(),
            duracionSeg: Math.round((pcm.length / rate) * 10) / 10,
            nivelDb: nivelDb(pcm), haySonido: haySonido(pcm),
            audio: new Blob([wav.buffer as ArrayBuffer], { type: 'audio/wav' }),
        }).catch(() => undefined);
    }, Math.max(0, despuesSeg) * 1000);
}
