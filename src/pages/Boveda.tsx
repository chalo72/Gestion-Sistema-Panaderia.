import React, { useState, useMemo, useEffect } from 'react';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Lock, ArrowRightLeft, TrendingDown, TrendingUp, PiggyBank, Building2, PlusCircle, History, AlertCircle, CheckCircle, BrainCircuit, Bot, Download, Upload, Pencil, Trash2, Check, X as XIcon, RefreshCw, Info } from 'lucide-react';
import { formatCurrency } from '@/lib/utils';
import { toast } from 'sonner';
import { useAuth } from '@/contexts/AuthContext';
import { 
  getBovedas, addBoveda,
  getMovimientosBoveda, addMovimientoBoveda,
  exportBovedaBackup, importBovedaBackup,
  setBovedaSaldoReal, deleteBoveda, renameBoveda,
  type Boveda, type MovimientoBoveda, type TipoMovimientoBoveda 
} from '@/lib/boveda-store';
import { cn } from '@/lib/utils';
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts';
import { consultarAgente } from '@/constants/agentes';
import { FlujoCajaProyector } from '@/components/boveda/FlujoCaja';
import { PagarDesdeCaja } from '@/components/boveda/PagarDesdeCaja';
import { CuadrarCajas } from '@/components/boveda/CuadrarCajas';
import { CapitalFuncionar } from '@/components/boveda/CapitalFuncionar';
import { usePeriodoCajas, SelectorPeriodoCajas, PeriodoDeCaja } from '@/components/boveda/AcumuladoPorCaja';
import { claveCaja } from '@/lib/boveda-pos-sync';
import { hoyLocal } from '@/lib/fecha-local';

