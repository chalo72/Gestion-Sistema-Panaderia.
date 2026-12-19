import { describe, it, expect } from 'vitest';
import { recibimientoInicial, cuadrarRecibimiento, despachoDesdeRecibimiento, textoRecibimiento } from './recibimiento-ruta';
import { resumenDespacho, analizarVendedores, utilidadRuta, pagoVendedor, type Despacho } from './rutas-reparto';

const desp = (p: Partial<Despacho> = {}): Despacho => ({
    id: 'd1', fecha: '2026-12-12', vendedor: 'Guineo', rutaNombre: 'Vereda', estado: 'en_ruta',
    carga: [
        { productoId: 'p500', nombre: 'Pan 500', cantidad: 100, precioUnit: 400, costoUnit: 250, precioPublico: 500 },
        { productoId: 'p1000', nombre: 'Pan 1000', cantidad: 50, precioUnit: 800, costoUnit: 500, precioPublico: 1000 },
    ],
    paradas: [], regreso: [], actualizadoEn: 0, ...p,
} as Despacho);

const llenar = (d: Despacho) => {
    const rec = recibimientoInicial(d);
    rec.lineas[0] = { ...rec.lineas[0], tiendas: 60, casa: 30, devuelto: 10 };          // cuadra
    rec.lineas[1] = { ...rec.lineas[1], tiendas: 20, casa: 20, fiado: 2, regalo: 1, devuelto: 5 }; // faltan 2
    return rec;
};

describe('recibimiento de la ruta', () => {
    it('la tabla sale sola con lo que llevó y los dos precios', () => {
        const rec = recibimientoInicial(desp());
        expect(rec.comisionPct).toBe(20);
        expect(rec.lineas.map(l => [l.nombre, l.llevo, l.precioMayor, l.precioPublico])).toEqual([
            ['Pan 500', 100, 400, 500], ['Pan 1000', 50, 800, 1000],
        ]);
    });

    it('tiendas al precio por mayor, casa en casa al público, 20% del vendedor y lo que entrega', () => {
        const c = cuadrarRecibimiento(llenar(desp()));
        expect(c.ventaTiendas).toBe(60 * 400 + 20 * 800);   // 40.000
        expect(c.ventaCasa).toBe(30 * 500 + 20 * 1000);     // 35.000
        expect(c.ventaTotal).toBe(76600);                    // + fiado 1.600
        expect(c.comision).toBe(15320);                      // 20% de TODA la venta (como utilidadRuta)
        expect(c.entregar).toBe(75000);                      // entrega todo lo cobrado; su % se le paga aparte
        expect(c.fiadoValor).toBe(1600);
        expect(c.regaloValor).toBe(800);
    });

    it('avisa cuando no cuadra el pan', () => {
        const c = cuadrarRecibimiento(llenar(desp()));
        expect(c.cuadra).toBe(false);
        expect(c.faltanUnidades).toBe(2);
        expect(c.filas[1].diferencia).toBe(2);
        expect(c.filas[0].diferencia).toBe(0);
    });

    it('la plata entregada se compara con lo que debía entregar', () => {
        const rec = { ...llenar(desp()), efectivoEntregado: 73000 };
        expect(cuadrarRecibimiento(rec).diferenciaEfectivo).toBe(-2000);
    });

    it('el resumen y el control de vendedores usan el recibimiento', () => {
        const d = desp({ estado: 'liquidado', recibimiento: { ...llenar(desp()), efectivoEntregado: 75000, tiendasVisitadas: 8 } });
        const r = resumenDespacho(d);
        expect(r.ventaBruta).toBe(40000 + 1600);   // tiendas + fiado (regalo a $0)
        expect(r.ventaCasa).toBe(35000);
        expect(r.tiendasVisitadas).toBe(8);
        expect(r.faltanteUnidades).toBe(2);
        expect(r.efectivoDiferencia).toBe(0);      // entregó lo justo
        expect(utilidadRuta(r, d.recibimiento!.comisionPct).comisionVendedor).toBe(cuadrarRecibimiento(d.recibimiento!).comision);
        const v = analizarVendedores([d])[0];
        expect(v.vendedor).toBe('Guineo');
        expect(v.unidadesFaltantes).toBe(2);
    });

    it('lo devuelto queda como regreso (vuelve al inventario)', () => {
        const d = despachoDesdeRecibimiento(desp({ recibimiento: llenar(desp()) }));
        expect(d.regreso).toEqual([{ productoId: 'p500', buenos: 10, danados: 0 }, { productoId: 'p1000', buenos: 5, danados: 0 }]);
    });

    it('trae lo que ya se anotó en la ruta', () => {
        const d = desp({
            paradas: [{ clienteId: 't1', clienteNombre: 'Tienda', visitada: true, cobrado: 0, metodoCobro: 'efectivo',
                lineas: [{ productoId: 'p500', nombre: 'Pan 500', dejado: 12, recogido: 2, motivo: 'sobrante', precioUnit: 400, costoUnit: 250 }] }] as any,
            ventasCasa: [{ id: 'v', hora: '10:00', productoId: 'p1000', nombre: 'Pan 1000', cantidad: 3, precioUnit: 1000, costoUnit: 500, metodo: 'efectivo' }] as any,
        });
        const rec = recibimientoInicial(d);
        expect(rec.lineas[0].tiendas).toBe(10);
        expect(rec.lineas[1].casa).toBe(3);
        expect(rec.tiendasVisitadas).toBe(1);
    });

    it('el pago del vendedor toma el % del recibimiento', () => {
        const d = desp({ estado: 'liquidado', recibimiento: { ...llenar(desp()), comisionPct: 25 } });
        const liq = { ...d, ...despachoDesdeRecibimiento(d), paradas: [], ventasCasa: [] };
        expect(pagoVendedor([liq], 'Guineo', 'pendiente', '2026-12-18').porPagar).toBe(19150); // 25% de 76.600
    });

    it('texto para el historial', () => {
        const t = textoRecibimiento(desp({ recibimiento: { ...llenar(desp()), fiadoA: 'Tienda Don José' } }), n => `$${n}`);
        expect(t).toContain('faltan 2');
        expect(t).toContain('Fiado $1600 a Tienda Don José');
    });
});

