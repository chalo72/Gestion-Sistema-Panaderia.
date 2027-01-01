// Tipos para el sistema de control de precios

// Importar nuevos tipos del ecosistema Antigravity
export * from './product-variants';
export * from './payment-system';
export * from './categories';

export type ProductoTipo = 'ingrediente' | 'elaborado';

export interface Producto {
  id: string;
  nombre: string;
  categoria: string;
  descripcion?: string;
  precioVenta: number;
  precioCompra?: number;  // Para productos customizados en POS
  margenUtilidad: number;
  tipo: ProductoTipo; // 'ingrediente' para materias primas, 'elaborado' para panes/tortas
  costoBase?: number;  // Costo calculado si es elaborado, o manual si es ingrediente sin proveedor
  imagen?: string;
  createdAt: string;
  updatedAt?: string; // PROTEGIDO: Corregido para compatibilidad con DBProducto (opcional en DB)
  descuentoMayorista?: number; // Descuento porcentual específico para venta mayorista
  comisionRepartidor?: number; // % del precio mayorista que gana el repartidor
  unidadesPaquete?: number;    // Pan de empaque: unidades que trae cada paquete
  /** Precio de venta del paquete completo en el Punto de Venta (2026-11-18). Vacío = solo por unidad. */
  precioVentaPaquete?: number;
}

export interface IngredienteReceta {
  id: string;
  recetaId: string;
  productoId: string; // El ID del producto tipo 'ingrediente'
  cantidad: number;
  unidad: string; // gr, kg, ml, l, unidad
  costoCalculado: number; // Precio al momento de la receta o dinámico
}

export interface Receta {
  id: string;
  productoId: string; // El ID del producto tipo 'elaborado'
  ingredientes: IngredienteReceta[];
  porcionesResultantes: number;
  costoTotal: number;
  costoPorPorcion: number;
  instrucciones?: string;
  temperaturaHorno?: number; // Grados C
  tiempoHorneado?: number;   // Minutos
  tiempoFermentacion?: number; // Minutos
  dificultad?: 'facil' | 'medio' | 'maestro';
  fechaActualizacion: string;
}

// ============================================
// PRODUCCION (FABRICACION)
// ============================================

export type ProduccionEstado = 'planeado' | 'en_proceso' | 'completado' | 'cancelado';

export interface OrdenProduccion {
  id: string;
  productoId: string; // ID del producto tipo 'elaborado'
  cantidadPlaneada: number;
  cantidadCompletada: number;
  estado: ProduccionEstado;
  fechaInicio: string;
  fechaFin?: string;
  usuarioId: string;
  notas?: string;
  lote?: string;
  costoEstimadoTotal: number;
  // Nuevos campos para sistema avanzado
  formulacionId?: string;       // Referencia a la formulación base usada
  modeloPanId?: string;         // Modelo de pan específico
  arrobasUsadas?: number;       // Cantidad de arrobas de masa
  mermaKg?: number;             // Kg de merma registrada
  costoRealTotal?: number;      // Costo real al finalizar
}

// ============================================
// SISTEMA DE FORMULACIÓN POR ARROBA
// ============================================

// Constante oficial Dulce Placer: 1 arroba = 12.5 kg = 12500 g (agentspec + Director AUTORIZO 2026-07-26)
export const ARROBA_KG = 12.5;
/** Gramos por arroba — usar en cálculos de panes/masa */
export const ARROBA_GR = ARROBA_KG * 1000; // 12500

// Ingrediente dentro de una formulación (por arroba)
export interface IngredienteFormulacion {
  id: string;
  formulacionId: string;
  productoId: string;        // ID del insumo/ingrediente
  cantidadPorArroba: number; // Cantidad necesaria por arroba de masa
  unidad: 'gr' | 'kg' | 'ml' | 'l' | 'und';
  porcentajePanadero?: number; // % sobre la harina (opcional)
  costoUnitario: number;     // Costo por unidad al momento de registrar
  costoTotalArroba: number;  // cantidadPorArroba * costoUnitario
}

// Formulación base (receta maestra por arroba)
export interface FormulacionBase {
  id: string;
  nombre: string;              // Ej: "Masa Pan Francés", "Masa Integral"
  descripcion?: string;
  categoria: 'panes' | 'pasteleria' | 'tortas' | 'hojaldres' | 'galletas' | 'dulces' | 'especiales';
  ingredientes: IngredienteFormulacion[];
  rendimientoBaseKg: number;   // Kg de masa resultante por arroba (~ARROBA_KG pero puede variar)
  /**
   * Kg reales de masa por 1 arroba medidos en báscula (Dulce Placer).
   * Ej.: masa de sal = 21; hojaldre = 19.32 (media arroba = 9.66 kg).
   * Si falta, `resolverKgPorArrobaMasa` usa defaults por nombre o rendimientoBaseKg.
   * La arroba de compras/harina sigue siendo ARROBA_KG = 12.5.
   */
  kgPorArrobaReal?: number;
  costoTotalArroba: number;    // Suma de costos de ingredientes
  tiempoFermentacion?: number; // Minutos
  tiempoHorneado?: number;     // Minutos
  temperaturaHorno?: number;   // Grados C
  instrucciones?: string;
  activo: boolean;
  fechaActualizacion: string;
  mixProduccion?: MixItemProduccion[];  // Distribución % de modelos de pan por arroba
  empasteConfig?: {                     // NUEVO: Configuración de empaste global para esta masa
    porcentajeVitina: number;           // Ej: 9 para 9%
    cortesPorArroba: number;            // Ej: 4 para 1/4 de arroba por pastón
  };
}

// ============================================
// MODELOS DE PAN POR FORMULACIÓN
// ============================================

/** Categoría de producción: define qué tipo de producto es el modelo de pan
 *  y en qué turno del panadero se produce. */
export type CategoriaProduccion =
  | 'pan_sal'         // 🍞 Pan salado corriente
  | 'pan_dulce'       // 🍬 Pan dulce corriente
  | 'empacado_sal'    // 📦 Pan de sal empacado (bolsa grande)
  | 'empacado_dulce'  // 📦 Pan de dulce empacado (bolsa grande)
  | 'hojaldrado'      // 🥐 Hojaldrados (cuernitos, palmeritas, etc.)
  | 'torta'           // 🎂 Tortas
  | 'galleta'         // 🍪 Galletas
  | 'otro';           // 📌 Sin clasificar

