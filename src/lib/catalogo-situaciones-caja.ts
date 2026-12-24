/**
 * Catálogo de situaciones de robo y descuido en una panadería con caja.
 * Es la "biblioteca" del vigilante: cada situación dice cómo se ve, de dónde salió
 * y qué la detecta (los datos de la app, el video, o los dos).
 *
 * Fuentes: listas abiertas de fraude de cajeros (Departamento de Defensa de EE. UU.,
 * Policía de Australia del Sur, literatura de "sweethearting") + lo que enseñó Gonzalo
 * con videos reales (2026-12-23). Se amplía con cada caso nuevo que él marque.
 */
import type { ReglaId } from '@/lib/reglas-fraude-caja';

export type GrupoSituacion = 'caja' | 'mostrador' | 'consumo' | 'atencion' | 'aseo';
export type ComoSeDetecta = 'datos' | 'video' | 'ambos';
export type EstadoSituacion = 'lista' | 'pendiente';

export type Situacion = {
    id: string;
    grupo: GrupoSituacion;
    nombre: string;
    comoSeVe: string;
    detecta: ComoSeDetecta;
    /** Regla de datos que ya la cubre (si existe). */
    regla?: ReglaId;
    estado: EstadoSituacion;
    fuente: 'gonzalo' | 'listas-abiertas';
};

