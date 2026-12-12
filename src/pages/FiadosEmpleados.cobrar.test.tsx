// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { createRoot, type Root } from 'react-dom/client';
import { act } from 'react';
import FiadosEmpleados from './FiadosEmpleados';
import type { CreditoCliente, CreditoTrabajador } from '@/types';

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn(), message: vi.fn() } }));

(globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
let host: HTMLDivElement; let root: Root;
beforeEach(() => { host = document.createElement('div'); document.body.appendChild(host); root = createRoot(host); });
afterEach(() => { act(() => root.unmount()); host.remove(); document.body.innerHTML = ''; });

const setVal = (el: HTMLInputElement, v: string) => {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(el, v);
  el.dispatchEvent(new Event('input', { bubbles: true }));
};
const boton = (re: RegExp) => Array.from(document.querySelectorAll('button')).find(b => re.test(b.textContent || '')) as HTMLButtonElement;

const sorcela: CreditoTrabajador = {
  id: 'c1', trabajadorId: 'w1', trabajadorNombre: 'Sorcela', monto: 50000, saldo: 50000, tipo: 'prestamo',
  descripcion: 'Préstamo para el gas', fecha: '2026-12-01T10:00:00Z', estado: 'activo', items: [], pagos: [],
  descontarDeSalario: true, usuarioId: 'u', createdAt: '2026-12-01T10:00:00Z',
} as CreditoTrabajador;

const jairoCredito: CreditoCliente = {
  id: 'k1', clienteId: 'jairo', clienteNombre: 'Jairo', categoriaCliente: 'Consumo', monto: 12000, saldo: 12000,
  descripcion: 'Consumo', fecha: '2026-12-02', estado: 'activo', items: [], pagos: [], usuarioId: 'u', createdAt: '2026-12-02',
};

describe('Consumo y Préstamos · Cobrar', () => {
  it('Sorcela abona $20.000: se guarda el abono y queda debiendo $30.000', async () => {
    const onUpdateCredito = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      root.render(<FiadosEmpleados trabajadores={[{ id: 'w1', nombre: 'Sorcela', estado: 'activo' } as any]} creditos={[sorcela]} onUpdateCredito={onUpdateCredito} />);
    });
    await act(async () => { boton(/^Cobrar$/).click(); });
    expect(document.body.textContent).toContain('Cobrar a Sorcela');
    await act(async () => { boton(/Abono/).click(); });
    await act(async () => { setVal(document.querySelector('#monto-abono') as HTMLInputElement, '20.000'); });
    expect(document.body.textContent).toContain('queda debiendo');
    await act(async () => { boton(/Registrar pago/).click(); });
    expect(onUpdateCredito).toHaveBeenCalledTimes(1);
    const [id, cambios] = onUpdateCredito.mock.calls[0];
    expect(id).toBe('c1');
    expect(cambios).toMatchObject({ saldo: 30000, estado: 'activo' });
    expect(cambios.pagos[0]).toMatchObject({ monto: 20000, metodoPago: 'efectivo' });
    expect(cambios.historial.at(-1).accion).toBe('cobrado');
  });

  it('Jairo (cliente de confianza) paga todo: su cuenta queda pagada', async () => {
    const onUpdateCreditoCliente = vi.fn().mockResolvedValue(undefined);
    await act(async () => {
      root.render(<FiadosEmpleados
        clientes={[{ id: 'jairo', nombre: 'Jairo', enConsumo: true } as any]}
        creditosClientes={[jairoCredito]}
        onAddCreditoCliente={vi.fn()}
        onUpdateCreditoCliente={onUpdateCreditoCliente} />);
    });
    await act(async () => { boton(/Cobrar a Jairo/).click(); });
    await act(async () => { boton(/Registrar pago/).click(); });
    expect(onUpdateCreditoCliente).toHaveBeenCalledWith('k1', expect.objectContaining({ saldo: 0, estado: 'pagado' }));
  });

  it('lo ya pagado no muestra botón de cobrar', async () => {
    await act(async () => {
      root.render(<FiadosEmpleados creditos={[{ ...sorcela, saldo: 0, estado: 'pagado' }]} onUpdateCredito={vi.fn()} />);
    });
    expect(boton(/^Cobrar$/)).toBeUndefined();
  });
});
