import { describe, it, expect } from 'vitest';
import { totalesRutas, rangoTotales } from './totales-rutas';
import { totalesRecibimiento, textoRecibimiento, type Recibimiento } from './recibimiento-ruta';
import type { Despacho } from './rutas-reparto';

const rec: Recibimiento = {
    comisionPct: 20, efectivoEntregado: 30300,
    lineas: [
        { productoId: 'a', nombre: 'Pan 500', llevo: 20, tiendas: 10, casa: 5, fiado: 0, regalo: 1, devuelto: 3, danado: 1, precioMayor: 400, precioPublico: 500, costo: 200 },
        { productoId: 'b', nombre: 'Mantequilla x7', llevo: 10, tiendas: 6, casa: 2, fiado: 0, regalo: 0, devuelto: 2, danado: 0, precioMayor: 2800, precioPublico: 3500, costo: 1500 },
    ],
};
const desp = (id: string, fecha: string, estado: Despacho['estado'], conRec = true): Despacho => ({
    id, fecha, vendedor: 'V', rutaNombre: 'Ruta Norte', estado, stockSalidaAplicado: true,
    carga: [
        { productoId: 'a', nombre: 'Pan 500', cantidad: 20, precioUnit: 400, costoUnit: 200, precioPublico: 500 },
        { productoId: 'b', nombre: 'Mantequilla x7', cantidad: 10, precioUnit: 2800, costoUnit: 1500, precioPublico: 3500 },
    ],
    paradas: [], regreso: [], actualizadoEn: 1,
    ...(conRec ? { recibimiento: rec, efectivoRecibido: 30300 } : {}),
} as unknown as Despacho);

describe('totales de rutas', () => {
    it('unidades del recibimiento separan regalo, devuelto y dañado', () => {
        const t = totalesRecibimiento(rec);
        expect(t.unidades).toEqual({ llevo: 30, tiendas: 16, casa: 7, fiado: 0, regalo: 1, devuelto: 5, danado: 1, vendidas: 23 });
        expect(t.cuadre.ventaTiendas).toBe(20800);
        expect(t.cuadre.ventaCasa).toBe(9500);
        expect(t.entregado).toBe(30300);
    });
    it('suma solo liquidadas del período y cuenta las que van en ruta', () => {
        const lista = [desp('1', '2026-12-20', 'liquidado'), desp('2', '2026-12-20', 'en_ruta', false), desp('3', '2026-11-01', 'liquidado')];
        const t = totalesRutas(lista, '2026-12-20', '2026-12-20');
        expect(t.rutas).toBe(1);
        expect(t.enCurso).toBe(1);
        expect(t.venta).toBe(30300);
        expect(t.tiendas).toBe(20800);
        expect(t.casa).toBe(9500);
        expect(t.entregado).toBe(30300);
        expect(t.debiaEntregar).toBe(30300);
        expect(t.vendedores).toBe(6060);
        expect(t.regalado).toBe(400);
        expect(totalesRutas(lista, '0000-00-00', '9999-99-99').rutas).toBe(2);
    });
    it('despacho viejo (sin recibimiento): casa en efectivo no se cuenta dos veces y el fiado se separa', () => {
        const viejo = {
            id: 'v', fecha: '2026-12-20', vendedor: 'V', rutaNombre: 'Ruta Vieja', estado: 'liquidado', stockSalidaAplicado: true,
            carga: [{ productoId: 'a', nombre: 'Pan', cantidad: 20, precioUnit: 400, costoUnit: 200, precioPublico: 500 }],
            paradas: [{ clienteId: 't1', clienteNombre: 'T1', visitada: true, lineas: [{ productoId: 'a', nombre: 'Pan', dejado: 10, recogido: 0, motivo: 'sobrante', precioUnit: 400, costoUnit: 200 }], cobrado: 3000, metodoCobro: 'efectivo' }],
            ventasCasa: [{ id: 'c1', hora: '10:00', productoId: 'a', nombre: 'Pan', cantidad: 4, precioUnit: 500, metodo: 'efectivo' }],
            regreso: [], actualizadoEn: 1,
        } as unknown as Despacho;
        const t = totalesRutas([viejo], '2026-12-20', '2026-12-20');
        expect(t.venta).toBe(6000);          // tiendas 4000 + casa 2000
        expect(t.tiendas).toBe(3000);        // 4000 − 1000 a crédito
        expect(t.fiado).toBe(1000);
        expect(t.casa).toBe(2000);
        expect(t.tiendas + t.casa + t.fiado).toBe(t.venta);
        expect(t.debiaEntregar).toBe(5000);  // 3000 + 2000, sin repetir la casa
    });
    it('rangos de período', () => {
        expect(rangoTotales('hoy', '2026-12-20')).toEqual({ desde: '2026-12-20', hasta: '2026-12-20' });
        expect(rangoTotales('semana', '2026-12-20')).toEqual({ desde: '2026-12-14', hasta: '2026-12-20' });
        expect(rangoTotales('mes', '2026-12-20')).toEqual({ desde: '2026-12-01', hasta: '2026-12-31' });
    });
    it('el texto no repite "Ruta"', () => {
        expect(textoRecibimiento(desp('1', '2026-12-20', 'liquidado'), v => `$${v}`)).toMatch(/^🚚 Ruta Norte ·/);
    });
});

describe('rutas con plata entregada pero sin pan vendido anotado', () => {
    it('no suman venta ni ganancia, pero la plata entregada se ve aparte', () => {
        const sinConteo = {
            id: 's', fecha: '2026-12-19', vendedor: 'V', rutaNombre: 'Ruta Guineo', estado: 'liquidado', stockSalidaAplicado: true,
            carga: [{ productoId: 'a', nombre: 'Pan', cantidad: 62, precioUnit: 400, costoUnit: 200, precioPublico: 500 }],
            paradas: [], regreso: [], actualizadoEn: 1, efectivoRecibido: 133900,
        } as unknown as Despacho;
        const t = totalesRutas([sinConteo], '2026-12-19', '2026-12-19');
        expect(t.sinDetalle).toBe(1);
        expect(t.entregadoSinDetalle).toBe(133900);
        expect(t.rutas).toBe(0);
        expect(t.venta).toBe(0);
        expect(t.utilidad).toBe(0);
    });
});

import { moverAncla, etiquetaPeriodo } from './totales-rutas';
describe('filtro por día, semana y mes', () => {
    it('mueve el día, la semana y el mes', () => {
        expect(moverAncla('dia', '2026-12-01', -1)).toBe('2026-11-30');
        expect(moverAncla('dia', '2026-12-31', 1)).toBe('2027-01-01');
        expect(moverAncla('semana', '2026-12-20', -1)).toBe('2026-12-13');
        expect(moverAncla('mes', '2026-12-20', 1)).toBe('2027-01-01');
        expect(moverAncla('mes', '2026-01-15', -1)).toBe('2025-12-01');
    });
    it('rango del día elegido y textos', () => {
        expect(rangoTotales('dia', '2026-12-19')).toEqual({ desde: '2026-12-19', hasta: '2026-12-19' });
        expect(etiquetaPeriodo('dia', '2026-12-21')).toBe('lunes 21 de diciembre');
        expect(etiquetaPeriodo('semana', '2026-12-20')).toBe('14 dic – 20 dic 2026');
        expect(etiquetaPeriodo('mes', '2026-12-20')).toBe('diciembre 2026');
        expect(etiquetaPeriodo('todo', '2026-12-20')).toBe('Todas las fechas');
    });
});
