/**
 * Candados de vista — mismo mapa que el menú (Sidebar).
 * ADMIN siempre pasa (acceso del Director libre).
 */
import type { Permission, ViewType } from '@/types';

/** Permiso de acción requerido por vista (alineado a Sidebar.tsx) */
export const VISTA_PERMISO: Partial<Record<ViewType, Permission>> = {
  dashboard: 'VER_DASHBOARD',
  comunicaciones: 'VER_DASHBOARD',
  'agentes-ia': 'VER_DASHBOARD',
  videovigilancia: 'VER_DASHBOARD',
  ventas: 'VER_VENTAS',
  'historial-ventas': 'VER_VENTAS',
  caja: 'ABRIR_CERRAR_CAJA',
  clientes: 'VER_USUARIOS',
  creditos: 'VER_FINANZAS',
  produccion: 'VER_PRODUCCION',
  // Alineado al menú (Sidebar): el panadero entra con VER_PRODUCCION, no VER_PRODUCTOS
  recetas: 'VER_PRODUCCION',
  inventario: 'VER_INVENTARIO',
  proveedores: 'VER_PROVEEDORES',
  prepedidos: 'VER_PREPEDIDOS',
  recepciones: 'VER_RECEPCIONES',
  precios: 'VER_PRECIOS',
  alertas: 'VER_ALERTAS',
  gastos: 'VER_FINANZAS',
  reportes: 'VER_REPORTES',
  ahorro: 'VER_FINANZAS',
  mayoristas: 'VER_FINANZAS',
  boveda: 'VER_FINANZAS',
  inversiones: 'VER_FINANZAS',
  productos: 'VER_PRODUCTOS',
  cargamasiva: 'CREAR_PRODUCTOS',
  oficina: 'VER_USUARIOS',
  trabajadores: 'VER_USUARIOS',
  expedientes: 'VER_DASHBOARD',
  asistencia: 'VER_DASHBOARD',
  'whatsapp-hub': 'VER_DASHBOARD',
  nomina: 'VER_DASHBOARD',
  'modo-ayudante': 'VER_DASHBOARD',
  'mi-ruta': 'VER_VENTAS',
  usuarios: 'VER_USUARIOS',
  roles: 'VER_USUARIOS',
  seguridad: 'VER_FINANZAS',
  configuracion: 'VER_CONFIGURACION',
  'plan-negocio': 'VER_FINANZAS',
};

export type VistaGuardOpts = {
  isAdmin: boolean;
  role: string | null;
  check: (permission: Permission) => boolean;
  puedeVer: (rol: string, moduloId: string) => boolean;
};

/** Nómina aloja el Horario consultable por todos los roles; sus datos financieros tienen guardia propia. */
export const puedeVerModuloMenu = (
  rol: string,
  moduloId: string,
  puedeVer: (rol: string, moduloId: string) => boolean,
): boolean => moduloId === 'nomina' || puedeVer(rol, moduloId);

/** Roles que pueden cambiar turnos; los demás consultan el cuadro en modo lectura. */
export const puedeEditarHorario = (rol: string | null | undefined): boolean =>
  ['ADMIN', 'GERENTE', 'VENDEDOR'].includes(String(rol ?? '').toUpperCase());

/**
 * ¿Puede montarse esta vista?
 * - login: sí
 * - ADMIN: siempre sí
 * - resto: mismo criterio que el menú (permiso + puedeVer módulo)
 */
export const puedeAccederVista = (view: ViewType, opts: VistaGuardOpts): boolean => {
  if (view === 'login') return true;
  if (opts.isAdmin) return true;

  const permiso = VISTA_PERMISO[view];
  // Vistas sin mapa (ej. lista provincial): no bloquear por candado nuevo
  if (!permiso) return true;

  if (!opts.check(permiso)) return false;
  // Nómina también alberga el horario público del equipo; su contenido financiero
  // se restringe dentro del componente a ADMIN y GERENTE.
  if (view === 'nomina') return true;
  if (!opts.puedeVer(opts.role ?? '', view)) return false;
  return true;
};