export interface ModeloPan {
  id: string;
  nombre: string;              // Ej: "Pan Francés 80gr", "Mogolla 50gr"
  productoId?: string;         // Referencia exacta al producto final en el inventario para evitar errores de enlace
  formulacionId: string;       // Qué formulación de masa usa
  pesoUnitarioGr: number;      // Peso de cada unidad en gramos
  panesPorArroba: number;      // Calculado: (ARROBA_KG * 1000) / pesoUnitarioGr
  precioVentaUnitario: number; // Precio de venta sugerido
  costoUnitario: number;       // Calculado desde formulación
  margenPorcentaje: number;    // Margen de ganancia
  mermaEstimada: number;       // % de pérdida estimado en formado/horneado
  piezasPorLata?: number;      // Cuántos panes caben en una lata
  ingredientesAdicionales?: {  // Rellenos específicos para este pan (Queso, Arequipe) - Siempre por pan
    productoId: string;
    cantidad: number;
    unidad: string;
    costo: number;
  }[];
  piqueEmpaste?: {             // NUEVO: Información del bloque de masa y su empaste (Vitina/Hojaldre)
    pesoMasaGr: number;
    cortes: number;
    latas?: number;            // Cuántas latas rinde este pique
    insumoId?: string;
    cantidadInsumo?: number;
    unidadInsumo?: string;
    costoInsumoCalculado?: number;
  };
  imagen?: string;
  productoCatalogoId?: string; // ID del producto asociado en el POS (Catálogo General)
  aiAnalisis?: {               // NUEVO: Análisis de rentabilidad IA individual
    margen: number;
    tipo: 'perdida' | 'bajo' | 'estrella' | 'normal';
    consejo: string;
    fechaAnalisis: string;
  };
  velocidadVenta?: 'estrella' | 'alta' | 'media' | 'baja' | 'nuevo'; // Velocidad de rotación en vitrina
  prioridadRotacion?: 'alta' | 'normal'; // Si es un pan que se daña rápido
  categoriaProduccion?: CategoriaProduccion; // NUEVO: Categoría de turno de producción
  activo: boolean;
  createdAt: string;
}

// ============================================
// CONTROL DE INSUMOS Y PEDIDOS
// ============================================

// Proyección de necesidades de insumos
export interface ProyeccionInsumo {
  productoId: string;
  nombreProducto: string;
  cantidadNecesaria: number;
  unidad: string;
  stockActual: number;
  stockMinimo: number;
  deficit: number;              // cantidadNecesaria - stockActual (si es positivo)
  costoEstimado: number;
  proveedorRecomendado?: string;
}

// Pedido de insumos generado automáticamente
export interface PedidoInsumoProduccion {
  id: string;
  fechaGeneracion: string;
  arrobasPlanificadas: number;
  formulacionId: string;
  items: ProyeccionInsumo[];
  costoTotalEstimado: number;
  estado: 'borrador' | 'aprobado' | 'enviado' | 'recibido';
  notas?: string;
}

// ============================================
// CONTROL DE CALIDAD — PRE-VENTA
// ============================================

export type MotivoRechazo = 'quemado' | 'amogañado' | 'deforme' | 'crudo' | 'mala_rotacion' | 'sobreproduccion' | 'otro';
export type ResponsableRechazo = 'panadero' | 'vendedora' | 'panaderia';

export interface RechazoCalidad {
  motivo: MotivoRechazo;
  cantidad: number;
  responsable: ResponsableRechazo;
  nombreResponsable?: string;
  notas?: string;
}

export interface InspeccionCalidad {
  id: string;
  ordenProduccionId: string;
  modeloNombre: string;
  productoNombre: string;
  fechaInspeccion: string;
  cantidadProducida: number;
  cantidadContada: number;
  rechazos: RechazoCalidad[];
  cantidadAprobada: number;
  porcentajeRechazo: number;
  precioUnitario: number;
  valorPerdidaTotal: number;
  notas?: string;
}

// ── FIFO / ROTACIÓN DE LOTES ──────────────────
export type LoteEstado = 'disponible' | 'despachado' | 'vencido';

export interface LoteStock {
  id: string;
  ordenProduccionId: string;
  modeloNombre: string;
  productoNombre: string;
  fechaProduccion: string;
  cantidadInicial: number;
  cantidadDisponible: number;
  precioUnitario: number;
  costoUnitario: number;
  estado: LoteEstado;
  despachos: DespachoLote[];
}

export interface DespachoLote {
  id: string;
  fecha: string;
  cantidad: number;
  usuarioNombre: string;
}

// ============================================
// TIPOS DE LATA — Configuración por admin
// ============================================

export interface TipoLata {
  id: string;
  nombre: string;          // "Lata Grande", "Lata Mediana", "Lata Galletas"
  anchoCm: number;         // Ancho en centímetros
  largoCm: number;         // Largo en centímetros
  capacidades: CapacidadLata[];  // Una lata puede tener distintas capacidades según el pan
  activo: boolean;
  color?: string;          // Color para identificar visualmente en la UI
}

export interface CapacidadLata {
  modeloPanId: string;     // Qué modelo de pan
  piezas: number;          // Cuántos panes caben en esta lata
}

// ============================================
// MIX DE PRODUCCIÓN — Distribución % por formulación
// ============================================

export interface MixItemProduccion {
  modeloPanId: string;
  porcentaje: number;      // 0–100. Suma de todos los items de una formulación = ≤100
  tipoLataId?: string;     // Qué lata usa por defecto este pan en esta formulación
  orden: number;           // Para ordenar en la lista del panadero
}

// ============================================
// PLAN SEMANAL DE PRODUCCIÓN
// ============================================

export interface PlanSemanaItem {
  id: string;
  formulacionId: string;
  modeloId: string;
  arrobas: number;
}

// días[0]=domingo, días[1]=lunes ... días[6]=sábado (igual que Date.getDay())
export interface PlanSemana {
  dias: PlanSemanaItem[][];
  updatedAt: string;
}

// ============================================
// PROGRAMACIÓN SEMANAL FLEXIBLE POR CATEGORÍAS
// ============================================

/** Asignación de arrobas a una categoría dentro de un día */
export interface AsignacionCategoria {
  categoria: CategoriaProduccion;
  arrobas: number; // Arrobas asignadas a esta categoría ese día
}

/** Configuración de un día en la programación semanal flexible */
export interface ProgramacionDia {
  categorias: AsignacionCategoria[]; // Categorías y sus arrobas asignadas
  capacidadReferencia: number;       // Arrobas totales de referencia (ej: 3)
  notas?: string;                    // Notas del Director para este día
}

/** Programación semanal flexible — el Director la actualiza cuando quiera */
export interface ProgramacionSemanaFlexible {
  semanaId: string;   // Ej: "2026-W33" (año-semana ISO)
  fechaInicio: string; // Lunes de esa semana YYYY-MM-DD
  dias: ProgramacionDia[]; // índice 0=lunes ... 6=domingo
  updatedAt: string;
}

