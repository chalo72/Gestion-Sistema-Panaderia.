/**
 * Blindaje (2026-11-23, pedido de Gonzalo: "estás quitando cosas que no te he dicho").
 * Ningún cambio puede quitar ni esconder en el celular los botones de Editar y Eliminar
 * de Productos. Si este test falla, el cambio quitó algo que el usuario usa: no se publica.
 */
import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const leer = (p: string) => readFileSync(resolve(__dirname, '..', p), 'utf8');

describe('blindaje: Editar y Eliminar siempre a la vista en Productos', () => {
  const productos = leer('pages/Productos.tsx');
  const tarjeta = leer('components/productos/ProductCard.tsx');
  const formulario = leer('components/productos/ProductFormModal.tsx');

  it('la tabla tiene Editar y Eliminar en la columna Acciones', () => {
    expect(productos).toMatch(/handleEdit\(producto\)[\s\S]{0,400}<Edit2/);
    expect(productos).toMatch(/handleDelete\(producto\.id\)[\s\S]{0,400}<Trash2/);
  });

  it('en el celular Editar y Eliminar salen al lado del nombre (no quedan fuera de la pantalla)', () => {
    const bloque = productos.match(/<div className="flex gap-2 mt-2 lg:hidden">[\s\S]*?<\/div>/);
    expect(bloque, 'falta el bloque de botones para celular').not.toBeNull();
    expect(bloque![0]).toContain('handleEdit(producto)');
    expect(bloque![0]).toContain('handleDelete(producto.id)');
    expect(bloque![0]).toContain('Editar');
    expect(bloque![0]).toContain('Eliminar');
  });

  it('eliminar no usa confirm() del navegador (en el celular no sale)', () => {
    expect(productos).not.toMatch(/\bconfirm\(\s*['"`]¿Eliminar/);
    expect(productos).toContain('Sí, eliminar');
  });

  it('la tarjeta y el formulario conservan sus botones', () => {
    expect(tarjeta).toContain('onEdit(producto)');
    expect(tarjeta).toContain('onDelete(producto.id)');
    expect(formulario).toContain('Eliminar producto');
  });
});
