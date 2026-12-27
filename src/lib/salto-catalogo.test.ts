import { describe, it, expect } from 'vitest';
import { destinoDeSalto, pedirSalto, tomarSalto } from './salto-catalogo';

const base = { productoId: 'p1', nombre: 'Yupis Gigante', termino: 'yupi' };

describe('salto desde la búsqueda rápida', () => {
  it('con proveedor va a Proveedores; sin proveedor va a Productos', () => {
    expect(destinoDeSalto({ ...base, proveedorId: 'v1' })).toBe('proveedores');
    expect(destinoDeSalto(base)).toBe('productos');
  });

  it('solo lo toma la página de destino, y una sola vez', () => {
    pedirSalto({ ...base, proveedorId: 'v1' });
    expect(tomarSalto('productos')).toBeNull();
    expect(tomarSalto('proveedores')?.productoId).toBe('p1');
    expect(tomarSalto('proveedores')).toBeNull();
  });
});
