import { useState, useEffect, lazy, Suspense, useCallback, useMemo } from 'react';
import { estacionActiva } from '@/lib/alertas-vigilancia';
import { startAuditoriaSession, setAuditoriaUsuario, registrarAccionAuditoria } from '@/lib/auditoria-rrweb';
import { usePermisosRealtime } from '@/hooks/usePermisosRealtime';
import { useUsuariosRealtime } from '@/hooks/useUsuariosRealtime';
import {
  LogOut,
  Sun,
  Moon,
  LayoutDashboard,
  ShieldCheck,
  Database,
  ArrowUpCircle,
  ArrowDownCircle,
  Bell,
  Clock,
} from 'lucide-react';

import { usePriceControl } from '@/hooks/usePriceControl';
import { useAuth, useCan } from '@/contexts/AuthContext';
import { useTheme } from '@/hooks/useTheme';
import { usePermisosModulos } from '@/hooks/usePermisosModulos';
import { Toaster, toast } from 'sonner';
import { cn } from '@/lib/utils';
import { puedeAccederVista } from '@/lib/view-guards';
import { Sidebar } from '@/components/layout/Sidebar';
import { Button } from '@/components/ui/button';
import { PageTransition } from '@/components/layout/PageTransition';
import { ErrorBoundary } from '@/components/ErrorBoundary';
import { OfflineMonitor } from '@/components/common/OfflineMonitor';
import { BottomNavBar } from '@/components/layout/BottomNavBar';
import type { ViewType, Gasto } from '@/types';
import { ExpenseFormModal } from '@/components/gastos/ExpenseFormModal';
import { fotoCreditoTrabajadorDesdeNube } from '@/lib/foto-credito-nube';
import { VoiceOrchestrator } from '@/components/agentes/VoiceOrchestrator';
import { arrancarOidoSiAutorizado } from '@/lib/oido/oido-dispositivo';

// Carga inmediata — pantallas críticas del flujo de entrada
import Dashboard from '@/pages/Dashboard';
import { Login } from '@/pages/Login';

// Lazy — se cargan solo cuando el usuario navega a esa sección (Módulos pesados o poco frecuentes)
const Alertas            = lazy(() => import('@/pages/Alertas').then(m => ({ default: m.Alertas })));
const Configuracion      = lazy(() => import('@/pages/Configuracion'));
const Usuarios           = lazy(() => import('@/pages/Usuarios').then(m => ({ default: m.Usuarios })));
const RoleManager        = lazy(() => import('@/pages/RoleManager'));
const AgentesIA          = lazy(() => import('@/pages/AgentesIA'));
const Videovigilancia    = lazy(() => import('@/pages/Videovigilancia').then(m => ({ default: m.Videovigilancia })));
const HistorialVentas    = lazy(() => import('@/pages/HistorialVentas'));
const Trabajadores       = lazy(() => import('@/pages/Trabajadores'));
const Asistencia         = lazy(() => import('@/pages/Asistencia'));
const Nomina             = lazy(() => import('@/pages/Nomina'));
const CargaMasiva        = lazy(() => import('@/pages/CargaMasiva'));
const ListaPreciosProvincial = lazy(() => import('@/pages/ListaPreciosProvincial'));
const Seguridad          = lazy(() => import('@/pages/Seguridad'));
const Comunicaciones     = lazy(() => import('@/pages/Comunicaciones'));
const Boveda             = lazy(() => import('@/pages/Boveda'));
const Inversiones        = lazy(() => import('@/pages/Inversiones'));
const Mayoristas         = lazy(() => import('@/pages/Mayoristas'));
const Ahorros            = lazy(() => import('@/pages/Ahorros'));
const PrePedidos         = lazy(() => import('@/pages/PrePedidos'));
const Recepciones        = lazy(() => import('@/pages/Recepciones'));
const PlanNegocio        = lazy(() => import('@/pages/PlanNegocio').then(m => ({ default: m.PlanNegocio })));
const Expedientes        = lazy(() => import('@/pages/Expedientes'));
const FiadosEmpleados    = lazy(() => import('@/pages/FiadosEmpleados'));
const MarketingStudio    = lazy(() => import('@/pages/MarketingStudio'));
const PedidosTortas      = lazy(() => import('@/pages/PedidosTortas'));
const ControlMerma       = lazy(() => import('@/pages/ControlMerma'));


// Utilidad para proteger la carga perezosa (Lazy Load) contra fallos de caché PWA
const lazyWithRetry = (importFn: () => Promise<any>, name: string) => {
  return lazy(() =>
    importFn()
      .then((m) => {
        const Comp = m.default ?? m[name];
        if (!Comp) throw new Error(name + ": export no disponible (caché PWA).");
        return { default: Comp };
      })
      .catch(async (err) => {
        console.warn("[" + name + "] Reintento de carga tras fallo:", err);
        const m = await importFn();
        const Comp = m.default ?? m[name];
        if (!Comp) throw err;
        return { default: Comp };
      })
  );
};

// Carga Inmediata — Módulos principales del negocio (Navegación instantánea a costo de un inicio un poco más pesado)
const Productos = lazy(() => import('@/pages/Productos'));
const Ventas = lazyWithRetry(() => import('@/pages/Ventas'), 'Ventas');
const Inventario = lazy(() =>
  import('@/pages/Inventario')
    .then((m) => {
      const Comp = m.default ?? m.Inventario;
      if (!Comp) {
        throw new Error('Inventario: export default no disponible (posible caché PWA). Recarga la app.');
      }
      return { default: Comp };
    })
    .catch(async (err) => {
      console.warn('[Inventario] Reintento de carga tras fallo:', err);
      // Segundo intento: limpia el fallo momentáneo por ciclo de módulos / SW
      const m = await import('@/pages/Inventario');
      const Comp = m.default ?? m.Inventario;
      if (!Comp) throw err;
      return { default: Comp };
    })
);
const Produccion = lazyWithRetry(() => import('@/pages/Produccion'), 'Produccion');
const Recetas = lazy(() => import('@/pages/Recetas'));
const ControlCaja = lazyWithRetry(() => import('@/pages/ControlCaja'), 'ControlCaja');
const CreditosClientes = lazy(() => import('@/pages/CreditosClientes'));
const Oficina = lazy(() => import('@/pages/Oficina'));
const Gastos = lazy(() => import('@/pages/Gastos'));
const Proveedores = lazy(() => import('@/pages/Proveedores'));
const Reportes = lazy(() => import('@/pages/Reportes'));
const ModoAyudante       = lazy(() => import('@/pages/ModoAyudante'));
const MiRuta = lazy(() => import('@/pages/MiRuta'));
const MonetizacionInfluencer = lazy(() => import('@/pages/MonetizacionInfluencer'));
const Precios = lazy(() => import('@/pages/Precios'));
const Clientes = lazy(() => import('@/pages/Clientes'));
const BuscadorPrecios = lazy(() => import('@/pages/BuscadorPrecios'));
const CCTVDigital = lazy(() => import('@/pages/CCTVDigital').then(m => ({ default: m.CCTVDigital })));