export const CATALOGO_SITUACIONES: Situacion[] = [
    // ── Caja ──
    { id: 'mano-a-cintura', grupo: 'caja', nombre: 'Mano a la cintura o bolsillo con plata en la mano', comoSeVe: 'Saca la mano del cajón, pasa el billete a la otra mano y baja las manos fuera de la vista hacia la cintura, mientras mira a otra persona. A veces repite el gesto.', detecta: 'video', estado: 'pendiente', fuente: 'gonzalo' },
    { id: 'cajon-sin-venta', grupo: 'caja', nombre: 'Cajón abierto sin venta en curso', comoSeVe: 'El cajón se abre y no hay venta ni retiro anotado en ese momento.', detecta: 'ambos', estado: 'pendiente', fuente: 'listas-abiertas' },
    { id: 'bolsa-junto-al-cajon', grupo: 'caja', nombre: 'Bolsa u objeto junto al cajón', comoSeVe: 'Una bolsa o bulto queda pegado al cajón mientras se cuenta plata.', detecta: 'video', estado: 'pendiente', fuente: 'gonzalo' },
    { id: 'billete-al-celular', grupo: 'caja', nombre: 'Billete guardado en el celular o la ropa', comoSeVe: 'La plata desaparece detrás del celular, la manga o la prenda.', detecta: 'video', estado: 'pendiente', fuente: 'gonzalo' },
    { id: 'faltantes-repetidos', grupo: 'caja', nombre: 'Faltante pequeño y constante (robo hormiga)', comoSeVe: 'La misma persona cierra con faltante varias veces en pocos días.', detecta: 'datos', regla: 'faltantes_repetidos', estado: 'lista', fuente: 'listas-abiertas' },
    { id: 'retiros-sin-motivo', grupo: 'caja', nombre: 'Retiros de caja sin motivo', comoSeVe: 'Saca plata varias veces y no escribe para qué.', detecta: 'datos', regla: 'retiros_sospechosos', estado: 'lista', fuente: 'listas-abiertas' },
    { id: 'retiros-fraccionados', grupo: 'caja', nombre: 'Retiro grande partido en varios chicos', comoSeVe: 'Varios retiros que no llegan al límite de alerta pero sumados son grandes.', detecta: 'datos', regla: 'retiros_sospechosos', estado: 'lista', fuente: 'listas-abiertas' },
    { id: 'ventas-en-cero', grupo: 'caja', nombre: 'Ventas en $0 o sin productos', comoSeVe: 'Se "vende" nada para abrir el cajón o tapar un movimiento.', detecta: 'datos', regla: 'ventas_en_cero', estado: 'lista', fuente: 'listas-abiertas' },
    { id: 'ventas-fuera-de-horario', grupo: 'caja', nombre: 'Ventas con la panadería cerrada', comoSeVe: 'Se registran ventas de madrugada o de noche cuando no se atiende.', detecta: 'datos', regla: 'ventas_fuera_de_horario', estado: 'lista', fuente: 'listas-abiertas' },
    { id: 'conteo-fuera-de-ventana', grupo: 'caja', nombre: 'Conteo de caja sin las manos a la vista', comoSeVe: 'En las horas de conteo (2:00–2:30 y 9:45–10:00) se cuenta con manos bajas, puño cerrado o tapando.', detecta: 'video', estado: 'pendiente', fuente: 'gonzalo' },
    { id: 'anulacion-falsa', grupo: 'caja', nombre: 'Anulaciones o devoluciones falsas', comoSeVe: 'Se anota la venta, se anula y la plata queda afuera. La app todavía no guarda las anulaciones, hay que empezar a registrarlas.', detecta: 'datos', estado: 'pendiente', fuente: 'listas-abiertas' },
    { id: 'cuadre-corregido', grupo: 'caja', nombre: 'Cuadre corregido después de cerrar', comoSeVe: 'Se edita el cuadre de una caja cerrada para tapar una diferencia.', detecta: 'datos', estado: 'pendiente', fuente: 'listas-abiertas' },
    // ── Mostrador ──
    { id: 'pan-regalado', grupo: 'mostrador', nombre: 'Pan regalado a amigos o familia (sweethearting)', comoSeVe: 'Entrega producto a alguien conocido sin cobrarlo o cobrando menos.', detecta: 'ambos', estado: 'pendiente', fuente: 'listas-abiertas' },
    { id: 'pan-sin-anotar', grupo: 'mostrador', nombre: 'Producto que sale y no se anota', comoSeVe: 'Se entrega pan y la venta no aparece en el sistema.', detecta: 'ambos', estado: 'pendiente', fuente: 'gonzalo' },
    { id: 'cliente-se-va-sin-pagar', grupo: 'mostrador', nombre: 'Cliente que come y se va sin pagar', comoSeVe: 'Se sienta, consume y sale sin pasar por caja.', detecta: 'video', estado: 'pendiente', fuente: 'gonzalo' },
    { id: 'regalo-de-cliente-sin-anotar', grupo: 'mostrador', nombre: 'Plata que un cliente deja de regalo y no se anota', comoSeVe: 'Un cliente deja dinero extra y no entra a la caja.', detecta: 'ambos', estado: 'pendiente', fuente: 'gonzalo' },
    // ── Consumo ──
    { id: 'consumo-sin-registrar', grupo: 'consumo', nombre: 'Empleada que consume sin registrarlo', comoSeVe: 'Come pan o toma algo de la vitrina y no queda en el módulo de Consumo.', detecta: 'ambos', estado: 'pendiente', fuente: 'gonzalo' },
    // ── Atención y aseo ──
    { id: 'mala-atencion', grupo: 'atencion', nombre: 'Mala atención al cliente', comoSeVe: 'Trato seco, demora sin atender, no saluda.', detecta: 'ambos', estado: 'pendiente', fuente: 'gonzalo' },
    { id: 'aseo-descuidado', grupo: 'aseo', nombre: 'Mostrador, mesas o vitrina sucias', comoSeVe: 'Suciedad visible que se queda por mucho tiempo.', detecta: 'video', estado: 'pendiente', fuente: 'gonzalo' },
];

export const resumenCatalogo = () => ({
    total: CATALOGO_SITUACIONES.length,
    listas: CATALOGO_SITUACIONES.filter(s => s.estado === 'lista').length,
    pendientes: CATALOGO_SITUACIONES.filter(s => s.estado === 'pendiente').length,
});