/** Registro de producción perdida y su estado de recuperación */
export interface DiaProduccionPerdido {
  id: string;
  fecha: string;          // YYYY-MM-DD del día que no se produjo
  diaSemana: number;      // 0=domingo ... 6=sábado
  categoriasPerdidas: AsignacionCategoria[]; // Qué categorías no se hicieron
  estado: 'pendiente' | 'recuperado_parcial' | 'recuperado' | 'cancelado';
  accionTomada?: 'recuperar_hoy' | 'postergar' | 'cancelar';
  fechaResolucion?: string;
  notas?: string;
}

export interface PlanDiarioMasa {
  formulacionId: string;
  nombre: string;
  arrobas: number;
  vitinaManual?: {
    totalGr: number;
    porCorteGr: number;
    masaFinalCorteKg: number;
    numCortes: number;
  };
}

export interface PlanDiarioItem {
  id: string;
  formulacionId: string;
  modeloId: string;
  arrobas: number;
  piezas: number;
  piqueGr?: number;
}

export interface PlanProduccionDiario {
  id: string;
  fecha: string;        // YYYY-MM-DD
  masasObjetivo: PlanDiarioMasa[];
  items: PlanDiarioItem[];
  creadoEn: string;
  estado: 'planeado' | 'en_proceso' | 'completado';
}

export type EstadoDiaPerdido = 'ignorar' | 'postergar' | 'pendiente';

export interface DiaPerdido {
  diaSemana: number;  // 0-6
  fecha: string;      // YYYY-MM-DD
  items: PlanSemanaItem[];
  estado: EstadoDiaPerdido;
}

// ============================================
// REGISTRO DE MERMAS Y DESPERDICIOS
// ============================================

export type TipoMerma = 'formado' | 'horneado' | 'enfriamiento' | 'empaque' | 'otro';

export interface RegistroMerma {
  id: string;
  ordenProduccionId: string;
  tipoMerma: TipoMerma;
  cantidadKg: number;
  motivo: string;
  fechaRegistro: string;
  usuarioId: string;
}

// ============================================
// HISTORIAL Y TRAZABILIDAD
// ============================================

export interface LoteProduccion {
  id: string;
  codigo: string;              // Ej: "LOT-2026-02-28-001"
  ordenProduccionId: string;
  formulacionId: string;
  modeloPanId: string;
  fechaProduccion: string;
  arrobasUsadas: number;
  unidadesProducidas: number;
  mermaTotal: number;
  costoTotalReal: number;
  costoUnitarioReal: number;
  rendimientoReal: number;     // % vs rendimiento esperado
  insumosConsumidos: {
    productoId: string;
    cantidadUsada: number;
    loteInsumo?: string;       // Para trazabilidad hacia atrás
  }[];
}

// ============================================
// AUDITORÍAS DE PRODUCCIÓN
// ============================================
export interface AuditoriaItem {
  modeloId: string;
  masaReqKg: number;
  panesReales: number;
  porcentajeArroba: number;
}

export interface AuditoriaProduccion {
  id: string;
  fecha: string; // YYYY-MM-DD
  formulacionId: string;
  cantidadArrobas: number;
  masaTotalKg: number;
  masaConsumidaKg: number;
  masaLibreKg: number;
  detalles: AuditoriaItem[];
  analisisIA?: string;
  createdAt: string;
}

export interface Categoria {
  id: string;
  nombre: string;
  color: string;
  icono?: string;
  tipo?: 'venta' | 'insumo';
}

export interface Proveedor {
  id: string;
  nombre: string;
  contacto?: string;
  telefono?: string;
  email?: string;
  direccion?: string;
  ubicacion?: string; // pueblo, ciudad, corregimiento o vereda
  imagen?: string;
  calificacion?: number; // 1-5 estrellas
  createdAt: string;
}

export interface PrecioProveedor {
  id: string;
  productoId: string;
  proveedorId: string;
  precioCosto: number;
  fechaActualizacion: string;
  notas?: string;
  destino?: 'venta' | 'insumo';
  tipoEmbalaje?: string;
  cantidadEmbalaje?: number;
}

export interface HistorialPrecio {
  id: string;
  productoId: string;
  proveedorId: string;
  precioAnterior: number;
  precioNuevo: number;
  fechaCambio: string;
}

export interface AlertaPrecio {
  id: string;
  productoId: string;
  proveedorId: string;
  tipo: 'subida' | 'bajada';
  precioAnterior: number;
  precioNuevo: number;
  diferencia: number;
  porcentajeCambio: number;
  fecha: string;
  leida: boolean;
  /** Presente cuando la alerta es por un cambio de PRECIO DE VENTA hecho por un usuario
   * (ej. vendedora corrigiendo el precio desde el buscador de Ventas), no un cambio de
   * costo de proveedor. Si está presente, no hay proveedor real involucrado. */
  usuarioNombre?: string;
}

