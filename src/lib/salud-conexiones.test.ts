import { describe, it, expect } from 'vitest';
import {
  contarFallos,
  estadoCamarasDesdeRespuesta,
  estadoNubeDesdeRespuesta,
  hayQueAvisar,
  textoAvisoNube,
} from './salud-conexiones';

// 2026-12-11: la nube estuvo pausada 9 días y nadie se enteró
describe('salud de la nube', () => {
  it('proyecto pausado (540), caído (503) o sin respuesta = caída', () => {
    expect(estadoNubeDesdeRespuesta(540)).toBe('caida');
    expect(estadoNubeDesdeRespuesta(503)).toBe('caida');
    expect(estadoNubeDesdeRespuesta(null)).toBe('caida');
  });
  it('si la nube contesta, aunque sea 401/404, está viva', () => {
    expect(estadoNubeDesdeRespuesta(200)).toBe('ok');
    expect(estadoNubeDesdeRespuesta(401)).toBe('ok');
    expect(estadoNubeDesdeRespuesta(404)).toBe('ok');
  });
  it('un solo fallo no avisa; dos seguidos sí; uno bueno reinicia', () => {
    let f = contarFallos(0, 'caida');
    expect(hayQueAvisar(f)).toBe(false);
    f = contarFallos(f, 'caida');
    expect(hayQueAvisar(f)).toBe(true);
    f = contarFallos(f, 'ok');
    expect(hayQueAvisar(f)).toBe(false);
  });
  it('el aviso dice cuántos cambios esperan para subir', () => {
    expect(textoAvisoNube(3)).toContain('3 cambios');
    expect(textoAvisoNube(1)).toContain('1 cambio ');
    expect(textoAvisoNube(0)).not.toContain('esperando');
    expect(textoAvisoNube(0)).toContain('Sin nube');
  });
});

describe('salud de las cámaras', () => {
  it('DVR que no responde = caída', () => {
    expect(estadoCamarasDesdeRespuesta(502, { ok: false, error: 'DVR respondió HTTP 0' })).toBe('caida');
  });
  it('DVR que responde = ok', () => {
    expect(estadoCamarasDesdeRespuesta(200, { ok: true, modelo: 'DS-7104HGHI-F1' })).toBe('ok');
  });
  it('sin puente (celular, versión publicada) no avisa nada', () => {
    expect(estadoCamarasDesdeRespuesta(404, null)).toBe('no_aplica');
    expect(estadoCamarasDesdeRespuesta(200, null)).toBe('no_aplica'); // devolvió la página HTML
    expect(estadoCamarasDesdeRespuesta(null, null)).toBe('no_aplica');
  });
  it('no_aplica nunca cuenta como fallo', () => {
    expect(contarFallos(5, 'no_aplica')).toBe(0);
  });
});