import { cajaRutasAbierta, cajasAbiertasHoy, motivoIngresoRuta } from './recibimiento-ruta';

describe('caja Rutas', () => {
    const ahora = new Date('2026-12-18T15:00:00');
    const hoy = new Date('2026-12-18T07:00:00').toISOString();
    const ayer = new Date('2026-12-17T07:00:00').toISOString();
    it('escoge la caja "Rutas" abierta hoy', () => {
        const cajas = [
            { id: 'a', cajaNombre: 'Caja Principal', estado: 'abierta', fechaApertura: hoy },
            { id: 'b', cajaNombre: 'Rutas', estado: 'abierta', fechaApertura: hoy },
        ];
        expect(cajaRutasAbierta(cajas, ahora)?.id).toBe('b');
    });
    it('acepta "Venta de rutas" y no toma una caja de ayer ni una cerrada', () => {
        expect(cajaRutasAbierta([{ id: 'v', cajaNombre: 'Venta de Rutas', estado: 'abierta', fechaApertura: hoy }], ahora)?.id).toBe('v');
        expect(cajaRutasAbierta([{ id: 'x', cajaNombre: 'Rutas', estado: 'abierta', fechaApertura: ayer }], ahora)).toBeNull();
        expect(cajaRutasAbierta([{ id: 'y', cajaNombre: 'Rutas', estado: 'cerrada', fechaApertura: hoy }], ahora)).toBeNull();
    });
    it('sin caja Rutas no escoge otra sola', () => {
        const cajas = [{ id: 'a', cajaNombre: 'Caja Principal', estado: 'abierta', fechaApertura: hoy }];
        expect(cajaRutasAbierta(cajas, ahora)).toBeNull();
        expect(cajasAbiertasHoy(cajas, ahora).map(c => c.id)).toEqual(['a']);
    });
    it('motivo del ingreso', () => {
        expect(motivoIngresoRuta({ rutaNombre: 'Vereda', vendedor: 'Guineo', fecha: '2026-12-18' })).toBe('Ruta Vereda · Guineo · 2026-12-18');
        expect(motivoIngresoRuta({ rutaNombre: 'Ruta Norte', vendedor: 'Ana', fecha: '2026-12-18' })).toBe('Ruta Norte · Ana · 2026-12-18');
    });
});
