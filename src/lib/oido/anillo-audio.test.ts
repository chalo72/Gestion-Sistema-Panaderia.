import { describe, it, expect } from 'vitest';
import { AnilloAudio, floatAInt16, nivelDb, haySonido, pcmAWav, bajarMuestreo } from './anillo-audio';

describe('bajarMuestreo', () => {
    it('48000 → 16000 deja un tercio de las muestras, promediadas', () => {
        const f = Float32Array.from([0.3, 0.3, 0.3, 0.6, 0.6, 0.6]);
        const r = bajarMuestreo(f, 48000, 16000);
        expect(r.length).toBe(2);
        expect(r[0]).toBeCloseTo(0.3, 5);
        expect(r[1]).toBeCloseTo(0.6, 5);
    });
    it('si el equipo ya graba a 16 kHz o menos, no cambia nada', () => {
        const f = Float32Array.from([0.1, 0.2]);
        expect(bajarMuestreo(f, 16000, 16000)).toBe(f);
    });
    it('44100 → 16000 da el largo esperado', () => {
        expect(bajarMuestreo(new Float32Array(44100), 44100, 16000).length).toBe(16000);
    });
});

const rampa = (n: number, desde = 0) => Int16Array.from({ length: n }, (_, i) => desde + i);

describe('AnilloAudio', () => {
    it('guarda solo los últimos segundos', () => {
        const a = new AnilloAudio(100, 2); // 200 muestras máx
        for (let i = 0; i < 10; i++) a.agregar(rampa(50, i * 50)); // 500 muestras en total
        expect(a.muestras).toBeLessThanOrEqual(249);
        const u = a.ultimos(2);
        expect(u.length).toBe(200);
        expect(u[u.length - 1]).toBe(499); // lo más nuevo queda al final
        expect(u[0]).toBe(300);
    });
    it('entrega menos si todavía no hay tanto audio', () => {
        const a = new AnilloAudio(100, 10);
        a.agregar(rampa(150));
        expect(a.ultimos(5).length).toBe(150);
    });
    it('los últimos N segundos van en orden', () => {
        const a = new AnilloAudio(100, 10);
        a.agregar(rampa(100, 0)); a.agregar(rampa(100, 100));
        const u = a.ultimos(1.5);
        expect(u.length).toBe(150);
        expect(Array.from(u.slice(0, 3))).toEqual([50, 51, 52]);
        expect(u[149]).toBe(199);
    });
    it('vaciar deja el buffer en cero', () => {
        const a = new AnilloAudio(100, 2);
        a.agregar(rampa(50)); a.vaciar();
        expect(a.muestras).toBe(0);
        expect(a.ultimos(1).length).toBe(0);
    });
    it('rechaza configuraciones inválidas', () => {
        expect(() => new AnilloAudio(0, 5)).toThrow();
        expect(() => new AnilloAudio(16000, -1)).toThrow();
    });
});

describe('floatAInt16 y nivelDb', () => {
    it('convierte y recorta fuera de rango', () => {
        const r = floatAInt16(Float32Array.from([0, 1, -1, 2, -2]));
        expect(Array.from(r)).toEqual([0, 32767, -32768, 32767, -32768]);
    });
    it('silencio = -90 dB y onda fuerte cerca de 0', () => {
        expect(nivelDb(new Int16Array(100))).toBe(-90);
        expect(nivelDb(Int16Array.from({ length: 100 }, (_, i) => (i % 2 ? 32000 : -32000)))).toBeGreaterThan(-2);
    });
});

describe('haySonido', () => {
    it('una línea plana (cámara sin micrófono) NO cuenta como sonido', () => {
        expect(haySonido(new Int16Array(500).fill(15996))).toBe(false);
    });
    it('el silencio total no cuenta', () => {
        expect(haySonido(new Int16Array(500))).toBe(false);
    });
    it('una señal que varía sí cuenta', () => {
        const voz = Int16Array.from({ length: 800 }, (_, i) => Math.round(Math.sin(i / 5) * 8000));
        expect(haySonido(voz)).toBe(true);
    });
});

describe('pcmAWav', () => {
    it('arma un WAV válido de 16 bits mono', () => {
        const wav = pcmAWav(Int16Array.from([1, -1, 300]), 16000);
        const txt = (o: number, n: number) => String.fromCharCode(...wav.slice(o, o + n));
        const v = new DataView(wav.buffer);
        expect(txt(0, 4)).toBe('RIFF');
        expect(txt(8, 4)).toBe('WAVE');
        expect(txt(36, 4)).toBe('data');
        expect(wav.length).toBe(44 + 6);
        expect(v.getUint32(24, true)).toBe(16000);
        expect(v.getUint16(22, true)).toBe(1);
        expect(v.getInt16(44 + 4, true)).toBe(300);
    });
});
