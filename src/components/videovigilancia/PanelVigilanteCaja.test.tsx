import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { PanelVigilanteCaja } from './PanelVigilanteCaja';

// La base de clips y el micrófono no existen en el entorno de pruebas: se simulan.
vi.mock('@/lib/oido/oido-clips', () => ({
    listarClips: vi.fn().mockResolvedValue([]),
    borrarClip: vi.fn().mockResolvedValue(undefined),
}));
const iniciarOido = vi.fn().mockResolvedValue('escuchando');
vi.mock('@/lib/oido/oido-dispositivo', () => ({
    alCambiarEstadoOido: () => () => undefined,
    detenerOido: vi.fn(),
    estadoOido: () => 'apagado',
    guardarConsentimiento: vi.fn(),
    iniciarOido: (...a: unknown[]) => iniciarOido(...a),
    leerConsentimiento: () => null,
    quitarConsentimiento: vi.fn(),
}));

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let host: HTMLDivElement;
let root: Root;
beforeEach(() => {
    iniciarOido.mockClear();
    host = document.createElement('div');
    document.body.appendChild(host);
    root = createRoot(host);
});
afterEach(() => { act(() => root.unmount()); host.remove(); });

const pintar = async (props: Parameters<typeof PanelVigilanteCaja>[0]) => {
    await act(async () => { root.render(createElement(PanelVigilanteCaja, props)); });
};
const boton = (texto: RegExp | string) =>
    Array.from(host.querySelectorAll('button')).find(b => (typeof texto === 'string' ? b.getAttribute('aria-label') === texto : texto.test(b.textContent || ''))) as HTMLButtonElement | undefined;
const escribir = (el: HTMLInputElement, valor: string) => {
    const set = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!;
    set.call(el, valor);
    el.dispatchEvent(new Event('input', { bubbles: true }));
};

describe('PanelVigilanteCaja', () => {
    it('sin datos dice que no hay avisos, que no hay clips y muestra el catálogo', async () => {
        await pintar({ onClose: () => undefined });
        expect(host.textContent).toContain('Sin avisos');
        expect(host.textContent).toContain('Todavía no hay clips');
        expect(host.textContent).toMatch(/\d+ situaciones/);
    });

    it('muestra un aviso cuando la misma persona cierra con faltante varias veces', async () => {
        const hoy = new Date();
        // Cierres de hace 1, 2 y 3 días (fechas reales, para caer en la ventana de 14 días; Date maneja el cambio de mes).
        const f = (n: number, h: number) => new Date(hoy.getFullYear(), hoy.getMonth(), hoy.getDate() - n, h).toISOString();
        const cajas = [1, 2, 3].map(n => ({
            id: `c${n}`, fechaApertura: f(n, 6), fechaCierre: f(n, 20), montoApertura: 50000, montoCierre: 140000,
            estado: 'cerrada', vendedoraNombre: 'Ana', movimientos: [],
        }));
        const ventas = [1, 2, 3].map(n => ({ id: `v${n}`, cajaId: `c${n}`, total: 100000, items: [{}], metodoPago: 'efectivo', vendedoraNombre: 'Ana', fecha: f(n, 10) }));
        await pintar({ ventas, sesionesCaja: cajas, onClose: () => undefined });
        expect(host.textContent).toContain('3 cierres con faltante');
        expect(host.textContent).toContain('Ana');
        expect(host.textContent).not.toContain('Sin avisos');
    });

    it('el botón de activar el oído queda trabado hasta poner el nombre y confirmar la autorización', async () => {
        await pintar({ onClose: () => undefined });
        const activar = boton(/Activar el oído/)!;
        expect(activar.disabled).toBe(true);

        await act(async () => { escribir(host.querySelector('input[placeholder*="administrador"]') as HTMLInputElement, 'Gonzalo'); });
        expect(boton(/Activar el oído/)!.disabled).toBe(true); // falta confirmar la autorización

        await act(async () => { (host.querySelector('input[type="checkbox"]') as HTMLInputElement).click(); });
        expect(boton(/Activar el oído/)!.disabled).toBe(false);

        await act(async () => { boton(/Activar el oído/)!.click(); });
        expect(iniciarOido).toHaveBeenCalledTimes(1);
    });

    it('el botón cerrar avisa al padre', async () => {
        const alCerrar = vi.fn();
        await pintar({ onClose: alCerrar });
        await act(async () => { boton('Cerrar')!.click(); });
        expect(alCerrar).toHaveBeenCalled();
    });
});