// NUEVO: Sistema de Pre-Pedidos
export interface PrePedidoItem {
  id: string;
  productoId: string;
  proveedorId: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface PrePedido {
  id: string;
  nombre: string; // Nombre del pedido (ej: "Pedido Enero 2024")
  numeroOrden?: string; // OC-001, OC-002... generado automáticamente
  proveedorId: string;
  items: PrePedidoItem[];
  total: number;
  presupuestoMaximo: number;
  estado: 'borrador' | 'confirmado' | 'enviado' | 'recibido' | 'rechazado';
  notas?: string;
  fechaEntregaEsperada?: string; // ISO string — cuándo llega el pedido
  fechaCreacion: string;
  fechaActualizacion: string;
  abonos?: PagoCredito[]; // Pagos parciales a la factura
  fotoFactura?: string; // Evidencia de la orden
}

// Tipos de moneda soportadas
export type MonedaCode = 'EUR' | 'COP' | 'USD' | 'MXN' | 'ARS' | 'CLP' | 'PEN' | 'VES';

export interface Moneda {
  code: MonedaCode;
  nombre: string;
  simbolo: string;
  locale: string;
}

// Monedas disponibles
export const MONEDAS: Moneda[] = [
  { code: 'EUR', nombre: 'Euro', simbolo: '€', locale: 'es-ES' },
  { code: 'COP', nombre: 'Peso Colombiano', simbolo: '$', locale: 'es-CO' },
  { code: 'USD', nombre: 'Dólar Estadounidense', simbolo: 'US$', locale: 'en-US' },
  { code: 'MXN', nombre: 'Peso Mexicano', simbolo: '$', locale: 'es-MX' },
  { code: 'ARS', nombre: 'Peso Argentino', simbolo: '$', locale: 'es-AR' },
  { code: 'CLP', nombre: 'Peso Chileno', simbolo: '$', locale: 'es-CL' },
  { code: 'PEN', nombre: 'Sol Peruano', simbolo: 'S/', locale: 'es-PE' },
  { code: 'VES', nombre: 'Bolívar Venezolano', simbolo: 'Bs.', locale: 'es-VE' },
];

export interface Configuracion {
  margenUtilidadDefault: number;
  ajusteAutomatico: boolean;
  notificarSubidas: boolean;
  umbralAlerta: number; // Porcentaje mínimo de cambio para alertar
  categorias: Categoria[];
  moneda: MonedaCode;
  nombreNegocio: string;
  direccionNegocio?: string;
  telefonoNegocio?: string;
  emailNegocio?: string;
  impuestoPorcentaje: number;
  mostrarUtilidadEnLista: boolean;
  presupuestoMensual?: number;
  categoriasBorradas?: string[];  // NOMBRES de categorías eliminadas — nunca se re-agregan al iniciar
  seedCompletado?: boolean;       // true = ya se sembró datos iniciales, no repetir
  publicUrl?: string;             // URL de producción (Vercel) para enlaces de acceso
  unidades?: string[];
  destinos?: string[];
  carpetasClientes?: string[];  // NUEVO: Nombres de carpetas/categorías para los créditos de clientes
  aiMode?: 'local' | 'hybrid' | 'off'; // MODO DE IA: Local, Híbrido o Apagado (Kill Switch)
  latasPorHorno?: number;       // Capacidad del horno en latas
  pesoArrobaKg?: number;        // Peso de la arroba configurable (default ARROBA_KG = 12.5)
  tiposLata?: TipoLata[];       // Tipos de lata configurados por el admin
  tiposDia?: TipoDiaConfig[];   // Plantillas de día: Normal, Alto, Evento
  whatsappApiKey?: string;      // API key de CallMeBot para envío automático sin interacción
  n8nWebhookUrl?: string;       // NUEVO: URL del webhook de N8N para automatización de marketing
}

// Plantilla de tipo de día de producción
export interface TipoDiaConfig {
  id: string;
  nombre: string;            // "Normal", "Alto", "Festivo", "Evento"
  color: string;             // Para mostrar en el calendario
  distribucionArrobas: DistribucionArrobasDia[];
}

export interface DistribucionArrobasDia {
  formulacionId: string;
  arrobas: number;
}

export type ViewType = 'dashboard' | 'productos' | 'proveedores' | 'precios' | 'alertas' | 'prepedidos' | 'configuracion' | 'login' | 'usuarios' | 'inventario' | 'recepciones' | 'roles' | 'recetas' | 'ventas' | 'caja' | 'ahorro' | 'gastos' | 'reportes' | 'produccion' | 'historial-ventas' | 'cargamasiva' | 'listapreciosproincial' | 'creditos' | 'trabajadores' | 'mayoristas' | 'oficina' | 'agentes-ia' | 'clientes' | 'seguridad' | 'comunicaciones' | 'asistencia' | 'nomina' | 'boveda' | 'inversiones' | 'plan-negocio' | 'expedientes' | 'fiados-empleados' | 'marketing-studio' | 'monetizacion-influencer' | 'pedidos-tortas' | 'control-merma' | 'modo-ayudante' | 'mi-ruta';

export interface RegistroAsistencia {
  id: string;
  trabajadorId: string;
  trabajadorNombre: string;
  tipo: 'entrada' | 'salida';
  fecha: string;       // YYYY-MM-DD
  hora: string;        // HH:MM
  createdAt: string;   // ISO
  origen?: 'manual' | 'salida-automatica'; // marcado desde Nómina (no por la trabajadora en el kiosko)
}

// ============================================
// SISTEMA DE SEGURIDAD ANTI-FRAUDE
// ============================================

export type NivelAlerta = 'critica' | 'alta' | 'media' | 'info';
export type TipoAlerta =
  | 'faltante_caja'
  | 'venta_precio_bajo'
  | 'descuento_excesivo'
  | 'patron_ventas_bajo'
  | 'venta_eliminada'
  | 'inventario_faltante'
  | 'turno_sin_cerrar'
  | 'cliente_frecuente_descuento'
  | 'deudor_retornado'
  | 'fraude_empleado'
  | 'billete_falso'
  | 'actividad_sospechosa'
  | 'agente_ia';

export interface AlertaSeguridad {
  id: string;
  tipo: TipoAlerta;
  nivel: NivelAlerta;
  titulo: string;
  descripcion: string;
  fecha: string;
  vendedora?: string;
  leida: boolean;
  datos?: Record<string, any>;
}

export interface CuadreTurno {
  id: string;
  usuarioId: string;
  usuarioNombre: string;
  fechaApertura: string;
  fechaCierre: string;
  montoApertura: number;
  montoDeclarado: number;
  montoEsperado: number;
  diferencia: number;
  ventasEfectivo: number;
  ventasNequi: number;
  ventasTransferencia: number;
  ventasCredito: number;
  totalVentas: number;
  alertaGenerada: boolean;
}

export interface ConfigSeguridad {
  toleranciaFaltanteCaja: number;
  descuentoMaxSinPin: number;
  precioMinimoVenta: number;
  alertarPatronBajoVentas: boolean;
  horasParaAlertaTurnoAbierto: number;
  whatsappAdmin: string;
  pinGerente: string;
  activado: boolean;
  geolocalizacionHabilitada: boolean;
  horariosRestringidos: boolean;
  horaInicioPermitida: string;
  horaFinPermitida: string;
  apiType: 'local' | 'anthropic' | 'openai';
  apiKeyCloud: string;
  ollamaUrl: string;
  modeloOllamaTexto: string;
  /** Retiros de caja desde este monto generan alerta (además de quedar registrados). */
  alertaRetiroDesde?: number;
}

export interface ExpedienteDeudor {
  id: string;
  clienteNombre: string;
  descripcionFisica: string;
  fechaRegistro: string;
  montoDeuda: number;
  fotoCctv?: string;
  observaciones?: string;
  estado: 'pendiente' | 'recuperado';
  fechaRecuperacion?: string;
}

export interface IncidenteVendedor {
  id: string;
  vendedorId: string;
  vendedorNombre: string;
  tipoIncidente: 'cancelacion_sospechosa' | 'despacho_sin_cobro' | 'descuento_excesivo';
  fecha: string;
  descripcion: string;
  montoEstimado?: number;
  evidenciaUrl?: string;
  revisado: boolean;
}

export interface LogActividad {
  id: string;
  usuarioId: string;
  usuarioNombre: string;
  fecha: string;
  pantalla: string;
  accion: string;
  detalles?: string;
}

// ============================================
// SISTEMA DE ROLES Y PERMISOS
// ============================================

export type UserRole = 'ADMIN' | 'GERENTE' | 'CONTROL_FINANCIERO' | 'COMPRADOR' | 'VENDEDOR' | 'PANADERO' | 'AUXILIAR';

export interface Usuario {
  id: string;
  email: string;
  nombre: string;
  apellido?: string;
  rol: UserRole;
  activo: boolean;
  ultimoAcceso?: string;
  createdAt: string;
  password?: string;
  avatar?: string;
}


// Permisos granulares del sistema
export type Permission =
  // Productos
  | 'VER_PRODUCTOS'
  | 'CREAR_PRODUCTOS'
  | 'EDITAR_PRODUCTOS'
  | 'ELIMINAR_PRODUCTOS'
  // Precios
  | 'VER_PRECIOS'
  | 'VER_PRECIO_VENTA'
  | 'VER_PRECIO_COSTO'
  | 'VER_MARGEN'
  | 'EDITAR_PRECIOS'
  // Proveedores
  | 'VER_PROVEEDORES'
  | 'CREAR_PROVEEDORES'
  | 'EDITAR_PROVEEDORES'
  | 'ELIMINAR_PROVEEDORES'
  // Pre-pedidos
  | 'VER_PREPEDIDOS'
  | 'CREAR_PREPEDIDOS'
  | 'EDITAR_PREPEDIDOS'
  | 'ELIMINAR_PREPEDIDOS'
  // Alertas
  | 'VER_ALERTAS'
  | 'GESTIONAR_ALERTAS'
  // Configuración
  | 'VER_CONFIGURACION'
  | 'EDITAR_CONFIGURACION'
  // Usuarios
  | 'VER_USUARIOS'
  | 'CREAR_USUARIOS'
  | 'EDITAR_USUARIOS'
  | 'ELIMINAR_USUARIOS'
  // Dashboard
  | 'VER_DASHBOARD'
  | 'VER_ESTADISTICAS'
  // Inventario
  | 'VER_INVENTARIO'
  | 'GESTIONAR_INVENTARIO'
  // Recepciones
  | 'VER_RECEPCIONES'
  | 'CREAR_RECEPCIONES'
  // Ventas
  | 'VER_VENTAS'
  | 'GESTIONAR_VENTAS'
  | 'ABRIR_CERRAR_CAJA'
  | 'VER_FINANZAS'
  // Producción
  | 'VER_PRODUCCION'
  | 'GESTIONAR_PRODUCCION'
  // Reportes / Análisis Financiero (acceso específico sin abrir todo VER_FINANZAS)
  | 'VER_REPORTES'
  // Exportación
  | 'EXPORTAR_DATOS';

// Matriz de permisos por rol
export const ROLE_PERMISSIONS: Record<UserRole, Permission[]> = {
  ADMIN: [
    'VER_PRODUCTOS', 'CREAR_PRODUCTOS', 'EDITAR_PRODUCTOS', 'ELIMINAR_PRODUCTOS',
    'VER_PRECIOS', 'VER_PRECIO_VENTA', 'VER_PRECIO_COSTO', 'VER_MARGEN', 'EDITAR_PRECIOS',
    'VER_PROVEEDORES', 'CREAR_PROVEEDORES', 'EDITAR_PROVEEDORES', 'ELIMINAR_PROVEEDORES',
    'VER_PREPEDIDOS', 'CREAR_PREPEDIDOS', 'EDITAR_PREPEDIDOS', 'ELIMINAR_PREPEDIDOS',
    'VER_ALERTAS', 'GESTIONAR_ALERTAS',
    'VER_CONFIGURACION', 'EDITAR_CONFIGURACION',
    'VER_USUARIOS', 'CREAR_USUARIOS', 'EDITAR_USUARIOS', 'ELIMINAR_USUARIOS',
    'VER_DASHBOARD', 'VER_ESTADISTICAS',
    'VER_INVENTARIO', 'GESTIONAR_INVENTARIO',
    'VER_RECEPCIONES', 'CREAR_RECEPCIONES',
    'VER_VENTAS', 'GESTIONAR_VENTAS', 'ABRIR_CERRAR_CAJA', 'VER_FINANZAS', 'VER_REPORTES',
    'VER_PRODUCCION', 'GESTIONAR_PRODUCCION',
    'EXPORTAR_DATOS',
  ],
  GERENTE: [
    'VER_PRODUCTOS', 'CREAR_PRODUCTOS', 'EDITAR_PRODUCTOS',
    'VER_PRECIOS', 'VER_PRECIO_VENTA', 'VER_PRECIO_COSTO', 'VER_MARGEN', 'EDITAR_PRECIOS',
    'VER_PROVEEDORES', 'CREAR_PROVEEDORES', 'EDITAR_PROVEEDORES',
    'VER_PREPEDIDOS', 'CREAR_PREPEDIDOS', 'EDITAR_PREPEDIDOS',
    'VER_ALERTAS', 'GESTIONAR_ALERTAS',
    'VER_CONFIGURACION',
    'VER_USUARIOS',
    'VER_DASHBOARD', 'VER_ESTADISTICAS',
    'VER_INVENTARIO', 'GESTIONAR_INVENTARIO',
    'VER_RECEPCIONES', 'CREAR_RECEPCIONES',
    'VER_VENTAS', 'GESTIONAR_VENTAS', 'ABRIR_CERRAR_CAJA', 'VER_FINANZAS', 'VER_REPORTES',
    'VER_PRODUCCION', 'GESTIONAR_PRODUCCION',
    'EXPORTAR_DATOS',
  ],
  CONTROL_FINANCIERO: [
    // Bóvedas, Cajas, Gastos y Nómina
    'VER_DASHBOARD', 'VER_ESTADISTICAS',
    'VER_FINANZAS', 'VER_REPORTES',
    'ABRIR_CERRAR_CAJA',
    'VER_VENTAS', // Para arqueos y cuadre de caja
    // Pagos y relación con proveedores
    'VER_PROVEEDORES', 'CREAR_PROVEEDORES', 'EDITAR_PROVEEDORES',
    'VER_PREPEDIDOS', 'CREAR_PREPEDIDOS', 'EDITAR_PREPEDIDOS',
    'VER_RECEPCIONES', 'CREAR_RECEPCIONES',
    // Costos e Insumos
    'VER_PRECIOS', 'VER_PRECIO_VENTA', 'VER_PRECIO_COSTO', 'VER_MARGEN', 'EDITAR_PRECIOS',
    'VER_ALERTAS',
    // Trabajadores (para préstamos de empleados y liquidación de nómina)
    'VER_USUARIOS',
    // Exportación de informes contables y balances
    'EXPORTAR_DATOS',
  ],
  COMPRADOR: [
    'VER_PRODUCTOS',
    'VER_PRECIOS', 'VER_PRECIO_VENTA', 'VER_PRECIO_COSTO', 'EDITAR_PRECIOS',
    'VER_PROVEEDORES', 'CREAR_PROVEEDORES', 'EDITAR_PROVEEDORES',
    'VER_PREPEDIDOS', 'CREAR_PREPEDIDOS', 'EDITAR_PREPEDIDOS', 'ELIMINAR_PREPEDIDOS',
    'VER_ALERTAS',
    'VER_DASHBOARD',
    'VER_INVENTARIO',
    'VER_RECEPCIONES', 'CREAR_RECEPCIONES',
  ],
  VENDEDOR: [
    'VER_PRODUCTOS',
    'VER_PRECIO_VENTA',
    'VER_DASHBOARD',
    'VER_VENTAS', 'GESTIONAR_VENTAS', 'ABRIR_CERRAR_CAJA',
    'VER_INVENTARIO',
  ],
  PANADERO: [
    // Producción + auditoría de panes (Reportes) + inventario básico
    'VER_DASHBOARD',
    'VER_PRODUCCION', 'GESTIONAR_PRODUCCION',
    'VER_REPORTES',
    'VER_INVENTARIO',
  ],
  AUXILIAR: [
    'VER_PRODUCTOS',
    'VER_DASHBOARD',
    'VER_VENTAS', 'GESTIONAR_VENTAS',
    'VER_INVENTARIO',
    'VER_PRODUCCION',
  ],
};

// Descripción de roles
export const ROLE_DESCRIPTIONS: Record<UserRole, { nombre: string; descripcion: string; color: string }> = {
  ADMIN: { nombre: 'Administrador', descripcion: 'Acceso total al sistema', color: '#8b5cf6' },
  GERENTE: { nombre: 'Gerente', descripcion: 'Gestión completa excepto configuración crítica', color: '#3b82f6' },
  CONTROL_FINANCIERO: { nombre: 'Control Financiero', descripcion: 'Manejo de bóvedas, arqueo de cajas, compras a proveedores, control de gastos, préstamos y nómina', color: '#0284c7' },
  COMPRADOR: { nombre: 'Comprador', descripcion: 'Gestión de proveedores y costos', color: '#22c55e' },
  VENDEDOR: { nombre: 'Vendedor', descripcion: 'Ventas, caja y consulta de precios de venta', color: '#f59e0b' },
  PANADERO: { nombre: 'Panadero', descripcion: 'Producción, recetas, inventario y auditoría de panes', color: '#d97706' },
  AUXILIAR: { nombre: 'Auxiliar', descripcion: 'Apoyo en ventas, producción e inventario', color: '#64748b' },
};


// ============================================
// INVENTARIO
// ============================================

export interface InventarioItem {
  id: string;
  productoId: string;
  stockActual: number;
  stockMinimo: number;
  ubicacion?: string;
  ultimoMovimiento?: string;
  fechaAgotado?: string;          // Para saber hace cuántos días está en cero
  velocidadVentaDiaria?: number;  // Cálculo en caché del promedio de ventas/día
  diasParaAgotarse?: number;      // Proyección basada en la velocidad
}

export interface MovimientoInventario {
  id: string;
  productoId: string;
  tipo: 'entrada' | 'salida' | 'ajuste';
  cantidad: number;
  motivo: string;
  fecha: string;
  usuario: string;
}

// ============================================
// RECEPCIONES
// ============================================

export interface RecepcionItem {
  id: string;
  productoId: string;
  cantidadEsperada: number;
  cantidadRecibida: number;
  precioEsperado: number;
  precioFacturado: number;
  /** Descuento de este producto, en porcentaje. Vacío = no tiene. */
  descuentoPorcentaje?: number;
  /** IVA de este producto, en porcentaje. Vacío = el de la factura, o cero. */
  ivaPorcentaje?: number;
  embalajeOk: boolean;
  productoOk: boolean;
  cantidadOk: boolean;
  modeloOk: boolean;
  defectuosos: number;
  lote?: string;
  observaciones?: string;
}

export interface Recepcion {
  id: string;
  prePedidoId?: string;
  proveedorId: string;
  numeroFactura: string;
  fechaFactura: string;
  totalFactura: number;
  items: RecepcionItem[];
  estado: 'en_proceso' | 'completada' | 'con_incidencias';
  recibidoPor: string;
  firma?: string;
  observaciones?: string;
  fechaRecepcion: string;
  imagenFactura?: string;
  /** Cómo se pagó / se pagará la factura (alimenta el gasto en egresos) */
  metodoPago?: MetodoPago;
  cajaId?: string;
  /** La factura del proveedor trae IVA encima del subtotal. */
  incluyeIva?: boolean;
  porcentajeIva?: number;
  descuentoFactura?: number;
  /** Número escrito al final de la factura de papel. Sirve para comparar. */
  totalImpreso?: number;
  subtotalLineas?: number;
  ivaFactura?: number;
}

// ============================================
// ARCHIVO DE FACTURAS ESCANEADAS
// ============================================

export interface FacturaEscaneada {
  id: string;
  recepcionId: string;
  proveedorId: string;
  proveedorNombre: string;
  numeroFactura: string;
  imagenBase64: string;
  fechaFactura: string;
  fechaEscaneo: string;
  totalFactura: number;
  cantidadProductos: number;
  etiquetas?: string[];
  notas?: string;
}

// ============================================
// VENTAS (POS)
// ============================================

export type MetodoPago = 'efectivo' | 'tarjeta' | 'transferencia' | 'nequi' | 'daviplata' | 'descuento_nomina' | 'credito' | 'otro';

export interface VentaItem {
  id: string;
  productoId: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
  /** Venta por paquete: unidades de inventario que descuenta cada ítem (ej. 24). */
  unidadesPorItem?: number;
  nombre?: string;
}

export interface Venta {
  id: string;
  cajaId?: string;
  items: VentaItem[];
  total: number;
  metodoPago: MetodoPago;
  usuarioId: string;
  vendedoraNombre?: string; // Quién realizó esta venta (para multi-vendedora en mismo dispositivo)
  cliente?: string;
  notas?: string;
  fecha: string;
}

export interface MovimientoCaja {
  id: string;
  cajaId: string;
  tipo: 'entrada' | 'salida';
  monto: number;
  motivo: string;
  fecha: string;
  usuarioId: string;
}

export interface CajaSesion {
  id: string;
  usuarioId: string;
  fechaApertura: string;
  fechaCierre?: string;
  montoApertura: number;
  montoCierre?: number;
  totalVentas: number;
  // Desglose por tipo de pago (para cuadre de caja correcto)
  totalVentasEfectivo?: number;  // Solo ventas con pago inmediato (efectivo, tarjeta, nequi, etc.)
  totalCreditos?: number;        // Ventas a crédito — NO entran al cajón físico
  ventasIds: string[];
  movimientos: MovimientoCaja[];
  estado: 'abierta' | 'cerrada';
  // Sistema multi-caja Dulce Placer
  cajaNombre?: string;
  turno?: 'Mañana' | 'Tarde-Noche';
  vendedoraNombre?: string;
  eventoEspecial?: string;
  /** true cuando totalVentas fue escrito a mano en el cierre (no vino de ventas de POS) —
   * ej. un día que esta caja no se usó por POS. Sirve para distinguir el origen del dato en reportes. */
  ventasManualIngresadas?: boolean;
  /** Notas del cierre (motivo de cierre con mesas abiertas, incidencias, etc.) */
  observaciones?: string;
  /** Última vez que se guardó esta sesión (ISO). Se pone al guardar en el aparato y la nube
   * la reescribe con su propio reloj (trigger de la tabla `caja`). La sincronización la usa
   * para no resucitar cajas viejas: solo gana la versión más nueva. */
  actualizadoEn?: string;
}
// ============================================
// PRÉSTAMOS ENTRE CAJAS
// ============================================
export interface PrestamoEntreCajas {
  id: string;
  cajaOrigenId: string;
  cajaOrigenNombre: string;
  cajaDestinoId: string;
  cajaDestinoNombre: string;
  monto: number;
  motivo: string;
  estado: 'pendiente' | 'devuelto';
  fechaPrestamo: string;
  fechaDevolucion?: string;
  usuarioId: string;
  usuarioNombre: string;
}

// ============================================
// MESAS Y PEDIDOS ACTIVOS (Muro de Pedidos)
// ============================================

export interface Mesa {
  id: string;
  numero: string;
  capacidad: number;
  estado: 'disponible' | 'ocupada' | 'reservada' | 'mantenimiento';
  pedidoActivoId?: string;
  ubicacion?: string;
  abiertaPor?: string;
  abiertaPorId?: string;
  fechaApertura?: string;
}

export interface PedidoActivo {
  id: string;
  mesaId?: string;
  items: VentaItem[];
  cliente?: string;
  total: number;
  estado: 'abierto' | 'preparando' | 'listo' | 'entregado';
  notas?: string;
  fechaInicio: string;
  ultimoCambio: string;
}
// ============================================
// GASTOS Y FACTURACIÓN
// ============================================

export type GastoCategoria = 'Servicios' | 'Arriendo' | 'Materia Prima' | 'Productos' | 'Nómina' | 'Mantenimiento' | 'Familia' | 'Otros';

export interface Gasto {
  id: string;
  descripcion: string;
  monto: number;
  categoria: GastoCategoria;
  fecha: string;
  estado: 'pendiente' | 'pagado' | 'anulado';
  proveedorId?: string;
  presupuestoId?: string; // Link to Presupuesto Mínimo (Control Semanal)
  comprobanteUrl?: string; // URL de la imagen de la factura escaneada
  numeroFactura?: string;  // Nº de la factura del proveedor (viaja a la nube dentro de metadata)
  presentacion?: string;   // Cómo vino: "paca x12", "caja x24"… (vacío = por unidad)
  metodoPago: MetodoPago;
  usuarioId: string;
  cajaId?: string; // Si el gasto salió de una caja abierta
  /** Quién de la familia/gerencia recibió el retiro (obligatorio si categoria === Familia) */
  personaFamilia?: string;
  metadata?: {
    carpeta?: string;
    nombreArchivo?: string;
    etiquetas?: string[];
    personaFamilia?: string;
    origenTipo?: string;
    bovedaId?: string;
    cajaNombre?: string;
    [key: string]: unknown;
  };
  facturaItems?: {
    id: string;
    nombre: string;
    cantidad: number;
    subtotal: number;
    total: number;
  }[];
  esFactura?: boolean;
}

export interface ReporteFinanciero {
  periodo: string; // "2024-02"
  totalVentas: number;
  totalGastos: number;
  utilidadBruta: number;
  gastosPorCategoria: Record<GastoCategoria, number>;
  ventasPorMetodoPago: Record<MetodoPago, number>;
}

// ── Ventas manuales (mientras el POS no arranca) ──────────────
export interface VentaDiaria {
  id: string;
  fecha: string; // YYYY-MM-DD
  turno?: 'Mañana' | 'Tarde-Noche' | 'Día Completo';
  evento?: string; // Etiqueta especial: "Pago Viejitos", "Ola Invernal", etc.
  totalEfectivo: number;
  totalNequi: number;
  totalTransferencia: number;
  totalCredito: number;
  total: number;
  notas?: string;
  cajas?: Record<string, number>; // Caja Principal, Caja Helado, etc.
  aparte?: boolean; // Otro turno de una caja que ya cerró: se suma encima del cierre
}

// ── Compromisos fijos del negocio ─────────────────────────────
export interface CompromisoFijo {
  id: string;
  nombre: string;
  monto: number;
  categoria: GastoCategoria;
  diaDeCobro: number; // Para ordenamiento o si es 'mensual'/'quincenal_1'/'quincenal_2'
  frecuencia?: 'quincenal' | 'mensual' | 'solo_q1' | 'solo_q2'; // Nuevo campo de frecuencia
  activo: boolean;
  esPropietario?: boolean; // true = pago de salario al dueño
  persona?: string; // "Yo" | "Esposa" | nombre
  notas?: string;          // Descripción extendida / observaciones (para ficha detalle)
  esDeNomina?: boolean;    // true = ya se gestiona en módulo Nómina, ocultar de la lista principal
  /** Días de holgura alrededor de diaDeCobro. El cobro no cae siempre el mismo día. */
  ventanaDias?: number;
  /** Ciclos ya pagados: "2026-10" (mensual) o "2026-10-q1" / "2026-10-q2". */
  ciclosPagados?: string[];
  historialPagos?: { fecha: string; monto: number; nota?: string }[];
}

export interface PresupuestoMinimo {
  id: string;
  proveedor: string; // Nombre manual o nombre del proveedor
  proveedorId?: string; // ID del proveedor real si está enlazado
  productoId?: string; // ID del insumo real si está enlazado
  monto: number;
  montoBaja: number;
  frecuencia: string; // 'Semanal', 'Quincenal', 'Mensual'
  nota?: string;
  estado: 'pendiente' | 'completado';
}

// ============================================================
// CRÉDITOS — TIPOS COMPARTIDOS
// ============================================================
export interface ItemCredito {
  productoId: string;
  nombre: string;
  cantidad: number;
  precioUnitario: number;
  subtotal: number;
}

export interface PagoCredito {
  id: string;
  creditoId: string;
  monto: number;
  fecha: string;
  metodoPago: MetodoPago;
  nota?: string;
  /** false = esta quincena se decidió no cobrar la cuota. */
  cobrada?: boolean;
  /** Pospuesto: primer día (YYYY-MM-DD) de la quincena en la que sí se cobra (2026-11-18). */
  posponerHasta?: string;
}

// ============================================================
// CLIENTES (CRM)
// ============================================================
export type ClienteTipo = 'particular' | 'empresa' | 'frecuente' | 'mayorista';

export interface Cliente {
  id: string;
  nombre: string;
  identificacion?: string; // Cédula o NIT
  telefono?: string;
  email?: string;
  direccion?: string;
  ciudad?: string;
  fechaNacimiento?: string;
  tipo: ClienteTipo;
  notas?: string;
  puntosLealtad?: number;
  margenPersonalizado?: number; // NUEVO: Para precios de mayorista personalizados
  enConsumo?: boolean; // Aparece en Consumo Interno / Fiados para anotarle rápido (2026-11-16)
  createdAt: string;
}

// ============================================================
// CRÉDITOS A CLIENTES
// ============================================================
export interface CreditoCliente {
  id: string;
  clienteId?: string;         // Referencia al maestro de clientes (Opcional por ahora)
  clienteNombre: string;
  clienteTelefono?: string;
  categoriaCliente?: string;  // NUEVO: Categoría para agrupar clientes (Alcaldía, Tienda, etc.)
  monto: number;              // Monto total del crédito
  saldo: number;              // Saldo pendiente
  descripcion: string;        // Qué se fió / por qué
  fecha: string;              // Fecha del crédito
  fechaVencimiento?: string;  // Fecha límite de pago
  estado: 'activo' | 'pagado' | 'vencido';
  items: ItemCredito[];       // Productos fiados
  fotoEvidencia?: string;     // base64 foto de factura o remisión
  pagos: PagoCredito[];
  usuarioId: string;
  createdAt: string;
}

// ============================================================
// CRÉDITOS A TRABAJADORES
// ============================================================
export interface CreditoTrabajador {
  id: string;
  trabajadorId: string;
  trabajadorNombre: string;
  trabajadorRol?: string;
  monto: number;              // Total del crédito
  saldo: number;              // Saldo pendiente
  descripcion: string;        // Descripción libre
  fecha: string;
  fechaVencimiento?: string;
  estado: 'activo' | 'pagado' | 'descontado';
  tipo?: 'consumo' | 'prestamo';
  items: ItemCredito[];       // Productos tomados
  fotoEvidencia?: string;     // base64 — foto de evidencia obligatoria
  tieneFoto?: boolean;        // la nube tiene foto pero la lista no la descargó (se trae al tocarla)
  /** Quién lo anotó/cambió, aparato, fecha y hora, cobros y posposiciones (2026-11-18) */
  historial?: { id: string; fecha: string; accion: string; usuario: string; aparato: string; detalle: string }[];
  descontarDeSalario: boolean;// Si se descuenta del próximo pago
  /** Cuota que se propone descontar cada quincena. El saldo no se cobra de un solo golpe. */
  cuota?: number;
  pagos: PagoCredito[];
  usuarioId: string;
  createdAt: string;
}

// ============================================================
// TRABAJADORES / EMPLEADOS
// ============================================================
export type TrabajadorEstado = 'activo' | 'inactivo' | 'vacaciones';
export type TrabajadorRol = 'panadero' | 'vendedor' | 'cajero' | 'repartidor' | 'administrador' | 'otro';

export interface Trabajador {
  id: string;
  nombre: string;
  cedula?: string;
  telefono?: string;
  email?: string;
  rol: TrabajadorRol;
  salarioBase: number;
  fechaIngreso: string;
  estado: TrabajadorEstado;
  horario?: string;           // ej: "Lun-Vie 7am-3pm"
  observaciones?: string;
  fotoPerfil?: string;        // base64 foto del trabajador
  createdAt: string;
}

// ============================================================
// NÓMINA QUINCENAL
// ============================================================

export interface NominaDescuento {
  concepto: string;
  monto: number;
  creditoId?: string;
  saldoRestante?: number;   // lo que sigue debiendo después de este descuento
}

export interface NominaPendiente {
  creditoId?: string;
  concepto: string;
  saldo: number;            // lo que NO se cobró y pasa a la próxima quincena
}

export interface NominaItem {
  trabajadorId: string;
  trabajadorNombre: string;
  salarioBase: number;
  diasTrabajados: number;
  totalDiasPeriodo: number;
  valorBruto: number;
  descuentos: NominaDescuento[];
  totalDescuentos: number;
  valorNeto: number;
  pendientes?: NominaPendiente[];  // deudas que quedaron sin cobrar en esta quincena
  sinAlcanzar?: { creditoId?: string; concepto: string; monto: number }[]; // no alcanzó el sueldo
  valorBase?: number;              // sueldo de la quincena antes de días extra / días que no vino
  valorDia?: number;               // lo que se paga por un día (por defecto salario ÷ 30)
  diasMenos?: number;              // días que NO vino (se restan)
  diasExtra?: number;              // días de más / doble turno / reemplazos (se suman)
  diasVinoManual?: string[];       // fechas que se marcaron "sí vino" aunque no presionó "Llegué"
  diasDobleTurno?: string[];       // fechas en que hizo doble turno (ya sumadas en valorBruto)
  valorDobleTurno?: number;        // lo que se pagó por cada doble turno
  /** Días con otro cargo (ej. hizo de panadero): el valor del día reemplaza el normal; `extra` = diferencia sumada */
  diasReemplazo?: { fecha: string; valorDia: number; motivo: string; extra: number }[];
  /** Comisión de rutas del vendedor en la quincena (2026-12-12): ganado se suma, anticipos se descuentan */
  comisionRutas?: { rutas: number; ganado: number; anticipos: number; idsPorCerrar: string[] };
  gastoId?: string;                // gasto creado al pagar a esta trabajadora
  fechaPago?: string;              // día en que se le guardó el pago individual
  origenesPago?: NominaOrigenPago[]; // de qué caja o bóveda salió la plata, cuando se pagó a esta persona sola
}

export interface NominaOrigenPago {
  tipo: 'caja' | 'boveda';
  id?: string;
  nombre: string;
  monto: number;
}

export interface NominaFondosPago {
  fecha: string;
  nombres: string[];
  partes: NominaOrigenPago[];
}

export type NominaPeriodo = 'primera' | 'segunda';
export type NominaEstado  = 'borrador' | 'pagada';

export interface NominaQuincenal {
  id: string;
  periodo: NominaPeriodo;
  mes: number;
  año: number;
  fechaInicio: string;
  fechaFin: string;
  fechaPago?: string;
  estado: NominaEstado;
  items: NominaItem[];
  totalBruto: number;
  totalDescuentos: number;
  totalNeto: number;
  gastoId?: string;
  observaciones?: string;
  fondosPagos?: NominaFondosPago[]; // cada vez que se guardó un pago, de dónde salió la plata
  createdAt: string;
}

export interface BitacoraIA {
  id: string;
  agenteId: string;
  accion: string;
  detalle: string;
  nivel: 'info' | 'warning' | 'critical';
  createdAt: string;
  leido?: boolean;
  imagenBase64?: string;
  videoBase64?: string;
  audioBase64?: string;
}