export default function BovedaPage() {
  const { usuario } = useAuth();
  const [bovedas, setBovedas] = useState<Boveda[]>([]);
  const [movimientos, setMovimientos] = useState<MovimientoBoveda[]>([]);
  const periodoCajas = usePeriodoCajas(bovedas, movimientos);
  // Caja desde la que se está pagando (null = ventana cerrada, '' = sin escoger)
  const [pagarDesde, setPagarDesde] = useState<string | null>(null);
  const [cuadrando, setCuadrando] = useState(false);
  
  // Modal states
  const [showNuevaBoveda, setShowNuevaBoveda] = useState(false);
  const [showMovimiento, setShowMovimiento] = useState(false);
  const [tipoMov, setTipoMov] = useState<TipoMovimientoBoveda>('Ingreso');

  // Form states
  const [nuevaBovedaNombre, setNuevaBovedaNombre] = useState('');
  const [nuevaBovedaTipo, setNuevaBovedaTipo] = useState<'Base' | 'Banco' | 'Caja Fuerte' | 'Otro'>('Base');

  const [movForm, setMovForm] = useState({
    origen: '',
    destino: '',
    monto: '',
    motivo: '',
    metodoPago: 'Efectivo'
  });

  // Auditoria IA
  const [showAuditoria, setShowAuditoria] = useState(false);
  const [pidiendoIA, setPidiendoIA] = useState(false);
  const [analisisIA, setAnalisisIA] = useState('');

  // Conciliación
  const [showConciliacion, setShowConciliacion] = useState(false);
  const [conciliarBoveda, setConciliarBoveda] = useState('');
  const [saldoFisico, setSaldoFisico] = useState('');

  /** Empezar control limpio: saldos reales por bóveda (texto del input) */
  const [showControlLimpio, setShowControlLimpio] = useState(false);
  const [saldosReales, setSaldosReales] = useState<Record<string, string>>({});
  const [guardandoLimpio, setGuardandoLimpio] = useState(false);
  const [corteLimpio, setCorteLimpio] = useState<{ fecha: string } | null>(() => {
    try {
      const raw = localStorage.getItem('dp_boveda_corte_limpio');
      if (!raw) return null;
      const parsed = JSON.parse(raw) as { fecha?: string };
      return parsed.fecha ? { fecha: parsed.fecha } : null;
    } catch {
      return null;
    }
  });

  /** Detalle al tocar una cuenta (movimientos de esa bóveda) */
  const [bovedaDetalle, setBovedaDetalle] = useState<Boveda | null>(null);

  // Edición inline de saldo real por bóveda: bovedaId → valor de texto del input
  const [editandoSaldo, setEditandoSaldo] = useState<Record<string, string>>({});
  // Renombrar bóveda inline
  const [editandoNombre, setEditandoNombre] = useState<Record<string, string>>({});

  // Tabs
  const [activeTab, setActiveTab] = useState('cuentas');

  // Cargar datos
  const loadData = () => {
    setBovedas(getBovedas());
    setMovimientos(getMovimientosBoveda());
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleExportarRespaldo = () => {
    try {
      const json = exportBovedaBackup();
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `boveda-respaldo-${hoyLocal()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      toast.success('Respaldo descargado — guárdalo en otro lugar seguro');
    } catch {
      toast.error('No se pudo exportar el respaldo');
    }
  };

  const handleImportarRespaldo = (file: File | null) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      const result = importBovedaBackup(text);
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      loadData();
      toast.success('Respaldo restaurado en este aparato');
    };
    reader.onerror = () => toast.error('No se pudo leer el archivo');
    reader.readAsText(file);
  };

  const totalGlobal = useMemo(() => bovedas.reduce((acc, b) => acc + b.saldo, 0), [bovedas]);

  // Gráfico de flujo de caja (últimos 7 días)
  const chartData = useMemo(() => {
    const data: any[] = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dateStr = d.toLocaleDateString('es-CO', { day: '2-digit', month: 'short' });
      
      const movsDia = movimientos.filter(m => {
        const mDate = new Date(m.fecha);
        return mDate.getDate() === d.getDate() && mDate.getMonth() === d.getMonth();
      });

      const ingresos = movsDia.filter(m => m.tipo === 'Ingreso').reduce((sum, m) => sum + m.monto, 0);
      const egresos = movsDia.filter(m => m.tipo === 'Egreso').reduce((sum, m) => sum + m.monto, 0);

      data.push({
        fecha: dateStr,
        Ingresos: ingresos,
        Egresos: egresos
      });
    }
    return data;
  }, [movimientos]);

  const handleCrearBoveda = () => {
    if (!nuevaBovedaNombre.trim()) {
      toast.error('El nombre es requerido');
      return;
    }
    addBoveda({ nombre: nuevaBovedaNombre, tipo: nuevaBovedaTipo });
    setShowNuevaBoveda(false);
    setNuevaBovedaNombre('');
    loadData();
    toast.success('Nueva bóveda creada exitosamente');
  };

  const handleRegistrarMovimiento = () => {
    const m = parseFloat(movForm.monto);
    if (!m || m <= 0) {
      toast.error('Ingrese un monto válido');
      return;
    }
    if (!movForm.motivo.trim()) {
      toast.error('El motivo es obligatorio');
      return;
    }

    if (tipoMov === 'Transferencia' && (!movForm.origen || !movForm.destino)) {
      toast.error('Seleccione origen y destino');
      return;
    }
    if (tipoMov === 'Egreso' && !movForm.origen) {
      toast.error('Seleccione la bóveda de origen');
      return;
    }
    if (tipoMov === 'Ingreso' && !movForm.destino) {
      toast.error('Seleccione la bóveda de destino');
      return;
    }

    // Validar fondos
    if (tipoMov === 'Transferencia' || tipoMov === 'Egreso') {
      const bOrigen = bovedas.find(b => b.id === movForm.origen);
      if (bOrigen && bOrigen.saldo < m) {
        toast.error(`Fondos insuficientes en ${bOrigen.nombre}`);
        return;
      }
    }

    addMovimientoBoveda({
      bovedaOrigenId: movForm.origen || undefined,
      bovedaDestinoId: movForm.destino || undefined,
      monto: m,
      motivo: movForm.motivo,
      tipo: tipoMov,
      usuarioResponsable: usuario?.nombre || 'Administrador',
      metodoPago: movForm.metodoPago
    });

    setShowMovimiento(false);
    setMovForm({ origen: '', destino: '', monto: '', motivo: '', metodoPago: 'Efectivo' });
    loadData();
    toast.success(`${tipoMov} registrado exitosamente`);
  };

  const pedirAuditoriaIA = async () => {
    setShowAuditoria(true);
    setPidiendoIA(true);
    setAnalisisIA('');
    try {
      const contexto = JSON.stringify({
        saldoTotal: totalGlobal,
        bovedas: bovedas.map(b => ({ nombre: b.nombre, saldo: b.saldo, tipo: b.tipo })),
        ultimosMovimientos: movimientos.slice(0, 15).map(m => ({ 
          tipo: m.tipo, 
          monto: m.monto, 
          motivo: m.motivo, 
          fecha: new Date(m.fecha).toLocaleDateString() 
        }))
      });
      const prompt = `Actúa como el Auditor Contable (Banco Interno). Analiza la bóveda y tesorería actual. Saldo total disponible: $${totalGlobal}. Tenemos ${bovedas.length} cuentas/cajas activas. Te envié el historial de movimientos recientes en tu contexto. Dame un análisis financiero breve y contundente sobre nuestra liquidez, alerta sobre gastos sospechosos o altos, y sugiere cómo proteger el dinero. Usa viñetas, emojis y negritas para una lectura rápida por el Gerente.`;
      
      await consultarAgente(
        'contable',
        prompt,
        (chunk) => {
            setAnalisisIA(prev => prev + chunk);
        },
        undefined,
        contexto
      );
    } catch (error) {
        toast.error('Error al consultar a la IA contable');
        console.error(error);
    } finally {
        setPidiendoIA(false);
    }
  };

  const handleConciliar = () => {
    const fisico = parseFloat(saldoFisico);
    if (isNaN(fisico) || fisico < 0) {
      toast.error('Ingrese un saldo físico válido');
      return;
    }
    if (!conciliarBoveda) {
      toast.error('Seleccione una bóveda a conciliar');
      return;
    }
    
    const bOrigen = bovedas.find(b => b.id === conciliarBoveda);
    if (!bOrigen) return;

    const diferencia = fisico - bOrigen.saldo;
    
    if (diferencia === 0) {
      toast.success('¡Perfecto! La caja está cuadrada a cero.');
      setShowConciliacion(false);
      return;
    }

    const tipo = diferencia > 0 ? 'Ingreso' : 'Egreso';
    const monto = Math.abs(diferencia);
    const motivo = diferencia > 0 ? 'Sobrante en Arqueo/Conciliación' : 'Faltante en Arqueo/Conciliación';

    addMovimientoBoveda({
      bovedaDestinoId: tipo === 'Ingreso' ? conciliarBoveda : undefined,
      bovedaOrigenId: tipo === 'Egreso' ? conciliarBoveda : undefined,
      monto,
      motivo,
      tipo,
      usuarioResponsable: usuario?.nombre || 'Auditor',
      metodoPago: 'Ajuste'
    });

    setShowConciliacion(false);
    setSaldoFisico('');
    setConciliarBoveda('');
    loadData();
    toast.info(`Conciliación realizada: ${tipo} de ${formatCurrency(monto)}`);
  };

  /** Guardar el saldo real ingresado para una bóveda */
  const handleGuardarSaldoReal = (boveda: Boveda) => {
    const raw = editandoSaldo[boveda.id];
    const nuevo = parseFloat(raw?.replace(/,/g, '') ?? '');
    if (isNaN(nuevo) || nuevo < 0) { toast.error('Monto inválido'); return; }
    setBovedaSaldoReal(boveda.id, nuevo, usuario?.nombre || 'Administrador');
    setEditandoSaldo(prev => { const n = { ...prev }; delete n[boveda.id]; return n; });
    loadData();
    const diff = nuevo - boveda.saldo;
    if (diff === 0) toast.success('El saldo ya estaba correcto ✓');
    else toast.success(`Saldo actualizado: ${diff > 0 ? '+' : ''}${formatCurrency(diff)} de ajuste`);
  };

  /** Guardar nombre editado */
  const handleGuardarNombre = (boveda: Boveda) => {
    const nuevo = editandoNombre[boveda.id]?.trim();
    if (!nuevo) { toast.error('El nombre no puede estar vacío'); return; }
    renameBoveda(boveda.id, nuevo);
    setEditandoNombre(prev => { const n = { ...prev }; delete n[boveda.id]; return n; });
    loadData();
    toast.success('Nombre actualizado');
  };

  /** Eliminar bóveda */
  const handleEliminarBoveda = (boveda: Boveda) => {
    if (boveda.saldo !== 0) {
      toast.error(`No se puede eliminar: tiene saldo de ${formatCurrency(boveda.saldo)}. Pásalo a otra bóveda primero.`);
      return;
    }
    if (!window.confirm(`¿Eliminar la bóveda "${boveda.nombre}"? Esta acción no se puede deshacer.`)) return;
    deleteBoveda(boveda.id);
    loadData();
    toast.success('Bóveda eliminada');
  };

  const getIcon = (tipo: string) => {
    switch(tipo) {
      case 'Caja Fuerte': return <Lock className="w-5 h-5" />;
      case 'Banco': return <Building2 className="w-5 h-5" />;
      default: return <PiggyBank className="w-5 h-5" />;
    }
  };

  const getBovedaNombre = (id?: string) => {
    if (!id) return '---';
    return bovedas.find(b => b.id === id)?.nombre || 'Bóveda Eliminada';
  };

  return (
    <div className="flex-1 overflow-y-auto bg-slate-50 dark:bg-slate-950 p-4 md:p-8 animate-ag-fade-in">
      
      <div className="max-w-7xl mx-auto space-y-6">
        
        {/* HEADER */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-white dark:bg-slate-900 p-6 rounded-3xl border border-slate-100 dark:border-slate-800 shadow-sm">
          <div className="flex items-center gap-4">
            <div className="w-14 h-14 bg-indigo-100 dark:bg-indigo-900/30 rounded-2xl flex items-center justify-center">
              <Lock className="w-7 h-7 text-indigo-600 dark:text-indigo-400" />
            </div>
            <div>
              <h1 className="text-2xl font-black text-slate-900 dark:text-white leading-none">Bóveda y Tesorería</h1>
              <p className="text-sm font-bold text-slate-500 mt-1">Gestión del dinero físico y cuentas bancarias</p>
            </div>
          </div>
          <div className="flex gap-2 flex-wrap sm:flex-nowrap overflow-x-auto no-scrollbar w-full sm:w-auto pb-1">
            <Button onClick={() => setPagarDesde('')} className="rounded-xl font-black text-xs uppercase h-10 sm:h-11 bg-rose-600 hover:bg-rose-700 text-white gap-2 shrink-0">
              <TrendingDown className="w-4 h-4" /> Pagar
            </Button>
            <Button onClick={() => setCuadrando(true)} className="rounded-xl font-black text-xs uppercase h-10 sm:h-11 bg-emerald-600 hover:bg-emerald-700 text-white gap-2 shrink-0">
              <CheckCircle className="w-4 h-4" /> Cuadrar todas
            </Button>
            <Button onClick={handleExportarRespaldo} variant="outline" className="rounded-xl font-black text-xs uppercase h-10 sm:h-11 border-slate-200 text-slate-600 hover:bg-slate-50 gap-2 shrink-0">
              <Download className="w-4 h-4" /> Exportar
            </Button>
            <Button
              variant="outline"
              className="rounded-xl font-black text-xs uppercase h-10 sm:h-11 border-slate-200 text-slate-600 hover:bg-slate-50 gap-2 shrink-0"
              onClick={() => document.getElementById('boveda-import-file')?.click()}
            >
              <Upload className="w-4 h-4" /> Importar
            </Button>
            <input
              id="boveda-import-file"
              type="file"
              accept="application/json,.json"
              className="hidden"
              onChange={(e) => {
                handleImportarRespaldo(e.target.files?.[0] ?? null);
                e.target.value = '';
              }}
            />
            <Button onClick={pedirAuditoriaIA} variant="outline" className="rounded-xl font-black text-xs uppercase h-10 sm:h-11 border-indigo-200 text-indigo-600 hover:bg-indigo-50 gap-2 shrink-0">
              <BrainCircuit className="w-4 h-4" /> Auditoría IA
            </Button>
            <Button onClick={() => setShowConciliacion(true)} variant="outline" className="rounded-xl font-black text-xs uppercase h-10 sm:h-11 border-emerald-200 !text-emerald-700 dark:!text-emerald-300 hover:bg-emerald-50 gap-2 shrink-0">
              <CheckCircle className="w-4 h-4" /> Conciliar
            </Button>
            <Button onClick={() => setShowNuevaBoveda(true)} variant="outline" className="rounded-xl font-black text-xs uppercase h-10 sm:h-11 border-indigo-200 text-indigo-600 hover:bg-indigo-50 shrink-0">
              <PlusCircle className="w-4 h-4 mr-2" /> Nueva Bóveda
            </Button>
            <Button onClick={() => { setTipoMov('Transferencia'); setShowMovimiento(true); }} className="rounded-xl font-black text-xs uppercase h-10 sm:h-11 bg-indigo-600 hover:bg-indigo-700 text-white shrink-0">
              <ArrowRightLeft className="w-4 h-4 mr-2" /> Transferir
            </Button>
          </div>
        </div>

        {/* Aviso de Sincronización en la Nube */}
        <div className="flex items-start gap-3 rounded-2xl border border-indigo-200 dark:border-indigo-800/50 bg-indigo-50/80 dark:bg-indigo-950/30 px-4 py-3">
          <CheckCircle className="w-5 h-5 text-indigo-600 dark:text-indigo-400 shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-sm font-black text-indigo-900 dark:text-indigo-200">Sincronización Nube Activa</p>
            <p className="text-xs font-medium text-indigo-700/90 dark:text-indigo-300/80 mt-0.5">
              Tus cuentas de bóveda, transferencias y movimientos ahora se respaldan en la nube para que puedas consultarlas desde tu celular o cualquier PC.
            </p>
          </div>
        </div>

        {/* SALDO TOTAL */}
        <Card className="border-0 bg-gradient-to-br from-indigo-600 to-violet-800 text-white rounded-3xl overflow-hidden relative shadow-xl shadow-indigo-200 dark:shadow-none">
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/10 rounded-full blur-3xl -mr-32 -mt-32 pointer-events-none" />
          <CardContent className="p-8 relative z-10 flex flex-col md:flex-row items-center justify-between gap-6">
            <div>
              <p className="text-indigo-200 font-black uppercase tracking-widest text-xs mb-2">Total Capital Disponible</p>
              <h2 className="text-5xl font-black tracking-tight">{formatCurrency(totalGlobal)}</h2>
            </div>
            <div className="flex gap-3 w-full md:w-auto">
              <Button onClick={() => { setTipoMov('Ingreso'); setShowMovimiento(true); }} className="flex-1 bg-white/20 hover:bg-white/30 text-white border-0 rounded-xl font-black">
                <TrendingUp className="w-4 h-4 mr-2" /> Ingreso Extra
              </Button>
              <Button onClick={() => { setTipoMov('Egreso'); setShowMovimiento(true); }} className="flex-1 bg-white/10 hover:bg-white/20 text-white border-0 rounded-xl font-black">
                <TrendingDown className="w-4 h-4 mr-2" /> Registrar Gasto
              </Button>
            </div>
          </CardContent>
        </Card>

        <CapitalFuncionar modo="plata" bovedas={bovedas} formatCurrency={formatCurrency} onCambio={loadData} usuario={usuario?.nombre || 'Administrador'} />

        {/* TABS DE BÓVEDAS Y PROVISIONES */}
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">

          <TabsContent value="cuentas" className="mt-0 space-y-8">
            {/* GRILLA DE BÓVEDAS */}
            <div>
              <div className="flex items-center justify-between mb-4 ml-1">
                <h3 className="text-sm font-black uppercase tracking-widest text-slate-400">Cuentas Internas</h3>
                <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider flex items-center gap-1">
                  <Pencil className="w-3 h-3" /> Toca ✏️ para actualizar el saldo físico real
                </span>
              </div>
              <SelectorPeriodoCajas e={periodoCajas} movimientos={movimientos} formatCurrency={formatCurrency} />
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {bovedas.map(boveda => {
                  const editandoEste = editandoSaldo[boveda.id] !== undefined;
                  const editandoNombreEste = editandoNombre[boveda.id] !== undefined;
                  const colorIcon = boveda.tipo === 'Caja Fuerte' ? "bg-amber-100 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400"
                    : boveda.tipo === 'Banco' ? "bg-blue-100 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400"
                    : boveda.tipo === 'Provisión' ? "bg-purple-100 text-purple-600 dark:bg-purple-900/30 dark:text-purple-400"
                    : "bg-emerald-100 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400";
                  return (
                    <Card key={boveda.id} className={cn(
                      "rounded-3xl border shadow-sm transition-all",
                      editandoEste
                        ? "border-indigo-400 dark:border-indigo-600 shadow-indigo-100 dark:shadow-indigo-900/20"
                        : "border-slate-100 dark:border-slate-800 hover:shadow-md"
                    )}>
                      <CardContent className="p-5 flex flex-col gap-3">
                        {/* Cabecera: icono + nombre (editable) + acciones */}
                        <div className="flex justify-between items-start">
                          <div className="flex items-center gap-3 min-w-0">
                            <div className={cn("w-10 h-10 rounded-xl flex items-center justify-center shrink-0 relative", colorIcon)}>
                              {boveda.saldo < 100000 && boveda.tipo === 'Base' && (
                                <span className="absolute -top-1 -right-1 w-3 h-3 bg-rose-500 rounded-full animate-pulse border-2 border-white dark:border-slate-900" />
                              )}
                              {getIcon(boveda.tipo)}
                            </div>
                            <div className="min-w-0">
                              {editandoNombreEste ? (
                                <div className="flex items-center gap-1">
                                  <input
                                    autoFocus
                                    value={editandoNombre[boveda.id]}
                                    onChange={e => setEditandoNombre(p => ({ ...p, [boveda.id]: e.target.value }))}
                                    onKeyDown={e => { if (e.key === 'Enter') handleGuardarNombre(boveda); if (e.key === 'Escape') setEditandoNombre(p => { const n={...p}; delete n[boveda.id]; return n; }); }}
                                    className="text-sm font-black border border-indigo-300 rounded-lg px-2 py-0.5 w-32 focus:outline-none focus:ring-2 focus:ring-indigo-400 dark:bg-slate-800 dark:text-white"
                                  />
                                  <button onClick={() => handleGuardarNombre(boveda)} className="p-1 rounded-lg bg-indigo-500 text-white hover:bg-indigo-600"><Check className="w-3.5 h-3.5" /></button>
                                  <button onClick={() => setEditandoNombre(p => { const n={...p}; delete n[boveda.id]; return n; })} className="p-1 rounded-lg bg-slate-200 dark:bg-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-300"><XIcon className="w-3.5 h-3.5" /></button>
                                </div>
                              ) : (
                                <p className="font-black text-slate-900 dark:text-white leading-tight truncate">{boveda.nombre}</p>
                              )}
                              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                                {boveda.tipo}{boveda.saldo < 100000 && boveda.tipo === 'Base' && <span className="text-rose-500 ml-1">· Alerta liquidez</span>}
                              </p>
                            </div>
                          </div>
                          {/* Botones de acción */}
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              title="Renombrar"
                              onClick={() => setEditandoNombre(p => ({ ...p, [boveda.id]: boveda.nombre }))}
                              className="p-1.5 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 transition-colors"
                            ><Pencil className="w-3.5 h-3.5" /></button>
                            <button
                              title="Eliminar bóveda"
                              onClick={() => handleEliminarBoveda(boveda)}
                              className="p-1.5 rounded-lg hover:bg-rose-50 dark:hover:bg-rose-950/30 text-slate-400 hover:text-rose-500 transition-colors"
                            ><Trash2 className="w-3.5 h-3.5" /></button>
                          </div>
                        </div>

                        {!editandoEste && <PeriodoDeCaja e={periodoCajas} id={boveda.id} formatCurrency={formatCurrency} />}

                        {/* Saldo (editable inline) */}
                        {editandoEste ? (
                          <div className="space-y-2">
                            <p className="text-[11px] font-bold text-indigo-600 dark:text-indigo-400 uppercase tracking-widest">
                              💵 Ingresa el dinero REAL en esta caja:
                            </p>
                            <div className="flex items-center gap-1">
                              <span className="text-slate-400 font-bold text-sm">$</span>
                              <input
                                autoFocus
                                type="number"
                                min="0"
                                value={editandoSaldo[boveda.id]}
                                onChange={e => setEditandoSaldo(p => ({ ...p, [boveda.id]: e.target.value }))}
                                onKeyDown={e => { if (e.key === 'Enter') handleGuardarSaldoReal(boveda); if (e.key === 'Escape') setEditandoSaldo(p => { const n={...p}; delete n[boveda.id]; return n; }); }}
                                className="flex-1 text-lg font-black border border-indigo-300 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-indigo-400 dark:bg-slate-800 dark:text-white"
                                placeholder={String(boveda.saldo)}
                              />
                            </div>
                            <p className="text-[10px] text-slate-400">Sistema dice: {formatCurrency(boveda.saldo)}</p>
                            <div className="flex gap-2">
                              <button
                                onClick={() => handleGuardarSaldoReal(boveda)}
                                className="flex-1 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-black flex items-center justify-center gap-1 active:scale-95"
                              ><Check className="w-3.5 h-3.5" /> Guardar</button>
                              <button
                                onClick={() => setEditandoSaldo(p => { const n={...p}; delete n[boveda.id]; return n; })}
                                className="px-3 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 text-xs font-black active:scale-95"
                              ><XIcon className="w-3.5 h-3.5" /></button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex items-end justify-between">
                            <div>
                              <p className="text-2xl font-black text-slate-700 dark:text-slate-200 tabular-nums">{formatCurrency(boveda.saldo)}</p>
                              <p className="text-[10px] text-slate-400 mt-0.5">Saldo en sistema</p>
                            </div>
                            {claveCaja(boveda.nombre) === claveCaja('Nequi') && boveda.saldo > 0 && (
                              <button
                                onClick={() => {
                                  const principal = bovedas.find(b => claveCaja(b.nombre) === claveCaja('Principal'));
                                  setMovForm({ origen: boveda.id, destino: principal?.id ?? '', monto: String(boveda.saldo), motivo: 'Retiro de Nequi', metodoPago: 'Efectivo' });
                                  setTipoMov('Transferencia');
                                  setShowMovimiento(true);
                                }}
                                className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-purple-50 dark:bg-purple-900/20 text-purple-700 dark:text-purple-300 text-[11px] font-black"
                              >
                                <ArrowRightLeft className="w-3.5 h-3.5" /> A Principal
                              </button>
                            )}
                            <button
                              onClick={() => setPagarDesde(boveda.id)}
                              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-900/20 text-rose-600 dark:text-rose-400 text-[11px] font-black hover:bg-rose-100 dark:hover:bg-rose-900/40 transition-colors active:scale-95"
                            >
                              <TrendingDown className="w-3.5 h-3.5" /> Pagar
                            </button>
                            <button
                              onClick={() => setEditandoSaldo(p => ({ ...p, [boveda.id]: String(boveda.saldo) }))}
                              className="flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-50 dark:bg-indigo-900/20 text-indigo-600 dark:text-indigo-400 text-[11px] font-black hover:bg-indigo-100 dark:hover:bg-indigo-900/40 transition-colors active:scale-95"
                            >
                              <RefreshCw className="w-3.5 h-3.5" /> Actualizar
                            </button>
                          </div>
                        )}
                      </CardContent>
                    </Card>
                  );
                })}
              </div>
            </div>
          </TabsContent>

          <TabsContent value="proyeccion" className="mt-0 space-y-4">
            {/* Panel explicativo: para qué sirve y cómo aprovecharlo */}
            <div className="rounded-2xl border border-indigo-100 dark:border-indigo-800/50 bg-indigo-50/70 dark:bg-indigo-950/30 px-4 py-3 flex gap-3">
              <Info className="w-5 h-5 text-indigo-500 shrink-0 mt-0.5" />
              <div className="text-sm space-y-1.5">
                <p className="font-black text-indigo-800 dark:text-indigo-200">¿Para qué sirve el Flujo de Provisiones?</p>
                <ul className="text-xs text-indigo-700/80 dark:text-indigo-300/80 space-y-1 list-disc list-inside">
                  <li><strong>Proyectar compromisos futuros</strong>: nóminas, proveedores, servicios — para saber si habrá plata cuando toque pagar.</li>
                  <li><strong>Reservar dinero con anticipación</strong>: crear una "provisión" es apartar fondos antes de que llegue el gasto.</li>
                  <li><strong>Ver el calendario de caja</strong>: semana a semana, ¿qué sale y qué entra? ¿Queda saldo positivo?</li>
                  <li><strong>Detectar semanas críticas</strong>: si el saldo proyectado cae a negativo, hay que actuar antes.</li>
                </ul>
                <p className="text-[11px] text-indigo-600 dark:text-indigo-400 font-semibold pt-1">
                  💡 Ejemplo: si el viernes hay que pagar nómina ($650.000) y el sistema detecta que en las bóvedas solo hay $420.000, esta pestaña te avisa con días de anticipación.
                </p>
              </div>
            </div>
            <FlujoCajaProyector bovedas={bovedas} />
          </TabsContent>
        </Tabs>

        {/* GRÁFICO FLUJO DE CAJA */}
        <Card className="rounded-3xl border border-slate-100 dark:border-slate-800 shadow-sm mt-8 overflow-hidden">
          <CardHeader className="border-b border-slate-100 dark:border-slate-800 pb-4 bg-slate-50/50 dark:bg-slate-900/50">
            <CardTitle className="text-lg font-black flex items-center gap-2">
              <TrendingUp className="w-5 h-5 text-indigo-500" /> Flujo de Caja (Últimos 7 Días)
            </CardTitle>
            <CardDescription className="text-xs font-bold uppercase tracking-widest">Ingresos vs Egresos</CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            <div className="h-[250px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chartData} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
                  <defs>
                    <linearGradient id="colorIngresos" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                    </linearGradient>
                    <linearGradient id="colorEgresos" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#f43f5e" stopOpacity={0.3}/>
                      <stop offset="95%" stopColor="#f43f5e" stopOpacity={0}/>
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis dataKey="fecha" axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b' }} dy={10} />
                  <YAxis axisLine={false} tickLine={false} tick={{ fontSize: 12, fill: '#64748b' }} tickFormatter={(val) => `$${val/1000}k`} />
                  <Tooltip 
                    formatter={(value: number) => formatCurrency(value)}
                    contentStyle={{ borderRadius: '12px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)' }}
                  />
                  <Area type="monotone" dataKey="Ingresos" stroke="#10b981" strokeWidth={3} fillOpacity={1} fill="url(#colorIngresos)" />
                  <Area type="monotone" dataKey="Egresos" stroke="#f43f5e" strokeWidth={3} fillOpacity={1} fill="url(#colorEgresos)" />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        {/* HISTORIAL DE MOVIMIENTOS */}
        <Card className="rounded-3xl border border-slate-100 dark:border-slate-800 shadow-sm mt-8">
          <CardHeader className="border-b border-slate-100 dark:border-slate-800 pb-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 bg-slate-100 dark:bg-slate-800 rounded-xl flex items-center justify-center">
                <History className="w-5 h-5 text-slate-500" />
              </div>
              <div>
                <CardTitle className="text-lg font-black">Historial de Bóveda</CardTitle>
                <CardDescription className="text-xs font-bold uppercase tracking-widest mt-1">Registro inalterable de movimientos</CardDescription>
              </div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {movimientos.length === 0 ? (
              <div className="p-12 text-center text-slate-400 font-bold">
                No hay movimientos registrados aún.
              </div>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {movimientos.map(mov => (
                  <div key={mov.id} className="p-4 flex items-center justify-between hover:bg-slate-50 dark:hover:bg-slate-800/50 transition-colors">
                    <div className="flex items-center gap-4">
                      <div className={cn(
                        "w-10 h-10 rounded-full flex items-center justify-center shrink-0",
                        mov.tipo === 'Ingreso' ? "bg-emerald-100 text-emerald-600" :
                        mov.tipo === 'Egreso' ? "bg-rose-100 text-rose-600" : "bg-blue-100 text-blue-600"
                      )}>
                        {mov.tipo === 'Ingreso' ? <TrendingUp className="w-4 h-4" /> :
                         mov.tipo === 'Egreso' ? <TrendingDown className="w-4 h-4" /> : <ArrowRightLeft className="w-4 h-4" />}
                      </div>
                      <div>
                        <p className="font-bold text-sm text-slate-900 dark:text-white leading-tight">{mov.motivo}</p>
                        <p className="text-xs text-slate-500 font-medium mt-1">
                          {mov.tipo === 'Transferencia' 
                            ? `${getBovedaNombre(mov.bovedaOrigenId)} ➔ ${getBovedaNombre(mov.bovedaDestinoId)}`
                            : getBovedaNombre(mov.tipo === 'Ingreso' ? mov.bovedaDestinoId : mov.bovedaOrigenId)}
                          {' · '}{new Date(mov.fecha).toLocaleString('es-CO')}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className={cn("text-base font-black tabular-nums", 
                        mov.tipo === 'Ingreso' ? "text-emerald-600 dark:text-emerald-400" : 
                        mov.tipo === 'Egreso' ? "text-rose-600 dark:text-rose-400" : "text-blue-600 dark:text-blue-400"
                      )}>
                        {mov.tipo === 'Egreso' ? '-' : '+'}{formatCurrency(mov.monto)}
                      </p>
                      <p className="text-[10px] font-bold uppercase tracking-widest text-slate-400 mt-1">{mov.usuarioResponsable}</p>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </CardContent>
        </Card>

      </div>

      {/* MODAL NUEVA BOVEDA */}
      <Dialog open={showNuevaBoveda} onOpenChange={setShowNuevaBoveda}>
        <DialogContent className="max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle>Nueva Bóveda o Caja Fuerte</DialogTitle>
            <DialogDescription>Crea un nuevo espacio físico o virtual para guardar dinero.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label className="text-xs font-black uppercase">Nombre de la Bóveda</Label>
              <Input value={nuevaBovedaNombre} onChange={e => setNuevaBovedaNombre(e.target.value)} placeholder="Ej: Base Tortas, Nequi Negocio..." className="h-11 rounded-xl" />
            </div>
            <div className="space-y-2">
              <Label className="text-xs font-black uppercase">Tipo</Label>
              <Select value={nuevaBovedaTipo} onValueChange={(v: any) => setNuevaBovedaTipo(v)}>
                <SelectTrigger className="h-11 rounded-xl"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="Base">Base Física (Monedas/Billetes)</SelectItem>
                  <SelectItem value="Caja Fuerte">Caja Fuerte (Ahorro principal)</SelectItem>
                  <SelectItem value="Banco">Cuenta Bancaria (Nequi, Daviplata)</SelectItem>
                  <SelectItem value="Otro">Otro</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button onClick={handleCrearBoveda} className="w-full h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase mt-4">
              Crear Bóveda
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL MOVIMIENTO (Ingreso/Egreso/Transferencia) */}
      <Dialog open={showMovimiento} onOpenChange={setShowMovimiento}>
        <DialogContent className="max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle>{tipoMov === 'Transferencia' ? 'Transferir Fondos' : tipoMov === 'Ingreso' ? 'Ingresar Dinero Extra' : 'Registrar Gasto de Bóveda'}</DialogTitle>
            <DialogDescription>
              {tipoMov === 'Transferencia' ? 'Mueve plata entre cajas fuertes sin alterar el total global.' : 
               tipoMov === 'Ingreso' ? 'Registra un dinero que entra directo a la bóveda (Ej: inyección de capital).' : 
               'Registra pagos o préstamos que salen del dinero guardado en la bóveda.'}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            
            {(tipoMov === 'Egreso' || tipoMov === 'Transferencia') && (
              <div className="space-y-2">
                <Label className="text-xs font-black uppercase text-rose-500">¿De dónde sale la plata?</Label>
                <Select value={movForm.origen} onValueChange={v => setMovForm(p => ({...p, origen: v}))}>
                  <SelectTrigger className="h-11 rounded-xl"><SelectValue placeholder="Seleccione bóveda origen" /></SelectTrigger>
                  <SelectContent>
                    {bovedas.filter(b => b.saldo > 0 || tipoMov === 'Egreso').map(b => (
                      <SelectItem key={b.id} value={b.id}>{b.nombre} ({formatCurrency(b.saldo)})</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            {(tipoMov === 'Ingreso' || tipoMov === 'Transferencia') && (
              <div className="space-y-2">
                <Label className="text-xs font-black uppercase text-emerald-500">¿A dónde entra la plata?</Label>
                <Select value={movForm.destino} onValueChange={v => setMovForm(p => ({...p, destino: v}))}>
                  <SelectTrigger className="h-11 rounded-xl"><SelectValue placeholder="Seleccione bóveda destino" /></SelectTrigger>
                  <SelectContent>
                    {bovedas.filter(b => b.id !== movForm.origen).map(b => (
                      <SelectItem key={b.id} value={b.id}>{b.nombre}</SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label className="text-xs font-black uppercase">Monto</Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
                <Input 
                  type="number" min="0" 
                  value={movForm.monto} 
                  onChange={e => setMovForm(p => ({...p, monto: e.target.value}))} 
                  placeholder="0" 
                  className="h-12 rounded-xl pl-8 text-lg font-black" 
                />
              </div>
            </div>

            <div className="space-y-2">
              <Label className="text-xs font-black uppercase">Motivo o Concepto</Label>
              <Input 
                value={movForm.motivo} 
                onChange={e => setMovForm(p => ({...p, motivo: e.target.value}))} 
                placeholder={tipoMov === 'Transferencia' ? "Ej: Para tener base" : "Ej: Pago proveedor / Préstamo empleado"} 
                className="h-11 rounded-xl" 
              />
            </div>

            <Button onClick={handleRegistrarMovimiento} className="w-full h-12 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white font-black uppercase mt-4">
              Confirmar {tipoMov}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <CuadrarCajas
        abierta={cuadrando}
        bovedas={bovedas}
        usuarioNombre={usuario?.nombre || 'Administrador'}
        onCerrar={() => setCuadrando(false)}
        onGuardado={loadData}
      />

      <PagarDesdeCaja
        cajaId={pagarDesde}
        bovedas={bovedas}
        usuarioId={usuario?.id || 'sistema'}
        usuarioNombre={usuario?.nombre || 'Administrador'}
        onCerrar={() => setPagarDesde(null)}
        onPagado={loadData}
      />

      {/* MODAL CONCILIACIÓN */}
      <Dialog open={showConciliacion} onOpenChange={setShowConciliacion}>
        <DialogContent className="max-w-md rounded-3xl">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-emerald-600"><CheckCircle className="w-5 h-5"/> Conciliación / Arqueo</DialogTitle>
            <DialogDescription>Verifica que el saldo en el sistema sea igual al dinero real físico o en el banco.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-4">
            <div className="space-y-2">
              <Label className="text-xs font-black uppercase">¿Qué bóveda vas a contar?</Label>
              <Select value={conciliarBoveda} onValueChange={setConciliarBoveda}>
                <SelectTrigger className="h-11 rounded-xl"><SelectValue placeholder="Seleccione bóveda" /></SelectTrigger>
                <SelectContent>
                  {bovedas.map(b => (
                    <SelectItem key={b.id} value={b.id}>{b.nombre} (Sistema: {formatCurrency(b.saldo)})</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            
            <div className="space-y-2">
              <Label className="text-xs font-black uppercase">¿Cuánto dinero hay en realidad?</Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 font-bold">$</span>
                <Input 
                  type="number" min="0" 
                  value={saldoFisico} 
                  onChange={e => setSaldoFisico(e.target.value)} 
                  placeholder="0" 
                  className="h-12 rounded-xl pl-8 text-lg font-black" 
                />
              </div>
              <p className="text-[10px] text-slate-500 font-bold px-1">Si hay descuadre, se creará un movimiento automático de "Ajuste".</p>
            </div>

            <Button onClick={handleConciliar} className="w-full h-12 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-black uppercase mt-4">
              Realizar Conciliación
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* MODAL AUDITORÍA IA */}
      <Dialog open={showAuditoria} onOpenChange={setShowAuditoria}>
        <DialogContent className="max-w-2xl rounded-3xl max-h-[85vh] overflow-hidden flex flex-col bg-slate-900 border-slate-800 text-white">
          <DialogHeader className="shrink-0 border-b border-slate-800 pb-4">
            <DialogTitle className="flex items-center gap-2 text-indigo-400">
              <BrainCircuit className="w-6 h-6"/> NEXUS-VOLT (Banco Interno)
            </DialogTitle>
            <DialogDescription className="text-slate-400">Auditoría financiera automatizada</DialogDescription>
          </DialogHeader>
          
          <div className="flex-1 overflow-y-auto py-6 px-1">
            {pidiendoIA ? (
              <div className="flex flex-col items-center justify-center h-48 space-y-4">
                <div className="w-12 h-12 border-4 border-indigo-500 border-t-transparent rounded-full animate-spin"></div>
                <p className="text-slate-400 font-bold animate-pulse">Analizando flujos y comisiones...</p>
              </div>
            ) : (
              <div className="prose prose-invert prose-indigo max-w-none text-sm font-medium leading-relaxed whitespace-pre-wrap">
                {analisisIA}
              </div>
            )}
          </div>
          
          {!pidiendoIA && (
            <div className="shrink-0 pt-4 border-t border-slate-800 flex justify-end">
              <Button onClick={() => setShowAuditoria(false)} className="rounded-xl font-black bg-indigo-600 hover:bg-indigo-700 text-white">
                Entendido
              </Button>
            </div>
          )}
        </DialogContent>
      </Dialog>

    </div>
  );
}
