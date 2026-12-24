/**
 * Motor del "oído": un buffer circular de audio en memoria + utilidades puras.
 * No usa el navegador, así que se prueba con vitest. El audio crudo NUNCA se guarda
 * completo: solo vive los últimos segundos aquí, y se recorta un clip cuando pasa algo
 * (una venta, un retiro, un cierre de caja).
 */

/** Convierte muestras flotantes (-1..1, como las da el micrófono del navegador) a enteros de 16 bits. */
export function floatAInt16(f: Float32Array): Int16Array {
    const out = new Int16Array(f.length);
    for (let i = 0; i < f.length; i++) {
        const s = Math.max(-1, Math.min(1, f[i]));
        out[i] = s < 0 ? Math.round(s * 32768) : Math.round(s * 32767);
    }
    return out;
}

/** Baja la calidad a `rateOut` (voz = 16000 Hz) promediando; así cada clip pesa ~3 veces menos. */
export function bajarMuestreo(f: Float32Array, rateIn: number, rateOut = 16000): Float32Array {
    if (!(rateIn > 0) || !(rateOut > 0) || rateIn <= rateOut) return f;
    const razon = rateIn / rateOut;
    const largo = Math.floor(f.length / razon);
    const out = new Float32Array(largo);
    for (let i = 0; i < largo; i++) {
        const ini = Math.floor(i * razon);
        const fin = Math.min(f.length, Math.max(ini + 1, Math.floor((i + 1) * razon)));
        let s = 0;
        for (let j = ini; j < fin; j++) s += f[j];
        out[i] = s / (fin - ini);
    }
    return out;
}

/** Nivel promedio (RMS) en decibeles respecto al máximo: 0 = lo más fuerte, -90 = silencio. */
export function nivelDb(pcm: Int16Array): number {
    if (!pcm.length) return -90;
    let suma = 0;
    for (let i = 0; i < pcm.length; i++) suma += pcm[i] * pcm[i];
    const rms = Math.sqrt(suma / pcm.length);
    if (rms <= 0) return -90;
    return Math.max(-90, Math.round(20 * Math.log10(rms / 32768) * 10) / 10);
}

/** ¿Hay sonido que parezca voz o ruido real? (no silencio ni un valor fijo, como el de las cámaras sin micrófono) */
export function haySonido(pcm: Int16Array, umbralDb = -50): boolean {
    if (pcm.length < 2) return false;
    let min = pcm[0], max = pcm[0];
    for (let i = 1; i < pcm.length; i++) {
        if (pcm[i] < min) min = pcm[i];
        if (pcm[i] > max) max = pcm[i];
    }
    if (min === max) return false; // línea plana: no hay micrófono real
    return nivelDb(pcm) > umbralDb;
}

/** Empaqueta muestras de 16 bits mono en un archivo WAV (se puede reproducir en cualquier equipo). */
export function pcmAWav(pcm: Int16Array, sampleRate: number): Uint8Array {
    const bytes = pcm.length * 2;
    const buf = new ArrayBuffer(44 + bytes);
    const v = new DataView(buf);
    const txt = (o: number, s: string) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    txt(0, 'RIFF'); v.setUint32(4, 36 + bytes, true); txt(8, 'WAVE');
    txt(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
    v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
    txt(36, 'data'); v.setUint32(40, bytes, true);
    for (let i = 0; i < pcm.length; i++) v.setInt16(44 + i * 2, pcm[i], true);
    return new Uint8Array(buf);
}

/** Buffer circular: guarda los últimos `segundosMax` segundos y entrega los últimos N cuando se piden. */
export class AnilloAudio {
    private trozos: Int16Array[] = [];
    private total = 0;
    private readonly maxMuestras: number;
    readonly sampleRate: number;
    readonly segundosMax: number;

    constructor(sampleRate: number, segundosMax: number) {
        if (!(sampleRate > 0) || !(segundosMax > 0)) throw new Error('AnilloAudio: sampleRate y segundosMax deben ser positivos');
        this.sampleRate = sampleRate;
        this.segundosMax = segundosMax;
        this.maxMuestras = Math.floor(sampleRate * segundosMax);
    }

    get muestras(): number { return this.total; }
    get segundos(): number { return this.total / this.sampleRate; }

    agregar(pcm: Int16Array): void {
        if (!pcm.length) return;
        this.trozos.push(pcm);
        this.total += pcm.length;
        while (this.total - this.trozos[0].length >= this.maxMuestras) {
            this.total -= this.trozos[0].length;
            this.trozos.shift();
        }
    }

    /** Los últimos `segundos` de audio (o menos, si todavía no hay tanto). */
    ultimos(segundos: number): Int16Array {
        const quiero = Math.min(this.total, Math.floor(Math.max(0, segundos) * this.sampleRate), this.maxMuestras);
        const out = new Int16Array(quiero);
        let falta = quiero;
        for (let t = this.trozos.length - 1; t >= 0 && falta > 0; t--) {
            const tr = this.trozos[t];
            const toma = Math.min(falta, tr.length);
            out.set(tr.subarray(tr.length - toma), falta - toma);
            falta -= toma;
        }
        return out;
    }

    vaciar(): void { this.trozos = []; this.total = 0; }
}