// Fallback de carga entre páginas
const PageLoader = () => (
  <div className="flex items-center justify-center h-[60vh]">
    <div className="w-10 h-10 rounded-full border-2 border-t-indigo-500 border-slate-200 animate-spin" />
  </div>
);

const App = () => {
  useEffect(() => {
    // Iniciar el Ojo Fantasma (Auditoría rrweb) en segundo plano
    startAuditoriaSession();
  }, []);

  const [isSyncing, setIsSyncing] = useState(false);
  const [isStockAlertOpen, setIsStockAlertOpen] = useState(false);
  const [isGastoExpressOpen, setIsGastoExpressOpen] = useState(false);
  const [gastoExpressData, setGastoExpressData] = useState<Partial<Gasto>>({});
  const { theme, setTheme } = useTheme();
  const { usuario: user, logout, isLoading: isAuthLoading, usuarios } = useAuth();

  // La cinta anota quién está usando la app
  useEffect(() => {
    setAuditoriaUsuario(user ? { id: user.id, nombre: user.nombre, rol: (user as any).rol } : null);
  }, [user]);
  const { check, isAdmin, role } = useCan();
  const { puedeVer } = usePermisosModulos();
  const { 
    productos, 
    proveedores, 
    precios,
    historial: historialPrecios,
    alertas,
    estadisticas,
    configuracion,
    loaded,
    addProducto,
    updateProducto,
    deleteProducto,
    getMejorPrecio,
    getPreciosByProducto,
    getProveedorById,
    getProductoById,
    formatCurrency,
    marcarAlertaLeida,
    marcarTodasAlertasLeidas,
    deleteAlerta,
    clearAllAlertas,
    syncWithCloud,
    clearAllData,
    addProveedor,
    updateProveedor,
    deleteProveedor,
    addCategoria,
    deleteCategoria,
    updateCategoria,
    addOrUpdatePrecio,
    deletePrecio,
    registrarCambioPrecioVenta,
    updateConfiguracion,
    // De useInventario
    recetas,
    produccion,
    formulaciones,
    modelosPan,
    addReceta,
    updateReceta,
    deleteReceta,
    addOrdenProduccion,
    updateOrdenProduccion,
    finalizarProduccion,
    addPlanDiario,
    planesDiarios,
    addFormulacion,
    updateFormulacion,
    deleteFormulacion,
    addModeloPan,
    updateModeloPan,
    deleteModeloPan,
    inventario,
    movimientos,
    recepciones,
    onAjustarStock,
    generarSugerenciasPedido: onGenerarSugerencias,
    addRecepcion: onAddRecepcion,
    confirmarRecepcion: onConfirmarRecepcion,
    updateRecepcion: onUpdateRecepcion,
    // De useVentas
    ventas,
    sesionesCaja,
    pedidosActivos,
    ahorros,
    cajaActiva,
    registrarVenta,
    abrirCaja,
    cerrarCaja,
    registrarMovimientoCaja,
    mesas,
    addMesa,
    updateMesa,
    deleteMesa,
    addPedidoActivo: onAddPedidoActivo,
    updatePedidoActivo: onUpdatePedidoActivo,
    deletePedidoActivo: onDeletePedidoActivo,
    prepedidos,
    addPrePedido,
    updatePrePedido,
    deletePrePedido,
    addItemToPrePedido,
    removeItemFromPrePedido,
    updateItemCantidad,
    // De useFinanzas
    creditosClientes,
    creditosTrabajadores,
    addCreditoCliente,
    updateCreditoCliente,
    deleteCreditoCliente,
    registrarPagoCredito,
    addCreditoTrabajador,
    updateCreditoTrabajador,
    deleteCreditoTrabajador,
    registrarPagoCreditoTrabajador,
    trabajadores,
    gastos,
    addGasto,
    updateGasto,
    deleteGasto,
    addTrabajador,
    updateTrabajador,
    deleteTrabajador,
    generarReporte,
    clientes,
    addCliente,
    updateCliente,
    deleteCliente,
    asistencia,
    addRegistroAsistencia,
    nominas,
    addNomina,
    updateNomina,
  } = usePriceControl();

  usePermisosRealtime();
  useUsuariosRealtime();

  const [currentView, setCurrentView] = useState<ViewType>('dashboard');
  useEffect(() => { registrarAccionAuditoria(`Vista: ${currentView}`, true); }, [currentView]);

  // Oído: si este equipo ya tiene el consentimiento guardado, el micrófono arranca solo al abrir la app
  useEffect(() => { if (user) void arrancarOidoSiAutorizado(); }, [user]);

  // Modo estación: este PC deja Videovigilancia montada siempre (vigila y graba aunque cambies de módulo)
  const [estacionVig, setEstacionVig] = useState<boolean>(() => estacionActiva());
  useEffect(() => {
    const f = () => setEstacionVig(estacionActiva());
    window.addEventListener('dp-estacion', f);
    return () => window.removeEventListener('dp-estacion', f);
  }, []);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [cajaActionTrigger, setCajaActionTrigger] = useState<{ tipo: 'entrada' | 'salida' | 'cierre'; ts: number } | null>(null);

  const handleToggleCollapse = useCallback(() => setIsSidebarCollapsed(prev => !prev), []);
  const handleOpenMenu = useCallback(() => setIsMobileMenuOpen(true), []);



  // 🔒 Iron-Clad: wrapper de sync con estado + alerta si cierran mientras sincroniza
  const syncWithCloudTracked = async () => {
    setIsSyncing(true);
    try { await syncWithCloud(); } finally { setIsSyncing(false); }
  };

  useEffect(() => {
    if (!isSyncing) return;
    const handler = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = 'Hay una sincronización en curso. ¿Seguro que quieres cerrar?';
    };
    window.addEventListener('beforeunload', handler);
    return () => window.removeEventListener('beforeunload', handler);
  }, [isSyncing]);

  // Global navigation listener para componentes internos sin prop drilling
  useEffect(() => {
    const handleNavigate = (e: CustomEvent<ViewType>) => {
      if (e.detail) setCurrentView(e.detail);
    };
    window.addEventListener('navigateView', handleNavigate as EventListener);
    return () => window.removeEventListener('navigateView', handleNavigate as EventListener);
  }, []);

  // Vista de aterrizaje según el rol del usuario
  const getVistaInicial = (rol: string | null | undefined): ViewType => {
    switch (rol) {
      case 'PANADERO':           return 'produccion';
      case 'VENDEDOR':           return 'ventas';
      case 'COMPRADOR':          return 'recepciones';
      case 'CONTROL_FINANCIERO': return 'boveda';
      case 'AUXILIAR':           return 'ventas';
      default:                   return 'dashboard';
    }
  };

  // Efecto para redirigir si no hay usuario
  useEffect(() => {
    if (!isAuthLoading && !user && currentView !== 'login') {
      setCurrentView('login');
    } else if (!isAuthLoading && user && currentView === 'login') {
      setCurrentView(getVistaInicial(user.rol));
    }
  }, [user, isAuthLoading, currentView]);



  if (isAuthLoading || !loaded) {
    return (
      <div className="flex flex-col items-center justify-center h-screen bg-slate-950 gap-6">
        <div className="relative">
          <div className="w-24 h-24 rounded-full border-t-2 border-indigo-500 animate-spin" />
          <div className="absolute inset-0 flex items-center justify-center">
            <img src="/logo.png" className="w-12 h-12 object-contain" alt="Logo" />
          </div>
        </div>
        <p className="text-indigo-400 font-black uppercase tracking-[0.3em] text-[10px] animate-pulse">Sincronizando Dulce Placer</p>
      </div>
    );
  }

  const renderView = () => {
    // Si hay usuario activo pero la vista es login → redirigir inmediatamente al dashboard
    if (user && currentView === 'login') return null;
    if (!user && currentView !== 'login') return <Login onLoginSuccess={() => {}} />;

    // Candado de vista (mismo criterio que el menú). ADMIN siempre pasa.
    if (
      user &&
      !puedeAccederVista(currentView, { isAdmin, role, check, puedeVer })
    ) {
      return (
        <div className="flex flex-col items-center justify-center min-h-[50vh] gap-4 px-6">
          <ShieldCheck className="w-14 h-14 text-slate-400" />
          <p className="text-lg font-black uppercase tracking-widest text-slate-500">Sin acceso</p>
          <p className="text-sm text-slate-400 text-center max-w-sm">
            No tienes permiso para esta pantalla. Si la necesitas, pídeselo al administrador.
          </p>
          <Button
            type="button"
            onClick={() => setCurrentView('dashboard')}
            className="rounded-xl font-bold"
          >
            Ir al Centro de Mando
          </Button>
        </div>
      );
    }

    switch (currentView) {
      case 'dashboard':
        return (
          <Dashboard 
            estadisticas={estadisticas}
            alertas={alertas}
            onMarcarAlertaLeida={marcarAlertaLeida}
            onViewAlertas={() => setCurrentView('alertas')}
            onViewProductos={() => setCurrentView('productos')}
            onViewPrePedidos={() => setCurrentView('prepedidos')}
            onViewProveedores={() => setCurrentView('proveedores')}
            onViewRecepciones={() => setCurrentView('recepciones')}
            onViewInventario={() => setCurrentView('inventario')}
            onViewVentas={() => setCurrentView('ventas')}
            onViewAhorros={() => setCurrentView('ahorro')}
            onViewCargaMasiva={() => setCurrentView('cargamasiva')}
            onViewRecetas={() => setCurrentView('recetas')}
            onViewConsumo={() => setCurrentView('fiados-empleados')}
            onGastoExpress={() => setIsGastoExpressOpen(true)}
            onViewNomina={() => setCurrentView('nomina')}
            onViewBoveda={() => setCurrentView('boveda')}
              onViewCaja={() => setCurrentView('caja')}
              onViewProduccion={() => setCurrentView('produccion')}
              onViewGastos={() => setCurrentView('gastos')}
              onViewHistorial={() => setCurrentView('historial-ventas')}
              onViewReportes={() => setCurrentView('reportes')}
              onViewMayoristas={() => setCurrentView('mayoristas')}
              getProveedorById={getProveedorById}
            getProductoById={getProductoById}
            formatCurrency={formatCurrency}
            nombre={user?.nombre}
            ventas={ventas}
            productos={productos}
            proveedores={proveedores}
            precios={precios}
            inventario={inventario}
            getMejorPrecio={getMejorPrecio}
            getPreciosByProducto={getPreciosByProducto}
          />
        );
      case 'proveedores':
        return (
          <Proveedores
            proveedores={proveedores}
            productos={productos}
            precios={precios}
            categorias={configuracion.categorias}
            onAddProveedor={addProveedor}
            onUpdateProveedor={updateProveedor}
            onDeleteProveedor={deleteProveedor}
            onAddProducto={addProducto}
            onUpdateProducto={updateProducto}
            onDeleteProducto={deleteProducto}
            onAddOrUpdatePrecio={addOrUpdatePrecio}
            onDeletePrecio={deletePrecio}
            onAjustarStock={onAjustarStock}
            getPreciosByProveedor={(id) => precios.filter(p => p.proveedorId === id)}
            getProductoById={getProductoById}
            formatCurrency={formatCurrency}
            prepedidos={prepedidos}
            inventario={inventario}
            produccion={produccion}
            recetas={recetas}
            onAddPrePedido={addPrePedido}
            onUpdatePrePedido={updatePrePedido}
            onAddItem={addItemToPrePedido}
            onRemoveItem={removeItemFromPrePedido}
            onUpdateItemCantidad={updateItemCantidad}
            getProveedorById={getProveedorById}
            getMejorPrecioByProveedor={(prod, prov) => precios.find(p => p.productoId === prod && p.proveedorId === prov)}
          />
        );
      case 'historial-ventas':
        return (
          <HistorialVentas 
            ventas={ventas}
            productos={productos}
            sesionesCaja={sesionesCaja}
            proveedores={proveedores}
            precios={precios}
            formatCurrency={formatCurrency}
            getProductoById={getProductoById}
          />
        );
      case 'roles':
        return <RoleManager />;
      case 'oficina':
        return (
          <Oficina
            onViewChange={setCurrentView}
            publicAppUrl={configuracion.publicUrl}
            ventas={ventas}
            productos={productos}
            inventario={inventario as any}
            sesionesCaja={sesionesCaja}
            creditosClientes={creditosClientes}
            gastos={gastos}
            formatCurrency={formatCurrency}
          />
        );
      case 'listapreciosproincial':
        return (
          <ListaPreciosProvincial 
            productos={productos}
            inventario={inventario as any}
            categorias={configuracion.categorias}
            formatCurrency={formatCurrency}
          />
        );
      case 'productos':
        return (
          <Productos 
            productos={productos}
            proveedores={proveedores}
            precios={precios}
            categorias={configuracion.categorias}
            inventario={inventario}
            onAddProducto={addProducto}
            onUpdateProducto={updateProducto}
            onDeleteProducto={deleteProducto}
            onAddCategoria={addCategoria}
            onDeleteCategoria={deleteCategoria}
            onUpdateCategoria={updateCategoria}
            onAddOrUpdatePrecio={addOrUpdatePrecio}
            onDeletePrecio={deletePrecio}
            getMejorPrecio={getMejorPrecio}
            getPreciosByProducto={getPreciosByProducto}
            getProveedorById={getProveedorById}
            formatCurrency={formatCurrency}
            modelosPan={modelosPan}
            formulaciones={formulaciones}
            onUpdateModeloPan={updateModeloPan}
            sesionesCaja={sesionesCaja}
            gastos={gastos}
          />
        );
      case 'ventas':
        return (
          <Ventas 
            productos={productos}
            inventario={inventario}
            ventas={ventas}
            cajaActiva={cajaActiva}
            onCerrarCaja={(monto, ventasManual, nota) => cerrarCaja(monto, user?.nombre, ventasManual, nota)}
            onAbrirCaja={(monto) => abrirCaja(user?.id || '', Number(monto))}
            onFinalizarTurno={cerrarCaja}
            onRegistrarVenta={registrarVenta}
            onViewConsumo={() => setCurrentView('fiados-empleados')}
            onAddCreditoCliente={addCreditoCliente}
            creditosClientes={creditosClientes}
            formatCurrency={formatCurrency}
            usuario={user}
            clientes={clientes}
            categorias={configuracion.categorias}
            onRegistrarMovimientoCaja={registrarMovimientoCaja}
            mesas={mesas}
            pedidosActivos={pedidosActivos}
            onUpdateMesa={updateMesa}
            onAddMesa={addMesa}
            onDeleteMesa={deleteMesa}
            onAddPedidoActivo={onAddPedidoActivo}
            onUpdatePedidoActivo={onUpdatePedidoActivo}
            onDeletePedidoActivo={onDeletePedidoActivo}
            onUpdateProducto={updateProducto}
            onAddProducto={addProducto}
            proveedores={proveedores}
            onAddOrUpdatePrecio={addOrUpdatePrecio}
            onRegistrarCambioPrecioVenta={registrarCambioPrecioVenta}
            onAjustarStock={onAjustarStock}
            cajaActionTrigger={cajaActionTrigger}
            onCajaActionConsumed={() => setCajaActionTrigger(null)}
            onOpenMobileMenu={() => setIsMobileMenuOpen(true)}
          />
        );
      case 'caja':
        return (
          <ControlCaja 
            sesiones={sesionesCaja}
            cajaActiva={cajaActiva}
            ventas={ventas}
            onAbrirCaja={(monto) => abrirCaja(user?.id || '', Number(monto))}
            onCerrarCaja={(monto, ventasManual, cajaId, nota) => cerrarCaja(monto, user?.nombre, ventasManual, nota, cajaId)}
            onViewHistorial={() => setCurrentView('historial-ventas')}
            onRegistrarMovimiento={registrarMovimientoCaja}
            formatCurrency={formatCurrency}
            usuario={user}
          />
        );
      case 'inventario':
        return (
          <Inventario 
            productos={productos}
            inventario={inventario}
            movimientos={movimientos}
            categorias={configuracion.categorias}
            precios={precios}
            onAjustarStock={onAjustarStock}
            getProductoById={getProductoById}
            formatCurrency={formatCurrency}
            onGenerarSugerencias={onGenerarSugerencias}
            onViewPrePedidos={() => setCurrentView('prepedidos')}
          />
        );
      case 'produccion':
        return (
          <Produccion 
            produccion={produccion}
            planesDiarios={planesDiarios}
            ventas={ventas}
            productos={productos}
            recetas={recetas}
            inventario={inventario}
            proveedores={proveedores}
            formulaciones={formulaciones}
            modelosPan={modelosPan}
            addOrdenProduccion={addOrdenProduccion}
            updateOrdenProduccion={updateOrdenProduccion}
            finalizarProduccion={finalizarProduccion}
            addPlanDiario={addPlanDiario}
            addFormulacion={addFormulacion}
            updateFormulacion={updateFormulacion}
            deleteFormulacion={deleteFormulacion}
            addModeloPan={addModeloPan}
            updateModeloPan={updateModeloPan}
            deleteModeloPan={deleteModeloPan}
            getProductoById={getProductoById}
            getMejorPrecio={getMejorPrecio}
            formatCurrency={formatCurrency}
            onNavigateTo={(view: any) => setCurrentView(view)}
            configuracion={configuracion}
          />
        );
      case 'recetas':
        return (
          <Recetas 
            productos={productos}
            categorias={configuracion.categorias}
            recetas={recetas}
            formulaciones={formulaciones}
            modelosPan={modelosPan}
            getMejorPrecio={getMejorPrecio}
            getProductoById={getProductoById}
            addProducto={addProducto}
            updateProducto={updateProducto}
            addReceta={addReceta}
            updateReceta={updateReceta}
            deleteReceta={deleteReceta}
            addFormulacion={addFormulacion}
            updateFormulacion={updateFormulacion}
            deleteFormulacion={deleteFormulacion}
            addModeloPan={addModeloPan}
            updateModeloPan={updateModeloPan}
            deleteModeloPan={deleteModeloPan}
            formatCurrency={formatCurrency}
          />
        );
      case 'ahorro':
        return <Ahorros ahorros={ahorros} ventas={ventas} gastos={gastos} formatCurrency={formatCurrency} />;
      case 'creditos':
        return (
          <CreditosClientes 
            creditosClientes={creditosClientes}
            onAddCreditoCliente={addCreditoCliente}
            onUpdateCreditoCliente={updateCreditoCliente}
            onDeleteCreditoCliente={deleteCreditoCliente}
            onRegistrarPagoCredito={registrarPagoCredito}
            creditosTrabajadores={creditosTrabajadores}
            onAddCreditoTrabajador={addCreditoTrabajador}
            onUpdateCreditoTrabajador={updateCreditoTrabajador}
            onDeleteCreditoTrabajador={deleteCreditoTrabajador}
            onRegistrarPagoCreditoTrabajador={registrarPagoCreditoTrabajador}
            formatCurrency={formatCurrency}
            usuario={user!}
            productos={productos}
            trabajadores={trabajadores}
            clientes={clientes}
            ventas={ventas}
            onAddCliente={addCliente}
          />
        );
      case 'trabajadores':
        return (
          <Trabajadores
            trabajadores={trabajadores}
            onAddTrabajador={addTrabajador}
            onUpdateTrabajador={updateTrabajador}
            onDeleteTrabajador={deleteTrabajador}
            creditosTrabajadores={creditosTrabajadores}
            onAddCreditoTrabajador={addCreditoTrabajador}
            onUpdateCreditoTrabajador={updateCreditoTrabajador}
            onDeleteCreditoTrabajador={deleteCreditoTrabajador}
            onRegistrarPagoCreditoTrabajador={registrarPagoCreditoTrabajador}
            usuario={user!}
            formatCurrency={formatCurrency}
          />
        );
      case 'asistencia':
        return (
          <Asistencia
            trabajadores={trabajadores}
            asistencia={asistencia}
            onAddRegistro={addRegistroAsistencia}
          />
        );
      case 'nomina':
        return (
          <Nomina
            trabajadores={trabajadores}
            asistencia={asistencia}
            onAddAsistencia={addRegistroAsistencia}
            creditosTrabajadores={creditosTrabajadores as any}
            nominas={nominas}
            onAddNomina={addNomina}
            onUpdateNomina={updateNomina}
            onAddGasto={addGasto}
            onAddCreditoTrabajador={addCreditoTrabajador as any}
            onUpdateCreditoTrabajador={(c: any) => updateCreditoTrabajador(c.id, c)}
            onDeleteCreditoTrabajador={deleteCreditoTrabajador}
            formatCurrency={formatCurrency}
            onBack={() => setCurrentView('trabajadores')}
          />
        );
      case 'gastos':
        return (
          <Gastos 
            gastos={gastos}
            proveedores={proveedores}
            cajaActiva={cajaActiva}
            cajasAbiertas={sesionesCaja.filter(c => c.estado === 'abierta')}
            onAddGasto={addGasto}
            onDeleteGasto={deleteGasto}
            onUpdateGasto={updateGasto}
            formatCurrency={formatCurrency}
            usuario={user!}
          />
        );
      case 'mayoristas':
        return <Mayoristas 
          productos={productos} 
          precios={precios} 
          clientes={clientes} 
          addCliente={addCliente}
          updateCliente={updateCliente}
          deleteCliente={deleteCliente}
          getMejorPrecio={getMejorPrecio} 
          formatCurrency={formatCurrency} 
          onNavigateTo={(view: any) => setCurrentView(view)} 
          cajaActiva={cajaActiva}
          registrarVenta={registrarVenta}
          creditosClientes={creditosClientes}
          addCreditoCliente={addCreditoCliente}
          updateCreditoCliente={updateCreditoCliente}
          deleteCreditoCliente={deleteCreditoCliente}
          registrarPagoCredito={registrarPagoCredito}
          cajasAbiertas={sesionesCaja.filter(c => c.estado === 'abierta')}
          registrarMovimientoCaja={registrarMovimientoCaja}
        />;
      case 'reportes':
        return (
          <Reportes 
              ventas={ventas}
              sesionesCaja={sesionesCaja}
              gastos={gastos}
              addGasto={addGasto}
              updateGasto={updateGasto}
              deleteGasto={deleteGasto}
            productos={productos}
            proveedores={proveedores}
            precios={precios}
            generarReporte={generarReporte}
            formatCurrency={formatCurrency}
            formulaciones={formulaciones}
            modelosPan={modelosPan}
            onNavigateTo={(view: any) => setCurrentView(view)}
            trabajadores={trabajadores}
            cajaActiva={cajaActiva}
            onAddRecepcion={onAddRecepcion}
            onConfirmarRecepcion={async (recepcion) => {
              const pedidoVinculado = prepedidos.find(p => p.id === recepcion.prePedidoId);
              await onConfirmarRecepcion(recepcion, pedidoVinculado);
              
              if (recepcion.totalFactura > 0) {
                 const metodoPago = recepcion.metodoPago || 'efectivo';
                 const estadoGasto = metodoPago === 'credito' ? 'pendiente' : 'pagado';
                 await addGasto({
                     descripcion: `Compra Mercancía: Factura #${recepcion.numeroFactura || 'S/N'}`,
                     monto: recepcion.totalFactura,
                     categoria: 'Materia Prima',
                     fecha: recepcion.fechaFactura?.replace(/T00:00:00(\.000)?Z$/, 'T12:00:00.000Z') || new Date().toISOString(),
                     estado: estadoGasto,
                     proveedorId: recepcion.proveedorId,
                     metodoPago,
                     cajaOrigenId: recepcion.cajaOrigenId,
                     usuarioId: user?.id || 'sistema',
                     comprobanteUrl: recepcion.imagenFactura,
                 });
              }
            }}
          />
        );
      case 'modo-ayudante':
        return (
          <ModoAyudante
            ventas={ventas}
            gastos={gastos}
            productos={productos}
            proveedores={proveedores}
            precios={precios}
            cajaActiva={cajaActiva}
            sesionesCaja={sesionesCaja}
            formulaciones={formulaciones}
            modelosPan={modelosPan}
            categorias={configuracion.categorias}
            formatCurrency={formatCurrency}
            generarReporte={generarReporte}
            addGasto={addGasto}
            updateGasto={updateGasto}
          />
        );
      case 'mi-ruta':
        return <MiRuta formatCurrency={formatCurrency} />;
      case 'boveda':
        return <Boveda />;
      case 'inversiones':
        return <Inversiones />;
      case 'plan-negocio':
        return (
          <PlanNegocio 
            ventas={ventas}
            gastos={gastos}
            productos={productos}
            trabajadores={trabajadores}
            formatCurrency={formatCurrency}
          />
        );
      case 'precios':
        return (
          <Precios 
            productos={productos}
            precios={precios}
            proveedores={proveedores}
            historial={historialPrecios}
            onAddOrUpdatePrecio={addOrUpdatePrecio}
            onDeletePrecio={deletePrecio}
            getPrecioByIds={(prodId, provId) => precios.find(p => p.productoId === prodId && p.proveedorId === provId)}
            getProductoById={getProductoById}
            getProveedorById={getProveedorById}
            formatCurrency={formatCurrency}
          />
        );
      case 'cargamasiva':
        return (
          <CargaMasiva 
            productos={productos}
            proveedores={proveedores}
            categorias={configuracion.categorias}
            onAddProducto={addProducto}
            onAddProveedor={addProveedor}
            onAddCategoria={addCategoria}
            onAddOrUpdatePrecio={addOrUpdatePrecio}
            formatCurrency={formatCurrency}
          />
        );
      case 'buscador-precios':
        return (
          <BuscadorPrecios
            productos={productos}
            formatCurrency={formatCurrency}
          />
        );
      case 'alertas':
        return (
          <Alertas 
            alertas={alertas}
            productos={productos}
            proveedores={proveedores}
            onMarcarLeida={marcarAlertaLeida}
            onMarcarTodasLeidas={marcarTodasAlertasLeidas}
            onDeleteAlerta={deleteAlerta}
            onClearAll={clearAllAlertas}
            getProductoById={getProductoById}
            getProveedorById={getProveedorById}
            formatCurrency={formatCurrency}
          />
        );
      case 'prepedidos':
        return (
          <PrePedidos 
            ventas={ventas}
            prepedidos={prepedidos}
            proveedores={proveedores}
            productos={productos}
            precios={precios}
            inventario={inventario}
            produccion={produccion}
            recetas={recetas}
            onAddPrePedido={addPrePedido}
            onUpdatePrePedido={updatePrePedido}
            onDeletePrePedido={deletePrePedido}
            onAddItem={addItemToPrePedido}
            onRemoveItem={removeItemFromPrePedido}
            onUpdateItemCantidad={updateItemCantidad}
            getProductoById={getProductoById}
            getProveedorById={getProveedorById}
            getMejorPrecioByProveedor={(prod, prov) => precios.find(p => p.productoId === prod && p.proveedorId === prov)}
            getPreciosByProveedor={(id) => precios.filter(p => p.proveedorId === id)}
            formatCurrency={formatCurrency}
            onAjustarStock={onAjustarStock}
            onGenerarSugerencias={onGenerarSugerencias}
            onNavigateToRecepciones={() => setCurrentView('recepciones')}
            addOrUpdatePrecio={addOrUpdatePrecio}
            removePrecioFromCatalogo={deletePrecio}
            onAddProducto={addProducto}
            categorias={configuracion.categorias}
          />
        );
      case 'recepciones':
        return (
          <Recepciones
            recepciones={recepciones}
            prepedidos={prepedidos}
            proveedores={proveedores}
            productos={productos}
            precios={precios}
            categorias={configuracion.categorias}
            cajasAbiertas={sesionesCaja.filter(c => c.estado === 'abierta')}
            onAddRecepcion={onAddRecepcion}
            onUpdateRecepcion={onUpdateRecepcion}
            onAjustarStock={onAjustarStock}
            onAddCategoria={addCategoria}
            gastos={gastos}
            onUpdateGasto={updateGasto}
            onConfirmarRecepcion={async (recepcion) => {
              const pedidoVinculado = prepedidos.find(p => p.id === recepcion.prePedidoId);
              await onConfirmarRecepcion(recepcion, pedidoVinculado);
              
              // Gasto refleja forma de pago real (crédito → pendiente; no forzar efectivo/pagado)
              if (recepcion.totalFactura > 0) {
                 const metodoPago = recepcion.metodoPago || 'efectivo';
                 const estadoGasto = metodoPago === 'credito' ? 'pendiente' : 'pagado';
                 await addGasto({
                     descripcion: `Compra Mercancía: Factura #${recepcion.numeroFactura || 'S/N'}`,
                     monto: recepcion.totalFactura,
                     categoria: 'Materia Prima',
                     fecha: recepcion.fechaFactura?.replace(/T00:00:00(\.000)?Z$/, 'T12:00:00.000Z') || new Date().toISOString(),
                     estado: estadoGasto,
                     proveedorId: recepcion.proveedorId,
                     metodoPago,
                     cajaId: recepcion.cajaId,
                     usuarioId: user?.id || 'sistema',
                     comprobanteUrl: recepcion.imagenFactura,
                 });
              }
            }}
            onAddProducto={addProducto}
            onUpdateProducto={updateProducto}
            onAddOrUpdatePrecio={addOrUpdatePrecio}
            getProductoById={getProductoById}
            getProveedorById={getProveedorById}
            formatCurrency={formatCurrency}
            onUpdatePrePedido={updatePrePedido as any}
          />
        );
      case 'configuracion':
        return (
          <Configuracion 
            configuracion={configuracion}
            onUpdateConfiguracion={updateConfiguracion}
            onSyncWithCloud={syncWithCloudTracked}
            onClearAllData={async () => {
              if (confirm('¿Estás seguro de que deseas borrar TODOS los datos? Esta acción es irreversible.')) {
                await clearAllData();
                window.location.reload();
              }
            }}
          />
        );
      case 'usuarios':
        return <Usuarios />;
      case 'agentes-ia':
        return <AgentesIA />;
      case 'videovigilancia':
        // En modo estación la vigilancia vive aparte (siempre montada) para no apagarse al cambiar de módulo
        if (estacionVig) return null;
        return <Videovigilancia ventas={ventas as any} sesionesCaja={sesionesCaja as any} onIrAuditoria={() => setCurrentView('cctv' as ViewType)} />;
      case 'cctv':
        return <CCTVDigital ventas={ventas as any} sesionesCaja={sesionesCaja as any} gastos={gastos as any} movimientos={movimientos as any} productos={productos as any} inventario={inventario as any} />;
      case 'clientes':
        return <Clientes
          clientesExternos={clientes}
          onAddCliente={addCliente}
          onUpdateCliente={updateCliente}
          onDeleteCliente={deleteCliente}
        />;
      case 'comunicaciones':
        return <Comunicaciones />;
      case 'expedientes':
        return <Expedientes />;
      case 'fiados-empleados':
        return <FiadosEmpleados trabajadores={trabajadores} usuarios={usuarios} creditos={creditosTrabajadores} onAddCredito={addCreditoTrabajador} onUpdateCredito={updateCreditoTrabajador} onDeleteCredito={deleteCreditoTrabajador} esAdmin={String(user?.rol || '').toUpperCase() === 'ADMIN'} clientes={clientes} creditosClientes={creditosClientes} onAddCreditoCliente={addCreditoCliente} onUpdateCreditoCliente={updateCreditoCliente} usuarioId={user?.id} onVerFoto={fotoCreditoTrabajadorDesdeNube} />;
      case 'monetizacion-influencer':
        return <MonetizacionInfluencer />;
      case 'marketing-studio':
        return <MarketingStudio />;
      case 'pedidos-tortas':
        return <PedidosTortas productos={productos as any} clientes={clientes as any} formatCurrency={formatCurrency} usuarioNombre={user?.nombre} usuarioId={user?.id} registrarVenta={registrarVenta as any} cajaActiva={cajaActiva} />;
      case 'control-merma':
        return (
          <ControlMerma
            productos={productos}
            inventario={inventario}
            movimientos={movimientos}
            categorias={configuracion.categorias}
            onAjustarStock={onAjustarStock}
            formatCurrency={formatCurrency}
            usuarioNombre={user?.nombre}
          />
        );
      case 'seguridad':
        return <Seguridad userRole={user?.rol} ventas={ventas} />;
      case 'login':
        return <Login onLoginSuccess={() => {}} />;
      default:
        return (
          <Dashboard 
            estadisticas={estadisticas}
            alertas={alertas}
            onMarcarAlertaLeida={marcarAlertaLeida}
            onViewAlertas={() => setCurrentView('alertas')}
            onViewProductos={() => setCurrentView('productos')}
            onViewPrePedidos={() => setCurrentView('prepedidos')}
            onViewProveedores={() => setCurrentView('proveedores')}
            onViewRecepciones={() => setCurrentView('recepciones')}
            onViewInventario={() => setCurrentView('inventario')}
            onViewVentas={() => setCurrentView('ventas')}
            onViewAhorros={() => setCurrentView('ahorro')}
            onViewCargaMasiva={() => setCurrentView('cargamasiva')}
            onViewRecetas={() => setCurrentView('recetas')}
            onViewConsumo={() => setCurrentView('fiados-empleados')}
            onGastoExpress={() => setIsGastoExpressOpen(true)}
            onViewNomina={() => setCurrentView('nomina')}
            onViewBoveda={() => setCurrentView('boveda')}
            onViewCaja={() => setCurrentView('caja')}
            onViewProduccion={() => setCurrentView('produccion')}
            onViewGastos={() => setCurrentView('gastos')}
            onViewHistorial={() => setCurrentView('historial-ventas')}
            onViewReportes={() => setCurrentView('reportes')}
            getProveedorById={getProveedorById}
            getProductoById={getProductoById}
            formatCurrency={formatCurrency}
            nombre={user?.nombre}
            ventas={ventas}
            productos={productos}
            proveedores={proveedores}
            precios={precios}
            inventario={inventario}
            getMejorPrecio={getMejorPrecio}
            getPreciosByProducto={getPreciosByProducto}
          />
        );
    }
  };

  const stockBajoItems = (inventario || []).filter(
    (i: any) => i.stockMinimo !== undefined && i.stockActual <= i.stockMinimo
  );

  return (
    <div className={`min-h-screen ${theme === 'dark' ? 'dark bg-slate-950' : 'bg-slate-50'}`}>
      <OfflineMonitor />
      {user && (
        <Sidebar 
          currentView={currentView}
          onViewChange={setCurrentView}
          alertasNoLeidas={alertas.filter(a => !a.leida).length}
          productos={productos}
          proveedores={proveedores}
          precios={precios}
          inventario={inventario as any}
          getMejorPrecio={getMejorPrecio}
          getPreciosByProducto={getPreciosByProducto}
          getProveedorById={getProveedorById}
          formatCurrency={formatCurrency}
          isCollapsed={isSidebarCollapsed}
          onToggleCollapse={handleToggleCollapse}
          isMobileMenuOpen={isMobileMenuOpen}
          onMobileMenuOpenChange={setIsMobileMenuOpen}
        />
      )}

      {/* Barra Inferior para Móviles */}
      {user && (
        <BottomNavBar
          currentView={currentView}
          onViewChange={setCurrentView}
          alertasNoLeidas={alertas.filter(a => !a.leida).length}
          onOpenMenu={handleOpenMenu}
        />
      )}

      <main className={cn(
        "transition-all duration-300 relative",
        // En móvil no hay padding left, el sidebar está oculto y hay un BottomNavBar
        user ? (isSidebarCollapsed ? "md:pl-20" : "md:pl-64") : "pl-0",
        // En ventas y móvil dejamos padding bottom para el BottomNavBar
        "pb-[72px] md:pb-0",
        currentView === 'ventas' ? 'h-[100dvh] flex flex-col overflow-hidden' : 'min-h-[100dvh]'
      )}>
        {/* Header Superior (Solo si hay usuario) */}
        {user && (
          <header className="flex-none sticky top-0 z-40 w-full h-16 bg-white/70 dark:bg-slate-950/70 backdrop-blur-md border-b border-slate-200 dark:border-slate-800 pl-16 pr-4 md:px-8 flex items-center justify-between">
            <div className="flex items-center gap-4">
               {/* Breadcrumbs dinámicos */}
               <div className="flex items-center gap-2">
                  <LayoutDashboard className="w-4 h-4 text-slate-400" />
                  <span className="text-slate-400 text-xs font-bold uppercase tracking-widest">/</span >
                  <span className="text-slate-900 dark:text-white text-xs font-black uppercase tracking-widest capitalize">
                    {currentView.replace('-', ' ')}
                  </span>
               </div>
            </div>

            <div className="flex items-center gap-2 sm:gap-4 md:gap-6 min-w-0">
               {/* Botones de Caja — solo visibles en POS con caja abierta */}
               {currentView === 'ventas' && cajaActiva && (
                 <div className="flex items-center gap-1">
                   <button
                     onClick={() => setCajaActionTrigger({ tipo: 'entrada', ts: Date.now() })}
                     className="h-8 px-2.5 rounded-lg flex items-center gap-1.5 bg-emerald-50 dark:bg-emerald-900/30 border border-emerald-200 dark:border-emerald-800 text-emerald-700 dark:text-emerald-400 hover:bg-emerald-100 transition-all"
                     title="Entrada de caja"
                   >
                     <ArrowUpCircle className="w-3.5 h-3.5" />
                     <span className="text-[9px] font-black uppercase tracking-tight">Entrada</span>
                   </button>
                   <button
                     onClick={() => setCajaActionTrigger({ tipo: 'salida', ts: Date.now() })}
                     className="h-8 px-2.5 rounded-lg flex items-center gap-1.5 bg-rose-50 dark:bg-rose-900/30 border border-rose-200 dark:border-rose-800 text-rose-700 dark:text-rose-400 hover:bg-rose-100 transition-all"
                     title="Salida de caja"
                   >
                     <ArrowDownCircle className="w-3.5 h-3.5" />
                     <span className="text-[9px] font-black uppercase tracking-tight">Salida</span>
                   </button>
                   <button
                     onClick={() => setCajaActionTrigger({ tipo: 'cierre', ts: Date.now() })}
                     className="h-8 px-2.5 rounded-lg flex items-center gap-1.5 bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:bg-slate-200 transition-all"
                     title="Cerrar caja"
                   >
                     <LogOut className="w-3.5 h-3.5" />
                     <span className="text-[9px] font-black uppercase tracking-tight">Cerrar Caja</span>
                   </button>
                 </div>
               )}

                {/* Acceso Rápido: Marcar Turno */}
                <button
                   onClick={() => setCurrentView('asistencia')}
                   className={cn(
                     "flex items-center gap-1.5 h-8 px-2.5 sm:px-3 rounded-xl border font-bold text-xs transition-all select-none shadow-sm",
                     currentView === 'asistencia'
                       ? "bg-amber-500 text-white border-amber-500 shadow-amber-500/20"
                       : "bg-amber-50 dark:bg-amber-950/30 border-amber-200 dark:border-amber-800 text-amber-600 dark:text-amber-400 hover:bg-amber-100 dark:hover:bg-amber-900/50"
                   )}
                   title="Marcar Asistencia / Turno"
                >
                   <Clock className="w-3.5 h-3.5" />
                   <span className="text-[10px] font-black uppercase tracking-wider hidden sm:inline">Turno</span>
                </button>

               {/* Alertas Inteligentes de Stock */}
               <div className="relative">
                 <button
                    onClick={() => {
                      if (stockBajoItems.length > 0) {
                        toast.error(`⚠️ ALERTA DE STOCK: ${stockBajoItems.length} insumos en déficit crítico`, {
                          description: 'Entra a la Oficina para revisar qué debes comprar de inmediato.',
                          action: {
                            label: 'Ir a Oficina',
                            onClick: () => setCurrentView('oficina')
                          },
                        });
                      } else {
                        toast.success('Stock Saludable', {
                          description: 'No hay productos por debajo del stock mínimo.'
                        });
                      }
                    }}
                    className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-colors relative"
                 >
                    <Bell className="w-5 h-5" />
                    {stockBajoItems.length > 0 && (
                      <span className="absolute top-1.5 right-1.5 flex h-2.5 w-2.5">
                        <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75"></span>
                        <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-red-500 border-2 border-white dark:border-slate-900"></span>
                      </span>
                    )}
                 </button>
               </div>

               {/* Modo Oscuro */}
               <button
                  onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                  className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-500 transition-colors"
               >
                  {theme === 'dark' ? <Sun className="w-5 h-5" /> : <Moon className="w-5 h-5" />}
               </button>

               {/* info Usuario — nombre/avatar decorativos se ocultan en celular para que
                   Turno/Alertas/Tema quepan sin scroll horizontal; el logout siempre queda visible
                   porque es el único botón de cerrar sesión en toda la app. */}
               <div className="flex items-center gap-1 sm:gap-3 sm:pl-6 sm:border-l border-slate-200 dark:border-slate-800 shrink-0">
                  <div className="hidden sm:flex text-right flex-col justify-center">
                    <p className="text-[10px] font-black text-slate-900 dark:text-white uppercase leading-none mb-1">{user.nombre}</p>
                    <p className="text-[9px] font-bold text-indigo-500 uppercase tracking-tighter leading-none">{user.rol}</p>
                  </div>
                  <div className="hidden sm:flex w-9 h-9 rounded-xl bg-indigo-500 items-center justify-center text-white font-black text-xs shadow-lg shadow-indigo-500/20">
                    {user.nombre.charAt(0)}
                  </div>
                  <button
                    onClick={logout}
                    className="p-2 rounded-xl hover:bg-rose-50 dark:hover:bg-rose-950/30 text-rose-500 transition-colors"
                  >
                    <LogOut className="w-5 h-5" />
                  </button>
               </div>
            </div>
          </header>
        )}

        <div className={currentView === 'ventas' ? 'flex-1 overflow-hidden relative' : 'p-4 md:p-8'}>
          <ErrorBoundary moduleName={currentView}>
            <Suspense fallback={<PageLoader />}>
              <PageTransition viewKey={currentView} className={currentView === 'ventas' ? 'h-full min-h-0' : ''}>
                {renderView()}
              </PageTransition>
            </Suspense>
          </ErrorBoundary>

          {user && estacionVig && (
            <div
              className={(currentView as string) === 'videovigilancia' ? '' : 'fixed top-0 w-[1280px] h-[800px] opacity-0 pointer-events-none overflow-hidden'}
              style={(currentView as string) === 'videovigilancia' ? undefined : { left: '-10000px' }}
              aria-hidden={(currentView as string) !== 'videovigilancia'}
            >
              <ErrorBoundary moduleName="videovigilancia-estacion">
                <Suspense fallback={null}>
                  <Videovigilancia ventas={ventas as any} sesionesCaja={sesionesCaja as any} onIrAuditoria={() => setCurrentView('cctv' as ViewType)} />
                </Suspense>
              </ErrorBoundary>
            </div>
          )}

          {user && <VoiceOrchestrator onNavigate={setCurrentView} nombreUsuario={user.nombre} />}
        </div>

        {/* Footer Táctico — oculto en POS para máximo espacio */}
        {user && currentView !== 'ventas' && (
          <footer className="min-h-10 py-2 border-t border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-900/50 px-4 md:px-8 flex flex-col md:flex-row items-center justify-between gap-2 text-[9px] text-slate-400 uppercase tracking-widest font-black shrink-0">
            <div className="flex items-center gap-6">
              <div className="flex items-center gap-1.5">
                <Database className="w-3 h-3" />
                <span>Nexus-Vault: <span className="text-indigo-600">READY</span></span>
              </div>
              <div className="flex items-center gap-1.5 border-l border-slate-200 dark:border-slate-800 pl-4">
                <ShieldCheck className="w-3 h-3" />
                <span>Integridad: <span className="text-emerald-500">VERIFIED</span></span>
              </div>
            </div>
            <div className="flex items-center gap-4">
              {isSyncing ? (
                <div className="flex items-center gap-2 px-3 py-1 bg-amber-500/10 border border-amber-500/20 rounded-full">
                  <div className="w-1.5 h-1.5 bg-amber-500 rounded-full animate-pulse" />
                  <span className="text-amber-600 font-black">SINCRONIZANDO...</span>
                </div>
              ) : (
                <div className="flex items-center gap-2 px-3 py-1 bg-emerald-500/10 border border-emerald-500/20 rounded-full">
                  <div className="w-1.5 h-1.5 bg-emerald-500 rounded-full animate-pulse" />
                  <span className="text-emerald-600 font-black">SYNC ACTIVE</span>
                </div>
              )}
              <span className="opacity-50">NEXUS-ARMAGEDDON v5.4.0 | © 2026 Antigravity Systems</span>
            </div>
          </footer>
        )}
      </main>

      {isGastoExpressOpen && (
        <ExpenseFormModal
          isOpen={isGastoExpressOpen}
          onOpenChange={setIsGastoExpressOpen}
          formData={gastoExpressData}
          setFormData={setGastoExpressData}
          onSubmit={async () => {
             await addGasto(gastoExpressData as any);
             setIsGastoExpressOpen(false);
             setGastoExpressData({});
             toast.success('Gasto Express registrado!');
          }}
          bovedas={configuracion?.bovedas || []}
          cajasAbiertas={sesionesCaja.filter(c => c.estado === 'abierta')}
          proveedores={proveedores}
        />
      )}

      <Toaster position="top-right" richColors closeButton visibleToasts={1} duration={3000} />
    </div>
  );
};

export default App;











