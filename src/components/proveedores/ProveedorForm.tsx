import { igual, mezclarCatalogo, mezclarDatos } from '@/lib/borrador-proveedor';
import { generateUUID } from '@/lib/safe-utils';
import React, { useState, useMemo, useEffect, useRef } from 'react';
import {
  Truck, Plus, Edit2, Trash2, Phone, Mail, MapPin,
  Star, X, UserCheck, CheckCircle2, Tag, Store,
  FlaskConical, Building2, Search, FileText, Save, Camera,
  ShieldCheck, Info, ImageIcon, ShoppingCart,
  Zap,
  Fingerprint,
  Activity,
  Cpu,
  Layers,
  Database,
  History,
  Mic,
  MicOff
} from 'lucide-react';
import { Progress } from '@/components/ui/progress';
import { analizarFacturaForense, sugerirCategoria, type ResultadoOCR } from '@/lib/ocr-service';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Dialog, DialogContent, DialogTitle, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { toast } from 'sonner';
import { cn } from '@/lib/utils';
import type { Producto, Proveedor, Categoria } from '@/types';
import { formatCurrency } from '@/lib/utils';
import { redondearPrecio } from '@/lib/precio-redondo';
import { revisarPrecio, indiceRepetidos, type ProblemaPrecio } from '@/lib/precio-inconsistente';
import { AvisoPrecio } from '@/components/precios/AvisoPrecio';

/* ── COMPONENTE DE MONEDA MEJORADO ── */
function CurrencyInput({ 
  value, 
  onChange, 
  placeholder, 
  className,
  icon: Icon
}: { 
  value: number; 
  onChange: (val: number) => void; 
  placeholder?: string; 
  className?: string;
  icon?: any;
}) {
  const [localStr, setLocalStr] = useState('');
  const [isFocused, setIsFocused] = useState(false);

  // Sincronizar desde afuera solo si no está enfocado o si cambió drásticamente
  useEffect(() => {
    if (!isFocused) {
      if (value > 0) {
        setLocalStr(formatCurrency(value).replace('$', '').trim());
      } else {
        setLocalStr('');
      }
    }
  }, [value, isFocused]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    let rawInput = e.target.value;

    // Solo strip coma decimal (formato europeo: 1.234,56 → 1.234).
    // Los puntos NO se tocan: en Colombia son separadores de miles (1.200.000).
    // La regex anterior /[.,]\d{1,2}$/ rompía "1.200" → "1" al borrar dígitos.
    const hasCommaDecimal = /,\d{1,2}$/.test(rawInput);
    if (hasCommaDecimal) {
      rawInput = rawInput.replace(/,\d{1,2}$/, '');
    }

    const rawStr = rawInput.replace(/\D/g, '');
    const num = parseInt(rawStr, 10);

    if (rawStr === '') {
      setLocalStr('');
      onChange(0);
      return;
    }

    if (!isNaN(num)) {
      setLocalStr(formatCurrency(num).replace('$', '').trim());
      onChange(num);
    }
  };

  return (
    <div className="relative group/cost flex-1 min-w-0">
      {Icon && <Icon className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-indigo-400 z-10 pointer-events-none" />}
      <span className={cn("absolute top-1/2 -translate-y-1/2 text-slate-500 font-black z-10 pointer-events-none text-xs", Icon ? "left-8" : "left-3")}>$</span>
      <Input
        type="text"
        value={localStr}
        onChange={handleChange}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        placeholder={placeholder}
        className={cn(className, Icon ? "pl-11" : "pl-6")}
      />
    </div>
  );
}

/* ── Tipos y Constantes ── */
type TipoEmbalaje =
  | 'unidad' | 'paca'   | 'sipak'  | 'saco'   | 'caja'   | 'bolsa'
  | 'bandeja'| 'bulto'  | 'bloque' | 'tarro'  | 'costal' | 'garrafa'
  | 'caneca' | 'arroba' | 'docena' | 'rollo'  | 'atado'  | 'otro';
type DestinoUso   = 'venta' | 'insumo';
type UnidadMedida = 'kg' | 'lb' | 'gr' | 'ml' | 'L' | 'und';

// Factor de conversión a la unidad base (kg para sólidos, L para líquidos, und para contables)
const FACTOR_UNIDAD: Record<UnidadMedida, number> = {
  kg:  1,
  lb:  0.4536,   // 1 libra = 0.4536 kg
  gr:  0.001,    // 1 gramo = 0.001 kg
  ml:  0.001,    // 1 ml = 0.001 L
  L:   1,
  und: 1,
};

const UNIDADES_MEDIDA: { value: UnidadMedida; label: string; emoji: string }[] = [
  { value: 'kg',  label: 'kg',   emoji: '⚖️' },
  { value: 'lb',  label: 'lb',   emoji: '🏋️' },
  { value: 'gr',  label: 'gr',   emoji: '🔬' },
  { value: 'L',   label: 'L',    emoji: '🧴' },
  { value: 'ml',  label: 'ml',   emoji: '💧' },
  { value: 'und', label: 'und',  emoji: '🔹' },
];

const getBaseUnit = (u?: string) => {
  if (['gr', 'lb', 'kg', 'arroba'].includes(u || 'kg')) return 'kg';
  if (['ml', 'L'].includes(u || 'kg')) return 'L';
  return 'und';
};

export interface ProductoCatalogo {
  uid: string;
  productoId: string;
  nombre: string;
  categoria: string;
  precioCosto: number;
  margenVenta: number;
  cantidadEmbalaje: number;
  tipoEmbalaje: TipoEmbalaje;
  /** Unidad de medida del contenido del empaque (kg, lb, gr, ml, L, und) */
  unidadMedida?: UnidadMedida;
  destino: DestinoUso;
  notas: string;
  costoUnitario: number;
  precioVenta: number;
  precioVentaPack: number;
  stockRecibido: number;
}

const EMBALAJES: { value: TipoEmbalaje; label: string; emoji: string; desc: string }[] = [
  { value: 'unidad',  label: 'Unidad',   emoji: '🔹', desc: 'Producto individual'        },
  { value: 'paca',    label: 'Paca',     emoji: '📦', desc: 'Paquete de unidades'        },
  { value: 'sipak',   label: 'Sipak',    emoji: '🛍️', desc: 'Six-pack / multipack'       },
  { value: 'bloque',  label: 'Bloque',   emoji: '🧱', desc: 'Bloque compacto'            },
  { value: 'bulto',   label: 'Bulto',    emoji: '🎁', desc: 'Bulto o fardo'              },
  { value: 'tarro',   label: 'Tarro',    emoji: '🫙', desc: 'Tarro, lata o frasco'       },
  { value: 'saco',    label: 'Saco',     emoji: '🌾', desc: 'Saco o costal pequeño'      },
  { value: 'costal',  label: 'Costal',   emoji: '⛽', desc: 'Costal grande (50 kg+)'     },
  { value: 'caja',    label: 'Caja',     emoji: '📫', desc: 'Caja de cartón o madera'    },
  { value: 'bolsa',   label: 'Bolsa',    emoji: '🛒', desc: 'Bolsa plástica o de tela'   },
  { value: 'garrafa', label: 'Garrafa',  emoji: '🧴', desc: 'Garrafa o bidón de líquido' },
  { value: 'caneca',  label: 'Caneca',   emoji: '🪣', desc: 'Caneca o tambor'            },
  { value: 'bandeja', label: 'Bandeja',  emoji: '🍱', desc: 'Bandeja o charola'          },
  { value: 'arroba',  label: 'Arroba',   emoji: '⚖️', desc: 'Arroba (12.5 kg)'           },
  { value: 'docena',  label: 'Docena',   emoji: '🔢', desc: '12 unidades'                },
  { value: 'rollo',   label: 'Rollo',    emoji: '🧻', desc: 'Rollo o bobina'             },
  { value: 'atado',   label: 'Atado',    emoji: '🪢', desc: 'Atado o manojo'             },
  { value: 'otro',    label: 'Otro',     emoji: '🔖', desc: 'Tipo personalizado'         },
];

const RUBROS = [
  'Panadería / Pastelería', 'Lácteos', 'Aceites y Grasas', 'Harinas y Cereales',
  'Azúcar y Edulcorantes', 'Empaques / Packaging', 'Frutas y Verduras',
  'Carnes y Proteínas', 'Bebidas', 'Limpieza e Higiene', 'Equipamiento', 'Otro',
];

// ⛔ Sin listas fijas de categorías: el producto solo puede llevar una categoría
// que el usuario haya creado (Catálogo → Categorías). Ver CORE_MEMORY 2026-11-22.

const PROD_INIT: Omit<ProductoCatalogo, 'uid' | 'costoUnitario' | 'precioVenta' | 'precioVentaPack'> = {
  productoId: '', nombre: '', categoria: '',
  precioCosto: 0, margenVenta: 30, cantidadEmbalaje: 1,
  tipoEmbalaje: 'unidad', unidadMedida: 'kg', destino: 'insumo', notas: '',
  stockRecibido: 0,
};

interface ProveedorFormProps {
  isOpen: boolean;
  onClose: () => void;
  /** uidsQuitados = filas que el usuario quitó a mano con la X (solo esas se borran al guardar). */
  onSubmit: (provData: any, catalogo: ProductoCatalogo[], uidsQuitados: string[]) => Promise<void>;
  editingProveedor: Proveedor | null;
  productosExistentes: Producto[];
  initialCatalogo: ProductoCatalogo[];
  formatCurrency: (v: number) => string;
  categoriasVenta?: Categoria[];
  /** Fila del catálogo que se abre ya en edición. */
  editarUid?: string | null;
}

export function ProveedorForm({
  isOpen,
  onClose,
  onSubmit,
  editingProveedor,
  productosExistentes,
  initialCatalogo,
  formatCurrency,
  categoriasVenta = [],
  editarUid = null,
}: ProveedorFormProps) {
  // Categorías sincronizadas con el sistema (mismas que ProductFormModal)
  const catInsumoSistema = (categoriasVenta || []).filter(c => c.tipo === 'insumo').map(c => c.nombre);
  const catVentaSistema  = (categoriasVenta || []).filter(c => c.tipo === 'venta' || !c.tipo).map(c => c.nombre);
  // Si no hay categorías de un tipo, se ofrecen todas las del usuario (nunca una lista inventada)
  const todasCatsSistema = (categoriasVenta || []).map(c => c.nombre);
  const CATS_INSUMO = catInsumoSistema.length > 0 ? catInsumoSistema : todasCatsSistema;
  const CATS_VENTA  = catVentaSistema.length  > 0 ? catVentaSistema  : todasCatsSistema;

  const [guardando, setGuardando] = useState(false);
  const [isAnalizando, setIsAnalizando] = useState(false);
  const [formData, setFormData] = useState({
    nombre: '', contacto: '', telefono: '', email: '',
    direccion: '', ubicacion: '', imagen: '', calificacion: 5,
    activo: true, rubro: '', notas: '',
  });

  const [catalogoItems, setCatalogoItems] = useState<ProductoCatalogo[]>([]);
  // Filas quitadas a mano en esta edición (2026-11-23): al guardar SOLO se borran estas.
  // Antes se borraba todo lo que no se veía en la tabla, y un catálogo vacío o un borrador
  // viejo borraba los productos reales del proveedor (caso Colanta).
  const [uidsQuitados, setUidsQuitados] = useState<string[]>([]);
  // Precios de venta para revisar en el catálogo (2026-11-23): se usa el precio que de verdad cobra
  // la app (el del producto) si ya existe; si no, el que trae el catálogo.
  const problemasCatalogo = useMemo(() => {
    const repetidos = indiceRepetidos(productosExistentes);
    const m = new Map<string, ProblemaPrecio[]>();
    for (const it of catalogoItems) {
      const real = it.productoId ? productosExistentes.find(p => p.id === it.productoId) : undefined;
      const ps = revisarPrecio(
        { id: it.productoId || it.uid, nombre: it.nombre, precioVenta: real ? real.precioVenta : it.precioVenta, tipo: it.destino === 'insumo' ? 'ingrediente' : undefined },
        { costoUnitario: it.costoUnitario, repetidos });
      if (ps.length) m.set(it.uid, ps);
    }
    return m;
  }, [catalogoItems, productosExistentes]);
  const [prodActual, setProdActual] = useState(PROD_INIT);
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [buscarProd, setBuscarProd] = useState('');
  const [showDropdown, setShowDropdown] = useState(false);
  const [ fotoCapturada, setFotoCapturada] = useState<string | null>(null);
  const [ocrProgress, setOcrProgress] = useState(0);
  const [ocrResult, setOcrResult] = useState<ResultadoOCR | null>(null);
  const [isCategoriaIA, setIsCategoriaIA] = useState(false);

  // ── ESTADO PARA EL ASISTENTE DE VOZ ──
  const [isListening, setIsListening] = useState(false);
  const [voiceFeedback, setVoiceFeedback] = useState('');
  const recognitionRef = useRef<any>(null);
  const isListeningRef = useRef(false);

  // Limpiar micrófono al desmontar
  useEffect(() => {
    return () => {
      isListeningRef.current = false;
      if (recognitionRef.current) {
        try { recognitionRef.current.stop(); } catch(e){}
      }
    };
  }, []);

  const fileInputUploadRef = useRef<HTMLInputElement>(null);
  const fileInputCameraRef = useRef<HTMLInputElement>(null);

  // ── BORRADOR AUTOMÁTICO ──
  const [hayBorrador, setHayBorrador] = useState(false);
  const draftKey = `proveedor_draft_${editingProveedor?.id || 'nuevo'}`;

  // Lo que había al abrir: permite saber qué cambió la persona de verdad
  const baseRef = useRef<{ formData: typeof formData; catalogoItems: ProductoCatalogo[] } | null>(null);

  // Guardar borrador en localStorage cada vez que cambia el catálogo o formData
  useEffect(() => {
    if (!isOpen) return;
    if (catalogoItems.length === 0 && !formData.nombre.trim()) return;
    const base = baseRef.current;
    try {
      // Sin cambios no hay nada que rescatar (antes quedaba una copia que luego pisaba precios nuevos)
      if (base && igual(formData, base.formData) && igual(catalogoItems, base.catalogoItems)) {
        localStorage.removeItem(draftKey);
        setHayBorrador(false);
        return;
      }
      localStorage.setItem(draftKey, JSON.stringify({
        formData,
        catalogoItems,
        base,
        savedAt: new Date().toISOString(),
      }));
    } catch { /* localStorage lleno — ignorar */ }
  }, [catalogoItems, formData, isOpen, draftKey]);

  // Inicialización y recuperación de borrador al abrir
  useEffect(() => {
    if (isOpen) {
      setUidsQuitados([]);
      let draftRestored = false;
      const raw = localStorage.getItem(draftKey);

      const datosReales = editingProveedor ? {
        nombre: editingProveedor.nombre,
        contacto: editingProveedor.contacto || '',
        telefono: editingProveedor.telefono || '',
        email: editingProveedor.email || '',
        direccion: editingProveedor.direccion || '',
        ubicacion: editingProveedor.ubicacion || '',
        imagen: editingProveedor.imagen || '',
        calificacion: editingProveedor.calificacion || 5,
        activo: (editingProveedor as any).activo !== false,
        rubro: (editingProveedor as any).rubro || '',
        notas: (editingProveedor as any).notas || '',
      } : {
        nombre: '', contacto: '', telefono: '', email: '',
        direccion: '', ubicacion: '', imagen: '', calificacion: 5,
        activo: true, rubro: '', notas: '',
      };
      const reales = editingProveedor ? (initialCatalogo || []) : [];
      baseRef.current = editingProveedor ? { formData: datosReales, catalogoItems: reales } : null;

      if (raw) {
        try {
          const { formData: fd, catalogoItems: ci, savedAt, base } = JSON.parse(raw);
          const esReciente = savedAt ? (Date.now() - new Date(savedAt).getTime()) < 86400000 : false; // 24h
          const esMasGrande = ci.length > (initialCatalogo?.length || 0);
          
          // Validar que el borrador pertenece al proveedor correcto
          const nombreEsperado = editingProveedor?.nombre?.toLowerCase().trim() || '';
          const draftNombre    = ((base?.formData ?? fd).nombre || '').toLowerCase().trim();
          const draftEsDeEsteProveedor = !nombreEsperado || draftNombre === nombreEsperado;

          if ((esReciente || esMasGrande) && draftEsDeEsteProveedor) {
            // Filtrar items del borrador cuyos productos ya no existen en el sistema
            const productIdsValidos = new Set(productosExistentes.map(p => p.id));
            const ciValidos: ProductoCatalogo[] = ci.filter((item: ProductoCatalogo) =>
              !item.productoId || productIdsValidos.has(item.productoId)
            );
            const eliminados = ci.length - ciValidos.length;
            // Al editar, el borrador solo aporta lo que la persona cambió; lo demás sale de los datos reales
            let datos = fd;
            let items = ciValidos;
            let descartados = 0;
            if (editingProveedor) {
              datos = mezclarDatos(datosReales, fd, base?.formData);
              ({ items, descartados } = mezclarCatalogo(reales, ciValidos, base?.catalogoItems));
            }
            setFormData(datos);
            setCatalogoItems(items);
            const hayCambios = !editingProveedor || !igual(datos, datosReales) || !igual(items, reales);
            if (descartados > 0) {
              toast.warning(`${descartados} cambio(s) sin guardar se descartaron: ese producto se modificó después`);
            } else if (hayCambios) {
              toast.info(
                eliminados > 0
                  ? `Borrador recuperado — ${eliminados} producto(s) ya eliminado(s) del sistema se omitieron`
                  : 'Se recuperó automáticamente tu trabajo sin guardar'
              );
            }
            draftRestored = true;
          } else if (!draftEsDeEsteProveedor) {
            // Borrador corrupto (pertenece a otro proveedor) — eliminarlo silenciosamente
            localStorage.removeItem(draftKey);
          }
        } catch (e) {
          localStorage.removeItem(draftKey);
        }
      }
      
      setHayBorrador(!draftRestored && !!raw);

      // Si no se restauró un borrador, inicializar con los datos por defecto
      if (!draftRestored) {
        setFormData(datosReales);
        setCatalogoItems(reales);
      }
    } else {
      setEditingUid(null);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editingProveedor]);

  const restaurarBorrador = () => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (!raw) return;
      const { formData: fd, catalogoItems: ci, base } = JSON.parse(raw);
      setFormData(prev => editingProveedor ? mezclarDatos(prev, fd, base?.formData) : fd);
      // Se suma a lo que ya hay en la tabla (no lo reemplaza)
      setCatalogoItems(prev => mezclarCatalogo(prev, ci as ProductoCatalogo[], base?.catalogoItems).items);
      setHayBorrador(false);
      toast.success(`Borrador restaurado — ${ci.length} producto(s) recuperado(s)`);
    } catch {
      toast.error('No se pudo restaurar el borrador');
    }
  };

  const descartarBorrador = () => {
    localStorage.removeItem(draftKey);
    setHayBorrador(false);
  };

  const limpiarBorrador = () => localStorage.removeItem(draftKey);
  // NOTA: initialCatalogo se excluye de las deps a propósito.
  // El catálogo solo se inicializa al ABRIR el formulario (isOpen cambia a true).
  // Si initialCatalogo estuviera en las deps, cualquier re-render del padre con
  // una nueva referencia de [] resetearía el catálogo mientras el usuario edita.

  const costUnit = useMemo(() => {
    const cost    = Number(prodActual.precioCosto    || 0);
    const packQty = Number(prodActual.cantidadEmbalaje || 1) || 1;
    const factor  = FACTOR_UNIDAD[prodActual.unidadMedida || 'kg'] ?? 1;
    // Costo por unidad base: ej. caja 15 kg a $180.000 → $180.000 / (15 × 1) = $12.000/kg
    // Para libras: caja 15 lb → $180.000 / (15 × 0.4536) = $26.455/kg
    return cost / (packQty * factor);
  }, [prodActual.precioCosto, prodActual.cantidadEmbalaje, prodActual.unidadMedida]);

  const sellPrice = useMemo(() => {
    // Si no hay margen definido, el precio de venta es igual al costo unitario
    if (prodActual.margenVenta === undefined || prodActual.margenVenta === null) return costUnit;
    return costUnit * (1 + Number(prodActual.margenVenta) / 100);
  }, [costUnit, prodActual.margenVenta]);

  const filtradosBusqueda = useMemo(() => {
    let base = productosExistentes;
    if (buscarProd.length >= 1) {
      base = base.filter(p => p.nombre.toLowerCase().includes(buscarProd.toLowerCase()));
    }
    // Primero ordenar: productos ya en este catálogo van primero, luego alfabético
    const enEsteCatalogo = new Set(catalogoItems.map(i => i.productoId).filter(Boolean));
    const sorted = [...base].sort((a, b) => {
      const aLocal = enEsteCatalogo.has(a.id) ? 0 : 1;
      const bLocal = enEsteCatalogo.has(b.id) ? 0 : 1;
      if (aLocal !== bLocal) return aLocal - bLocal;
      return a.nombre.localeCompare(b.nombre);
    });
    // Deduplicar por nombre — así el mismo producto de distintos proveedores aparece una sola vez
    const seen = new Set<string>();
    return sorted.filter(p => {
      const key = p.nombre.toLowerCase().trim();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    }).slice(0, 100);
  }, [productosExistentes, buscarProd, catalogoItems]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.nombre.trim()) { toast.error('El nombre es obligatorio'); return; }

    // Auto-incluir el ítem que está en el formulario si el usuario olvidó dar clic en
    // "Guardar Cambios" antes de pulsar "Actualizar Aliado".
    let itemsParaGuardar = catalogoItems;
    if (prodActual.nombre.trim() && prodActual.precioCosto > 0) {
      const itemData: ProductoCatalogo = {
        ...prodActual,
        uid: editingUid || generateUUID(),
        precioCosto: Math.round((prodActual.precioCosto || 0) / 100) * 100,
        costoUnitario: Math.round(costUnit),
        precioVenta: redondearPrecio(sellPrice),
        precioVentaPack: redondearPrecio((prodActual.precioCosto || 0) * (1 + Number(prodActual.margenVenta || 0) / 100)),
        stockRecibido: prodActual.stockRecibido,
      };
      if (editingUid) {
        // Reemplazar el ítem que se estaba editando
        itemsParaGuardar = catalogoItems.map(i => i.uid === editingUid ? itemData : i);
      } else {
        // Solo agregar si no hay ya un ítem idéntico por nombre+embalaje
        const ya = catalogoItems.find(
          i => i.nombre.trim().toLowerCase() === itemData.nombre.trim().toLowerCase() &&
               (i.tipoEmbalaje || 'unidad') === (itemData.tipoEmbalaje || 'unidad') &&
               (i.cantidadEmbalaje || 1) === (itemData.cantidadEmbalaje || 1)
        );
        itemsParaGuardar = ya ? catalogoItems : [itemData, ...catalogoItems];
      }
      toast.info(`Se incluyó automáticamente: ${prodActual.nombre}`);
    }

    setGuardando(true);
    try {
      await onSubmit(formData, itemsParaGuardar, uidsQuitados);
      limpiarBorrador();
      onClose();
    } catch (err) {
      // VALIDATION_BLOCK: el toast ya fue mostrado desde Proveedores.tsx — solo cerramos
      // el spinner y mantenemos el formulario abierto con todos los datos intactos
      if (err instanceof Error && err.message === 'VALIDATION_BLOCK') {
        setGuardando(false);
        return;
      }
      console.error(err);
      toast.error('Error al guardar el proveedor');
    } finally {
      setGuardando(false);
    }
  };

  const addProductoCatalogo = () => {
    if (!prodActual.nombre.trim()) { toast.error('Nombre de producto requerido'); return; }
    if (prodActual.precioCosto <= 0) { toast.error('Costo debe ser mayor a 0'); return; }
    if (!prodActual.categoria) { toast.error('Selecciona una categoría para el producto'); return; }

    const itemData: ProductoCatalogo = {
      ...prodActual,
      uid: editingUid || generateUUID(),
      precioCosto: Math.round((prodActual.precioCosto || 0) / 100) * 100,
      costoUnitario: Math.round(costUnit),
      precioVenta: redondearPrecio(sellPrice),
      precioVentaPack: redondearPrecio(sellPrice * (prodActual.cantidadEmbalaje || 1)),
      stockRecibido: prodActual.stockRecibido
    };

    if (editingUid) {
      setCatalogoItems(prev => prev.map(item => item.uid === editingUid ? itemData : item));
      toast.success('Producto actualizado en el catálogo');
    } else {
      // Prevenir duplicados EXACtOS: mismo producto Y misma especificación de empaque
      const nombreNorm = itemData.nombre.trim().toLowerCase();
      setCatalogoItems(prev => {
        const mismoEmpaque = (i: ProductoCatalogo) => 
          (i.tipoEmbalaje || 'unidad') === (itemData.tipoEmbalaje || 'unidad') && 
          (i.cantidadEmbalaje || 1) === (itemData.cantidadEmbalaje || 1);

        const duplicadoPorId = itemData.productoId
          ? prev.find(i => i.productoId === itemData.productoId && mismoEmpaque(i))
          : null;
        const duplicadoPorNombre = prev.find(
          i => i.nombre.trim().toLowerCase() === nombreNorm && mismoEmpaque(i)
        );
        const existente = duplicadoPorId || duplicadoPorNombre;
        if (existente) {
          // Reemplazar el existente exacto en vez de agregar uno nuevo
          toast.success('Precio actualizado en el catálogo (ya existía esta presentación)');
          return prev.map(i => i.uid === existente.uid ? { ...itemData, uid: existente.uid } : i);
        }
        toast.success('Producto añadido al catálogo');
        return [itemData, ...prev];
      });
    }
    setProdActual(PROD_INIT);
    setEditingUid(null);
    setBuscarProd('');
  };

  // ── MOTOR DE RECONOCIMIENTO DE VOZ (MODO DIOS ULTRA) ──
  const toggleVoiceRecognition = () => {
    if (isListeningRef.current && recognitionRef.current) {
       isListeningRef.current = false;
       try { recognitionRef.current.stop(); } catch(e){}
       setIsListening(false);
       setVoiceFeedback('Micrófono apagado.');
       return;
    }

    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      toast.error('Tu navegador no soporta el reconocimiento de voz nativo.');
      return;
    }

    const recognition = new SpeechRecognition();
    recognition.lang = 'es-CO'; // Optimizado para acentos locales (Colombia)
    recognition.continuous = true; // Escucha continua nativa
    recognition.interimResults = true; // Procesamiento en tiempo real
    recognition.maxAlternatives = 1;
    recognitionRef.current = recognition;

    isListeningRef.current = true;
    setIsListening(true);
    setVoiceFeedback('Escuchando (Modo Dios)...');
    toast.info('🎙️ Asistente activado.');

    recognition.onresult = (event: any) => {
      let finalTranscript = '';
      let interimTranscript = '';

      for (let i = event.resultIndex; i < event.results.length; ++i) {
        if (event.results[i].isFinal) {
          finalTranscript += event.results[i][0].transcript;
        } else {
          interimTranscript += event.results[i][0].transcript;
        }
      }

      const currentText = (finalTranscript || interimTranscript).toLowerCase().trim();
      if (currentText) {
         setVoiceFeedback(`💬 "${currentText}"`);
         parseVoiceCommand(currentText);
      }
    };

    recognition.onerror = (event: any) => {
      if (event.error === 'no-speech') {
         // ignorar
      } else if (event.error === 'network') {
         isListeningRef.current = false;
         setIsListening(false);
         setVoiceFeedback('Error de red (Bloqueo de navegador).');
         toast.error(
            'El navegador bloqueó la conexión de voz. Si usas Brave o tienes bloqueadores de anuncios, desactívalos. O revisa que Windows permita usar el micrófono.', 
            { duration: 8000 }
         );
      } else {
         console.error('Voz Error:', event.error);
         if (event.error === 'not-allowed' || event.error === 'audio-capture') {
            isListeningRef.current = false;
            setIsListening(false);
            setVoiceFeedback('Micrófono bloqueado.');
            toast.error('Permiso denegado. Dale acceso al micrófono en la barra de direcciones 🔒.', { duration: 6000 });
         }
      }
    };

    recognition.onend = () => {
      if (isListeningRef.current) {
         // Auto-reinicio suave si se cortó por la API nativa (Chrome la corta a los 60s)
         setTimeout(() => {
            if (isListeningRef.current && recognitionRef.current) {
               try { recognitionRef.current.start(); } catch(e) { }
            }
         }, 500);
      } else {
         setIsListening(false);
         // No sobreescribir el feedback de error si acabamos de lanzar un error
      }
    };

    try {
      recognition.start();
    } catch (e) {
      console.error('Error al iniciar', e);
    }
  };

  const limpiarNombreProducto = (nombreRaw: string) => {
    let limpio = nombreRaw.trim().toLowerCase();
    // Expresión regular para quitar frases de relleno (stop words) al inicio
    const stopwordsRegex = /^(?:el nombre del producto es|el producto es|es un|es una|es|que se llama|llamado|llamada|de)\s+/gi;
    limpio = limpio.replace(stopwordsRegex, '');
    limpio = limpio.replace(/^[,.:;!?'"]+/, '').trim();
    return limpio.replace(/\b\w/g, l => l.toUpperCase()); // Capitalizar cada palabra
  };

  const parseVoiceCommand = (text: string) => {
    const rawText = text.toLowerCase();
    if ((window as any).isAddingVoiceCommand) return;

    const cleanText = rawText
                          .replace(/uno/g, '1').replace(/dos/g, '2').replace(/tres/g, '3')
                          .replace(/cuatro/g, '4').replace(/cinco/g, '5')
                          .replace(/mil/g, '000').replace(/cincuenta/g, '50')
                          .replace(/cien/g, '100');
                          
    let shouldAdd = false;
    let nombreDetectado = '';

    if (cleanText.match(/(?:añade|agrega|guarda|registrar|guardar)/i)) {
      shouldAdd = true;
    }

    setProdActual((prev) => {
      let newProd = { ...prev };

      // 1. Comando Nombre (Mejorado NLP)
      const matchProd = cleanText.match(/(?:nombre del producto|escrib[ea] el nombre del producto|escrib[ea] en producto|escrib[ea]|producto|insumo|el producto es)[:\s]+([a-zA-ZáéíóúÁÉÍÓÚñÑ0-9\s]+?)(?=\s+(?:en categor[ií]a|categor[ií]a|unidad|empaque|pack|tarro|bulto|caja|bolsa|cantidad|uso|destino|valor|precio|costo|añade|agrega|guarda|registrar)|$)/i);
      if (matchProd && matchProd[1]) {
        let nombreProcesado = limpiarNombreProducto(matchProd[1]);
        const isStopWord = ['Harinas', 'Lacteos', 'Grasas'].includes(nombreProcesado);
        if (nombreProcesado.length > 1 && !isStopWord) {
           newProd.nombre = nombreProcesado;
           nombreDetectado = newProd.nombre;
        }
      }

      // 2. Comando Categoría (Búsqueda difusa)
      const matchCat = cleanText.match(/(?:selecciona en categor[ií]a|categor[ií]a|en categor[ií]a)[:\s]+([a-zA-ZáéíóúÁÉÍÓÚñÑ\s]+?)(?=\s+(?:nombre|producto|escribe|unidad|empaque|pack|tarro|bulto|caja|bolsa|cantidad|uso|destino|valor|precio|costo|añade|agrega|guarda)|$)/i);
      if (matchCat && matchCat[1]) {
         const catDictada = matchCat[1].trim().toLowerCase();
         // Buscar primera coincidencia parcial en la lista unificada
         const catMatch = [...CATS_INSUMO, ...CATS_VENTA].find(c => c.toLowerCase().includes(catDictada) || catDictada.includes(c.toLowerCase()));
         if (catMatch) newProd.categoria = catMatch;
      }

      // 3. Comando Empaque
      const empaquesPosibles = EMBALAJES.map(e => e.value);
      for (const emp of empaquesPosibles) {
         if (cleanText.match(new RegExp(`(?:unidad pack|unidad|pack|empaque|selecciona)[:\\s]+${emp}`, 'i')) || cleanText.includes(emp)) {
           newProd.tipoEmbalaje = emp;
           break;
         }
      }

      // 4. Comando Cantidad (arreglado para "unidad 1", "unidad pack 2")
      const matchCant = cleanText.match(/(?:cantidad|pon|con|unidad pack|unidad|paquete|pack)[:\s]+(\d+)/i);
      if (matchCant && matchCant[1]) {
        newProd.cantidadEmbalaje = parseInt(matchCant[1], 10);
      }

      // 5. Comando Destino / Uso
      if (cleanText.match(/(?:uso destino|destino|uso|d[eé]jalo en|c[áa]mbialo a)[:\s]+insumo/i) || cleanText.includes('insumo') || cleanText.includes('juez sumo') || cleanText.includes('sumo')) newProd.destino = 'insumo';
      if (cleanText.match(/(?:uso destino|destino|uso|d[eé]jalo en|c[áa]mbialo a)[:\s]+venta/i) || cleanText.includes('venta') || cleanText.match(/productos? para ver/i)) newProd.destino = 'venta';

      // 6. Comando Precio / Costo (Tomar siempre el último número dictado o re-escrito)
      const regexValor = /(?:valor paca|costo|valor|precio)(?:.*?)(?:es\s+|de\s+|a\s+|en\s+)?(\d+[\d\.]*)/gi;
      let matchValor;
      let ultimoValorStr = null;
      while ((matchValor = regexValor.exec(cleanText)) !== null) {
          ultimoValorStr = matchValor[1];
      }
      
      // Intentar forzar valor si se dice un número alto y no había otra cosa (ej "56000")
      if (!ultimoValorStr) {
         const matchSuelto = cleanText.match(/(?:corrige|corregir|pon|a)\s+(\d{3,}[\d\.]*)/i);
         if (matchSuelto && matchSuelto[1]) ultimoValorStr = matchSuelto[1];
      }

      if (ultimoValorStr) {
        const valNum = parseInt(ultimoValorStr.replace(/\./g, ''), 10);
        if (!isNaN(valNum) && valNum > 0) newProd.precioCosto = valNum;
      }

      return newProd;
    });

    if (nombreDetectado) {
       setTimeout(() => setBuscarProd(nombreDetectado), 50);
    }

    if (shouldAdd) {
       // Bloquear comandos adicionales por 3 segundos para evitar multiclics
       (window as any).isAddingVoiceCommand = true;
       toast.success('🎙️ Orden de añadir detectada');
       setTimeout(() => {
          document.getElementById('btn-add-catalogo')?.click();
          // Limpiar el micrófono internamente reiniciándolo
          if (recognitionRef.current && isListeningRef.current) {
             try { recognitionRef.current.stop(); } catch(e){}
             setTimeout(() => {
                 if (isListeningRef.current) {
                    try { recognitionRef.current.start(); } catch(e){}
                 }
             }, 800);
          }
          (window as any).isAddingVoiceCommand = false;
       }, 800);
    }
  };

  // --- AGENTE FORENSE v3.0 — Identificación campo por campo ---
  const handleCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setFotoCapturada(URL.createObjectURL(file));
    setIsAnalizando(true);
    setOcrProgress(0);
    setOcrResult(null);

    toast.promise(
      analizarFacturaForense(file, (pct) => setOcrProgress(pct)),
      {
        loading: (
          <div className="flex flex-col gap-1">
            <span className="font-black text-xs uppercase tracking-widest text-indigo-600 flex items-center gap-2">
              <Activity className="w-3 h-3 animate-pulse" />
              Agente Forense — Analizando factura...
            </span>
            <span className="text-[10px] text-slate-500">Identificando tipo · Mapeando campos · {ocrProgress}%</span>
          </div>
        ),
        success: (resultado) => {
          setIsAnalizando(false);

          if (resultado.errores.length > 0 && resultado.productos.length === 0) {
            return resultado.errores[0];
          }

          // ── PASO 1: Datos del proveedor campo por campo ──
          const prov = resultado.proveedor;
          if (prov.razonSocial && !formData.nombre) {
            setFormData(prev => ({
              ...prev,
              nombre:    prov.razonSocial || prev.nombre,
              rubro:     prov.rubro       || prev.rubro,
              contacto:  prov.asesor      || prev.contacto,
              telefono:  prov.telefono    || prev.telefono,
              email:     prov.email       || prev.email,
              direccion: prov.direccion   || prev.direccion,
              notas:     prov.nit ? `NIT: ${prov.nit}\n${prev.notas}` : prev.notas,
            }));
          }

          // ── PASO 2: Agregar TODOS los productos detectados al catálogo ──
          if (resultado.productos.length > 0) {
            const nuevosItems: ProductoCatalogo[] = resultado.productos.map(p => {
              const catSug = sugerirCategoria(p.nombre);
              const cantEmb = p.cantidadEmbalaje || 1;
              const margenOCR = 30;
              const costoUnit = Math.round(p.precioCosto / cantEmb / 100) * 100;
              const precioVentaUnit = Math.round(costoUnit * (1 + margenOCR / 100) / 100) * 100;
              return {
                uid: generateUUID(),
                productoId: '',
                nombre: p.nombre,
                // Solo se usa la sugerencia si esa categoría ya existe en la lista del usuario
                categoria: catSug !== 'General' && [...CATS_INSUMO, ...CATS_VENTA].includes(catSug) ? catSug : '',
                precioCosto: p.precioCosto,
                margenVenta: margenOCR,
                cantidadEmbalaje: cantEmb,
                tipoEmbalaje: 'unidad' as const,
                destino: p.destino,
                notas: p.notasExtra || `Factura (${resultado.tipoFactura}) · Confianza: ${p.confianza}%`,
                costoUnitario: costoUnit,
                precioVenta: precioVentaUnit,
                precioVentaPack: Math.round(p.precioCosto * (1 + margenOCR / 100)),
                stockRecibido: p.cantidadRecibida || 0,
              };
            });

            setCatalogoItems(prev => [...nuevosItems, ...prev]);
            return `Forense completado: ${nuevosItems.length} producto(s) agregado(s) al catálogo (${resultado.tipoFactura})`;
          }

          return `Proveedor identificado. Sin productos detectados — verifica la imagen.`;
        },
        error: () => {
          setIsAnalizando(false);
          return 'Error en el agente forense. Intenta con imagen más nítida.';
        },
      }
    );
  };

  const handleEditItem = (item: ProductoCatalogo) => {
    // Verificar si la categoría existe en la lista del destino declarado
    const listaDestino = item.destino === 'venta' ? CATS_VENTA : CATS_INSUMO;
    const listaOpuesta = item.destino === 'venta' ? CATS_INSUMO : CATS_VENTA;
    const catNorm = (item.categoria || '').toLowerCase().trim();

    const enListaDestino = listaDestino.find(c => c === item.categoria || c.toLowerCase().trim() === catNorm);
    const enListaOpuesta = !enListaDestino && listaOpuesta.find(c => c === item.categoria || c.toLowerCase().trim() === catNorm);

    // Si la categoría está en la lista OPUESTA al destino declarado, corregir el destino
    const destinoCorregido: 'venta' | 'insumo' = enListaOpuesta
      ? (item.destino === 'venta' ? 'insumo' : 'venta')
      : item.destino;

    const categoriaValida = enListaDestino || enListaOpuesta
      ? item.categoria
      : (destinoCorregido === 'venta' ? CATS_VENTA[0] : CATS_INSUMO[0]);

    setProdActual({ ...item, destino: destinoCorregido, categoria: categoriaValida || '' });
    setBuscarProd(item.nombre);
    setEditingUid(item.uid);
    toast.info(`Editando: ${item.nombre}`);
  };

  // Abrir de una vez el producto pedido (una sola vez por apertura)
  const uidAbierto = useRef<string | null>(null);
  const campoNombreProd = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!isOpen) { uidAbierto.current = null; return; }
    if (!editarUid || uidAbierto.current === editarUid) return;
    const item = catalogoItems.find(i => i.uid === editarUid);
    if (!item) return;
    uidAbierto.current = editarUid;
    handleEditItem(item);
    // El editor del producto queda bien abajo: llevarlo a la vista
    setTimeout(() => campoNombreProd.current?.scrollIntoView({ block: 'center' }), 300);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, editarUid, catalogoItems]);

  const cancelEdit = () => {
    setProdActual(PROD_INIT);
    setEditingUid(null);
    setBuscarProd('');
    setIsCategoriaIA(false);
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent 
        showCloseButton={false}
        className="w-[98vw] max-w-7xl max-h-[95vh] overflow-y-auto overflow-x-hidden rounded-[2.5rem] p-0 border border-slate-200 dark:border-slate-800 shadow-2xl bg-white dark:bg-slate-950 scrollbar-hide resize-x"
        style={{ minWidth: '340px' }}
      >
        
        {/* ── HEADER PREMIUM ── */}
        <div className="p-4 sm:p-6 md:p-8 text-white relative bg-gradient-to-br from-indigo-600 via-blue-600 to-blue-700">
          <div className="flex items-center gap-4">
             <div className="p-3.5 bg-white/20 rounded-[1.5rem] backdrop-blur-md border border-white/10 shadow-lg animate-ag-float">
                {editingProveedor ? <Edit2 className="w-7 h-7" /> : <Building2 className="w-7 h-7" />}
             </div>
             <div>
                <DialogTitle className="text-3xl font-black uppercase tracking-tighter leading-none">
                  {editingProveedor ? 'Actualizar Perfil' : 'Registro de Aliado'}
                </DialogTitle>
                <DialogDescription className="text-white/70 font-bold uppercase tracking-[0.2em] mt-1.5 text-[10px] flex items-center gap-2">
                  <ShieldCheck className="w-3 h-3 text-blue-200" />
                  Ecosistema Logístico · Dulce Placer v5.1
                </DialogDescription>
             </div>
          </div>
          <Button 
            variant="ghost" size="icon" type="button" 
            className="absolute right-6 top-6 text-white/50 hover:text-white hover:bg-white/20 rounded-2xl transition-all" 
            onClick={onClose}
          >
             <X className="w-6 h-6" />
          </Button>
        </div>

        <form onSubmit={handleSave} className="p-4 sm:p-6 md:p-8 space-y-6 md:space-y-8">

            {/* ── BANNER BORRADOR GUARDADO ── */}
            {hayBorrador && (
              <div className="flex flex-wrap items-center justify-between gap-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-2xl px-4 py-3 animate-ag-fade-in">
                <div className="flex items-center gap-3 min-w-0">
                  <History className="w-5 h-5 text-amber-600 shrink-0" />
                  <div className="min-w-0">
                    <p className="text-xs font-black uppercase tracking-widest text-amber-700 dark:text-amber-400">Borrador guardado</p>
                    <p className="text-[11px] text-amber-600 dark:text-amber-500 truncate">Tenías trabajo sin guardar. ¿Deseas recuperarlo?</p>
                  </div>
                </div>
                <div className="flex gap-2 shrink-0">
                  <Button type="button" onClick={restaurarBorrador}
                    className="h-9 px-4 bg-amber-500 hover:bg-amber-600 text-white rounded-xl text-[10px] font-black uppercase tracking-widest">
                    Restaurar
                  </Button>
                  <Button type="button" onClick={descartarBorrador} variant="ghost"
                    className="h-9 px-3 text-amber-600 hover:bg-amber-100 dark:hover:bg-amber-900/30 rounded-xl text-[10px] font-black uppercase tracking-widest">
                    Descartar
                  </Button>
                </div>
              </div>
            )}

            {/* ── SECCIÓN 1: IDENTIDAD ── */}
            <div className="space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/60 pb-4">
                    <div className="flex items-center gap-2.5">
                        <div className="w-1.5 h-6 bg-blue-500 rounded-full" />
                        <span className="text-xs font-black uppercase tracking-widest text-slate-500">Identidad Corporativa</span>
                    </div>
                    
                    <button
                        type="button"
                        className={cn(
                          "cursor-pointer flex items-center gap-2 transition-all p-2 pr-4 rounded-2xl border-2",
                          formData.activo 
                            ? "bg-emerald-50 border-emerald-200 dark:bg-emerald-950/20 dark:border-emerald-900/40 text-emerald-700 dark:text-emerald-400 shadow-sm shadow-emerald-500/10" 
                            : "bg-slate-50 border-slate-200 dark:bg-slate-900 dark:border-slate-800 text-slate-500 shadow-sm"
                        )}
                        onClick={() => setFormData({ ...formData, activo: !formData.activo })}
                    >
                         <div className={cn(
                           "flex items-center justify-center w-8 h-8 rounded-xl text-white shadow-md transition-all",
                           formData.activo ? "bg-emerald-500 rotate-0" : "bg-slate-300 dark:bg-slate-700 -rotate-90"
                         )}>
                            {formData.activo ? <CheckCircle2 className="w-5 h-5" /> : <X className="w-5 h-5" />}
                         </div>
                         <span className="text-[10px] font-black uppercase tracking-wider">
                           {formData.activo ? 'Activo' : 'Suspendido'}
                         </span>
                    </button>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-12 gap-4 md:gap-6">
                    {/* Nombre */}
                    <div className="space-y-2 md:col-span-8">
                         <Label className="text-[11px] font-black uppercase tracking-widest text-slate-400 ml-1">Razón Social <span className="text-rose-500">*</span></Label>
                         <div className="relative group">
                            <Building2 className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-blue-500 transition-colors" />
                            <Input 
                                autoFocus required 
                                value={formData.nombre} 
                                onChange={e => setFormData({ ...formData, nombre: e.target.value })} 
                                className="h-14 pl-12 bg-slate-50/50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 text-lg font-black rounded-2xl shadow-sm focus:ring-4 focus:ring-blue-500/10 focus:border-blue-500 transition-all" 
                                placeholder="Nombre comercial de la empresa..." 
                            />
                         </div>
                    </div>
                    
                    {/* Rubro */}
                    <div className="space-y-2 md:col-span-4">
                        <Label className="text-[11px] font-black uppercase tracking-widest text-slate-400 ml-1">Rubro</Label>
                        <Select value={formData.rubro} onValueChange={v => setFormData({ ...formData, rubro: v })}>
                            <SelectTrigger className="h-14 rounded-2xl bg-slate-50/50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 text-sm font-bold shadow-sm focus:ring-4 focus:ring-blue-500/10">
                               <SelectValue placeholder="Categoría..." />
                            </SelectTrigger>
                            <SelectContent className="rounded-2xl border-slate-200 dark:border-slate-800 p-2">
                               {RUBROS.map(r => (
                                 <SelectItem key={r} value={r} className="rounded-xl font-bold py-3 px-4 focus:bg-blue-50 dark:focus:bg-blue-900/20">{r}</SelectItem>
                               ))}
                            </SelectContent>
                        </Select>
                    </div>

                    {/* Calificación */}
                    <div className="space-y-2 md:col-span-4">
                        <Label className="text-[11px] font-black uppercase tracking-widest text-slate-400 ml-1">Clasificación de Calidad</Label>
                        <div className="flex h-14 items-center justify-around bg-slate-50/50 dark:bg-slate-900/50 rounded-2xl border-2 border-slate-100 dark:border-slate-800 px-6 shadow-inner">
                           {[1,2,3,4,5].map(s => (
                             <button key={s} type="button" onClick={() => setFormData({ ...formData, calificacion: s })} className="hover:scale-125 transition-transform duration-200">
                               <Star className={cn('w-6 h-6 transition-all', s <= formData.calificacion ? 'fill-amber-400 text-amber-400 drop-shadow-[0_0_8px_rgba(251,191,36,0.5)]' : 'text-slate-200 dark:text-slate-800')} />
                             </button>
                           ))}
                        </div>
                    </div>

                    {/* Logo URL */}
                    <div className="space-y-2 md:col-span-8">
                        <Label className="text-[11px] font-black uppercase tracking-widest text-slate-400 ml-1">Identidad Visual (URL Logo)</Label>
                        <div className="flex gap-4">
                          <div className="relative flex-1 group">
                             <ImageIcon className="absolute left-4 top-1/2 -translate-y-1/2 w-5 h-5 text-slate-400 group-focus-within:text-violet-500 transition-colors" />
                             <Input 
                                value={formData.imagen} 
                                onChange={e => setFormData({ ...formData, imagen: e.target.value })} 
                                placeholder="https://logo-empresa.png" 
                                className="h-14 pl-12 rounded-2xl bg-slate-50/50 dark:bg-slate-900/50 border-slate-200 dark:border-slate-800 font-mono text-[10px] focus:ring-4 focus:ring-violet-500/10" 
                             />
                          </div>
                          <div className={cn(
                            "w-14 h-14 rounded-2xl overflow-hidden shadow-lg shrink-0 border-2 bg-slate-100 dark:bg-slate-900 flex items-center justify-center transition-all", 
                            formData.imagen ? "border-blue-400 scale-105" : "border-slate-200 border-dashed dark:border-slate-800"
                          )}>
                             {formData.imagen ? (
                               <img src={formData.imagen} alt="logo" className="w-full h-full object-cover" onError={(e) => (e.currentTarget.style.display = 'none')} />
                             ) : (
                               <Info className="w-6 h-6 text-slate-300" />
                             )}
                          </div>
                        </div>
                    </div>
                </div>
            </div>

            {/* ── SECCIÓN 2: LOGÍSTICA ── */}
            <div className="p-4 sm:p-6 md:p-8 rounded-[2rem] bg-slate-50/50 dark:bg-slate-900/30 border border-slate-100 dark:border-slate-800/60 space-y-6">
                <div className="flex items-center gap-3 border-b border-slate-200/50 dark:border-slate-800/50 pb-4">
                    <div className="p-2 bg-blue-100 dark:bg-blue-900/30 rounded-xl">
                       <Truck className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                    </div>
                    <span className="text-xs font-black uppercase tracking-widest text-slate-600 dark:text-slate-300">Detalles de Enlace y Logística</span>
                </div>
                
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                    <div className="space-y-2">
                         <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Asesor Designado</Label>
                         <div className="relative group">
                            <UserCheck className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-blue-500 transition-colors" />
                            <Input value={formData.contacto} onChange={e => setFormData({ ...formData, contacto: e.target.value })} className="h-12 pl-11 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl text-sm font-bold focus:ring-4 focus:ring-blue-500/10" placeholder="Nombre del contacto..." />
                         </div>
                    </div>
                    <div className="space-y-2">
                         <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Línea de Pedidos (WhatsApp)</Label>
                         <div className="relative group">
                            <Phone className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-emerald-500 transition-colors" />
                            <Input value={formData.telefono} onChange={e => setFormData({ ...formData, telefono: e.target.value })} className="h-12 pl-11 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl font-black text-emerald-600 dark:text-emerald-400 focus:ring-4 focus:ring-emerald-500/10" placeholder="+57 --- --- ----" />
                         </div>
                    </div>
                    <div className="space-y-2 md:col-span-2">
                         <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Correo Electrónico Corporativo</Label>
                         <div className="relative group">
                            <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-rose-500 transition-colors" />
                            <Input type="email" value={formData.email} onChange={e => setFormData({ ...formData, email: e.target.value })} className="h-12 pl-11 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl text-sm font-bold focus:ring-4 focus:ring-rose-500/10" placeholder="empresa@ejemplo.com" />
                         </div>
                    </div>
                    <div className="space-y-2">
                         <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">📍 Ubicación (Pueblo / Ciudad)</Label>
                         <div className="relative group">
                            <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-emerald-500 transition-colors" />
                            <Input value={formData.ubicacion} onChange={e => setFormData({ ...formData, ubicacion: e.target.value })} className="h-12 pl-11 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl text-sm font-bold focus:ring-4 focus:ring-emerald-500/10" placeholder="Ej: Sincelejo, Corozal, San Juan de Betulia..." />
                         </div>
                    </div>
                    <div className="space-y-2">
                         <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Dirección de Suministro</Label>
                         <div className="relative group">
                            <MapPin className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-slate-400 group-focus-within:text-indigo-500 transition-colors" />
                            <Input value={formData.direccion} onChange={e => setFormData({ ...formData, direccion: e.target.value })} className="h-12 pl-11 bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 rounded-xl text-sm font-bold focus:ring-4 focus:ring-indigo-500/10" placeholder="Sede principal o bodega..." />
                         </div>
                    </div>
                    <div className="space-y-2 md:col-span-2">
                         <Label className="text-[10px] font-black uppercase tracking-widest text-slate-400 ml-1">Notas y Condiciones Comerciales</Label>
                         <div className="relative group">
                             <FileText className="absolute left-4 top-4 w-4 h-4 text-slate-400 group-focus-within:text-amber-500 transition-colors" />
                             <Textarea value={formData.notas} onChange={e => setFormData({ ...formData, notas: e.target.value })} rows={2} className="pl-11 rounded-2xl bg-white dark:bg-slate-950 border-slate-200 dark:border-slate-800 resize-none text-sm font-medium focus:ring-4 focus:ring-amber-500/10 min-h-[5rem] py-4" placeholder="Ej: Pedido mínimo 50k, crédito 15 días, entregas lunes y jueves..." />
                         </div>
                    </div>
                </div>
            </div>

            {/* ── SECCIÓN 3: CATÁLOGO DE PRODUCTOS / INSUMOS ── */}
            <div className="space-y-6 relative overflow-visible">
                {/* IA FORENSIC SCANNER OVERLAY (Volt & Pixel) */}
                {isAnalizando && (
                  <div className="absolute inset-0 z-[200] rounded-[2rem] bg-slate-950/80 backdrop-blur-xl flex flex-col items-center justify-center p-12 text-center animate-ag-fade-in border-4 border border-indigo-500/30 overflow-hidden shadow-[0_0_100px_rgba(79,70,229,0.2)]">
                      {/* Scanning Beam Animation */}
                      <div className="absolute top-0 left-0 w-full h-[2px] bg-gradient-to-r from-transparent via-cyan-400 to-transparent shadow-[0_0_20px_rgba(34,211,238,0.8)] animate-[scan-beam_2s_ease-in-out_infinite] z-10" />
                      
                      {/* Matrix Grid Surface (Simulation) */}
                      <div className="absolute inset-0 opacity-10 bg-[radial-gradient(#4f46e5_1px,transparent_1px)] [background-size:20px_20px]" />

                      <div className="relative mb-8 scale-150">
                          <Cpu className="w-16 h-16 text-cyan-400 animate-ag-float" />
                          <div className="absolute inset-0 flex items-center justify-center">
                              <Activity className="w-6 h-6 text-indigo-500 animate-pulse" />
                          </div>
                          {/* Satellite Data Nodes */}
                          <div className="absolute -top-4 -right-4 w-4 h-4 bg-emerald-500 rounded-full animate-ping opacity-75" />
                          <div className="absolute -bottom-4 -left-4 w-3 h-3 bg-amber-500 rounded-full animate-ping opacity-50 delay-700" />
                      </div>
                      
                      <div className="space-y-4 w-full max-w-xs z-20">
                          <div className="flex justify-between items-end mb-1">
                              <span className="text-[10px] font-black uppercase tracking-[0.3em] text-cyan-400 flex items-center gap-2">
                                <Fingerprint className="w-3 h-3" />
                                Mapeo Forense
                              </span>
                              <span className="text-xl font-black text-white tabular-nums">{ocrProgress}%</span>
                          </div>
                          <Progress value={ocrProgress} className="h-2 bg-slate-800" />
                          
                          <div className="grid grid-cols-2 gap-2 mt-4">
                              <div className="bg-slate-900/50 border border-slate-800 p-2 rounded-xl flex items-center gap-2">
                                  <Layers className="w-4 h-4 text-indigo-400 h-3 w-3" />
                                  <div className="flex flex-col text-left">
                                      <span className="text-[8px] font-black text-slate-500">OCR CORE</span>
                                      <span className="text-[10px] font-bold text-slate-300">Tesseract Engine</span>
                                  </div>
                              </div>
                              <div className="bg-slate-900/50 border border-slate-800 p-2 rounded-xl flex items-center gap-2">
                                  <Database className="w-4 h-4 text-emerald-400 h-3 w-3" />
                                  <div className="flex flex-col text-left">
                                      <span className="text-[8px] font-black text-slate-500">ESTRUCTURA</span>
                                      <span className="text-[10px] font-bold text-slate-300">Analizando...</span>
                                  </div>
                              </div>
                          </div>

                          <p className="text-slate-400 text-[10px] font-bold uppercase tracking-[0.2em] pt-4 animate-pulse">
                            Buscando descriptores y precios unitarios...
                          </p>
                      </div>
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/60 pb-4">
                    <div className="flex flex-wrap items-center gap-3">
                      <div className="flex items-center gap-2.5">
                          <div className="w-1.5 h-6 bg-indigo-500 rounded-full" />
                          <span className="text-xs font-black uppercase tracking-widest text-slate-500">Catálogo de Productos</span>
                      </div>
                      
                      <div className="flex gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          onClick={toggleVoiceRecognition}
                          className={cn(
                            "h-8 rounded-full border-dashed text-[9px] font-black uppercase tracking-widest px-3 flex items-center gap-1.5 transition-all shadow-sm",
                            isListening 
                              ? "border-rose-400 text-rose-600 bg-rose-50 dark:border-rose-800 dark:text-rose-400 dark:bg-rose-950/20 animate-pulse" 
                              : "border-indigo-300 text-indigo-600 bg-indigo-50/50 hover:bg-white dark:border-indigo-800 dark:text-indigo-400 dark:bg-indigo-950/20 dark:hover:bg-indigo-900/40"
                          )}
                        >
                          {isListening ? <MicOff className="w-3 h-3" /> : <Mic className="w-3 h-3" />}
                          {isListening ? 'Escuchando...' : 'Dictar'}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => fileInputUploadRef.current?.click()}
                          className="h-8 rounded-full border-dashed border-indigo-300 text-indigo-600 dark:border-indigo-800 dark:text-indigo-400 bg-indigo-50/50 dark:bg-indigo-950/20 hover:bg-white dark:hover:bg-indigo-900/40 text-[9px] font-black uppercase tracking-widest px-3 flex items-center gap-1.5 transition-all"
                        >
                          <ImageIcon className="w-3 h-3" />
                          Subir
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => fileInputCameraRef.current?.click()}
                          className="h-8 rounded-full border-dashed border-indigo-300 text-indigo-600 dark:border-indigo-800 dark:text-indigo-400 bg-indigo-50/50 dark:bg-indigo-950/20 hover:bg-white dark:hover:bg-indigo-900/40 text-[9px] font-black uppercase tracking-widest px-3 flex items-center gap-1.5 transition-all shadow-sm"
                        >
                          <Camera className="w-3 h-3" />
                          Tomar Foto
                        </Button>
                      </div>

                      <input
                        type="file"
                        ref={fileInputUploadRef}
                        onChange={handleCapture}
                        accept="image/*"
                        className="hidden"
                      />
                      <input
                        type="file"
                        ref={fileInputCameraRef}
                        onChange={handleCapture}
                        accept="image/*"
                        capture="environment"
                        className="hidden"
                      />
                    </div>
                    <div className="flex flex-col items-end gap-1">
                      <Badge variant="outline" className="rounded-full bg-indigo-50 text-indigo-600 border-indigo-200 dark:bg-indigo-950 dark:text-indigo-400 uppercase font-black text-[9px] px-3 py-1">
                        {catalogoItems.length} Registrados
                      </Badge>
                      {problemasCatalogo.size > 0 && (
                        <span className="rounded-full bg-rose-100 text-rose-800 dark:bg-rose-500/20 dark:text-rose-200 font-black text-[10px] px-3 py-1">
                          ⚠ {problemasCatalogo.size} precios para revisar
                        </span>
                      )}
                      {voiceFeedback && (
                        <span className="text-[10px] font-bold text-slate-500 animate-ag-fade-in">{voiceFeedback}</span>
                      )}
                    </div>
                </div>
                
                <Card className="rounded-2xl md:rounded-[2rem] border-2 border-indigo-100 dark:border-indigo-900/30 bg-indigo-50/20 dark:bg-slate-900/20 shadow-none overflow-visible">
                  <CardContent className="p-6 space-y-6 overflow-visible">
                    <div className="flex flex-col gap-6">
                      
                      {/* FILA 1: IDENTIFICACIÓN */}
                      <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
                        {/* Buscador de Producto (7 Cols) */}
                        <div ref={campoNombreProd} className="md:col-span-7 space-y-2">
                          <Label className="text-[10px] font-black uppercase tracking-widest text-indigo-500 ml-1">
                            Producto / Insumo *
                            <span className="ml-2 text-[9px] font-bold normal-case text-slate-400 tracking-normal">— busca y selecciona para auto-completar todos los datos</span>
                          </Label>
                          <div className="relative group">
                            <Search className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-indigo-400 group-focus-within:text-indigo-600" />
                            <Input
                              value={buscarProd}
                              onChange={e => { 
                                setBuscarProd(e.target.value); 
                                // 🛡️ 2026-11-23: al editar una fila que ya estaba, cambiarle el nombre es RENOMBRAR
                                // ese producto (no crear otro). Solo una fila nueva suelta el producto elegido.
                                setProdActual(prev => ({ ...prev, nombre: e.target.value, productoId: editingUid ? prev.productoId : '' })); 
                                setShowDropdown(true);
                                setIsCategoriaIA(false); 
                              }}
                              onFocus={() => setShowDropdown(true)}
                              placeholder="Nombre del producto..."
                              className="h-12 pl-11 rounded-xl bg-white dark:bg-slate-950 border-indigo-100 dark:border-indigo-900/40 text-sm font-bold focus:ring-4 focus:ring-indigo-500/10 text-foreground"
                            />
                            {showDropdown && filtradosBusqueda.length > 0 && (
                              <div className="absolute z-[100] w-full mt-2 bg-white dark:bg-slate-950 rounded-2xl shadow-2xl border border-slate-200 dark:border-slate-800 overflow-y-auto max-h-60 py-1 scrollbar-thin scrollbar-thumb-slate-300">
                                {filtradosBusqueda.map(p => {
                                  const pCostoBase = (p as any).costoBase as number || 0;
                                  const pDestino: 'insumo' | 'venta' = p.tipo === 'ingrediente' ? 'insumo' : 'venta';
                                  return (
                                    <button
                                      key={p.id} type="button"
                                      onClick={() => {
                                        setProdActual(prev => {
                                          const cantActual = prev.cantidadEmbalaje || 1;
                                          return {
                                            ...prev,
                                            productoId: p.id,
                                            nombre: p.nombre,
                                            categoria: p.categoria,
                                            margenVenta: p.margenUtilidad || 30,
                                            destino: pDestino,
                                            // Pre-cargar precio de costo desde costoBase si está disponible
                                            ...(pCostoBase > 0 && {
                                              precioCosto: Math.round(pCostoBase * cantActual / 100) * 100,
                                            }),
                                          };
                                        });
                                        setBuscarProd(p.nombre);
                                        setShowDropdown(false);
                                        setIsCategoriaIA(false);
                                      }}
                                      className="w-full px-4 py-2.5 flex items-center justify-between hover:bg-blue-50 dark:hover:bg-blue-900/20 text-left transition-colors border-b border-slate-50 dark:border-slate-800/50 last:border-0"
                                    >
                                      <div className="min-w-0 flex-1">
                                        <p className="text-xs font-black text-slate-800 dark:text-white uppercase truncate">{p.nombre}</p>
                                        <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                                          <p className="text-[9px] text-slate-400 font-bold uppercase tracking-widest">{p.categoria}</p>
                                          <span className={`text-[9px] font-black px-1.5 py-0.5 rounded-full ${pDestino === 'insumo' ? 'bg-amber-100 text-amber-600' : 'bg-emerald-100 text-emerald-600'}`}>
                                            {pDestino === 'insumo' ? '🏭 Insumo' : '🛒 Venta'}
                                          </span>
                                          {pCostoBase > 0 && (
                                            <span className="text-[9px] font-black text-indigo-500">~{formatCurrency(pCostoBase)}/u</span>
                                          )}
                                        </div>
                                      </div>
                                      <Badge className="bg-indigo-100 text-indigo-700 dark:bg-indigo-900/50 dark:text-indigo-300 font-black text-[9px] uppercase shrink-0 ml-2">Usar</Badge>
                                    </button>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        </div>

                        {/* Categoría (5 Cols) */}
                        <div className="md:col-span-5 space-y-2 relative">
                          <Label className="text-[10px] font-black uppercase tracking-widest text-indigo-500 ml-1 flex items-center gap-1">
                            Categoría
                            {isCategoriaIA && <Badge className="bg-cyan-100 text-cyan-700 py-0 px-1 text-[7px] border-cyan-200 animate-pulse">AUTO-IA</Badge>}
                          </Label>
                          <Select
                            key={`cat-select-${prodActual.destino}`}
                            value={prodActual.categoria || undefined}
                            onValueChange={v => {
                              setProdActual(prev => ({ ...prev, categoria: v }));
                              setIsCategoriaIA(false);
                            }}
                          >
                            <SelectTrigger className={cn(
                              "h-12 rounded-xl bg-white dark:bg-slate-950 border-indigo-100 dark:border-indigo-900/40 text-[11px] font-black uppercase tracking-tighter transition-all",
                              isCategoriaIA && "ring-4 ring-cyan-500/20 border-cyan-500 shadow-[0_0_15px_rgba(34,211,238,0.2)]"
                            )}>
                               <SelectValue placeholder="Seleccionar..." />
                            </SelectTrigger>
                            <SelectContent className="rounded-xl border-slate-200 dark:border-slate-800 p-1">
                               {/* Si la categoría guardada no está en la lista, mostrarla primero con aviso */}
                               {prodActual.categoria && !(prodActual.destino === 'venta' ? CATS_VENTA : CATS_INSUMO).includes(prodActual.categoria) && (
                                 <SelectItem key="__huerfana__" value={prodActual.categoria} className="rounded-lg font-black uppercase text-[10px] tracking-tight text-amber-600">
                                   ⚠️ {prodActual.categoria} (cambiar)
                                 </SelectItem>
                               )}
                               {(prodActual.destino === 'venta'
                                 ? CATS_VENTA
                                 : CATS_INSUMO
                               ).map(c => (
                                 <SelectItem key={c} value={c} className="rounded-lg font-black uppercase text-[10px] tracking-tight">{c}</SelectItem>
                               ))}
                            </SelectContent>
                          </Select>
                        </div>
                      </div>

                      {/* FILA 2: ESPECIFICACIONES FINANCIERAS */}
                      <div className="grid grid-cols-2 md:grid-cols-12 gap-3 items-end">
                        
                        {/* Presentación (3 Cols) */}
                        <div className="md:col-span-3 space-y-2">
                          <Label className="text-[10px] font-black uppercase tracking-widest text-indigo-500 ml-1">Presentación del empaque</Label>
                          <div className="flex bg-white dark:bg-slate-950 rounded-xl border border-indigo-100 dark:border-indigo-900/40 p-1 h-12 items-center gap-1">
                            {/* Tipo empaque: Caja, Bulto, Saco... */}
                            <select
                              value={prodActual.tipoEmbalaje}
                              onChange={e => setProdActual(prev => ({ ...prev, tipoEmbalaje: e.target.value as TipoEmbalaje }))}
                              className="flex-1 min-w-0 px-1 bg-transparent text-[9px] font-black uppercase outline-none text-slate-700 dark:text-slate-300 cursor-pointer truncate"
                            >
                              {EMBALAJES.map(em => (
                                <option key={em.value} value={em.value} className="bg-white text-slate-900 font-bold p-2">
                                  {em.emoji} {em.label}
                                </option>
                              ))}
                            </select>
                            {/* Cantidad dentro del empaque */}
                            <input
                              type="number"
                              min="1"
                              value={prodActual.cantidadEmbalaje === 0 ? '' : prodActual.cantidadEmbalaje}
                              onChange={e => {
                                const val = e.target.value === '' ? 0 : parseFloat(e.target.value);
                                setProdActual(prev => ({ ...prev, cantidadEmbalaje: val }));
                              }}
                              className="w-10 h-8 rounded-lg text-center font-black bg-indigo-50 dark:bg-indigo-900/30 border-none text-indigo-600 outline-none text-[11px] hover:bg-indigo-100 transition-all focus:ring-2 focus:ring-indigo-400 shrink-0"
                              placeholder="1"
                            />
                            {/* Unidad de medida del contenido */}
                            <select
                              value={prodActual.unidadMedida || 'kg'}
                              onChange={e => setProdActual(prev => ({ ...prev, unidadMedida: e.target.value as UnidadMedida }))}
                              className="w-10 h-8 rounded-lg bg-emerald-50 dark:bg-emerald-900/30 border-none text-emerald-600 outline-none text-[9px] font-black uppercase cursor-pointer text-center shrink-0"
                              title="Unidad de medida del contenido (kg, lb, gr, L, ml, und)"
                            >
                              {UNIDADES_MEDIDA.map(u => (
                                <option key={u.value} value={u.value}>{u.label}</option>
                              ))}
                            </select>
                          </div>
                          {/* Hint dinámico */}
                          <p className="text-[9px] text-slate-400 font-bold ml-1">
                            Ej: {prodActual.tipoEmbalaje} de {prodActual.cantidadEmbalaje || 1} {prodActual.unidadMedida || 'kg'} → C.U: {formatCurrency(Math.round(costUnit))}/{getBaseUnit(prodActual.unidadMedida)}
                          </p>
                        </div>

                        {/* Uso (2 Cols) */}
                        <div className="md:col-span-2 space-y-2">
                          <Label className="text-[10px] font-black uppercase tracking-widest text-indigo-500 ml-1">Uso Destino</Label>
                          <div className="flex bg-white dark:bg-slate-950 rounded-xl border border-indigo-100 dark:border-indigo-900/40 p-1 h-12 items-center gap-1">
                            <button
                              type="button"
                              onClick={() => {
                                const newDestino = 'insumo';
                                setProdActual(prev => ({ 
                                  ...prev, 
                                  destino: newDestino,
                                  categoria: CATS_INSUMO.includes(prev.categoria) ? prev.categoria : CATS_INSUMO[0] ?? ''
                                }));
                              }}
                              className={cn(
                                "flex-1 h-full rounded-lg flex items-center justify-center transition-all",
                                prodActual.destino === 'insumo' ? "bg-amber-100 text-amber-600 shadow-sm" : "text-slate-300 hover:text-slate-400"
                              )}
                            >
                              <FlaskConical className="w-3.5 h-3.5" />
                              <span className="text-[8px] font-black ml-1 uppercase">Insumo</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setProdActual(prev => ({
                                  ...prev,
                                  destino: 'venta',
                                  categoria: CATS_VENTA.includes(prev.categoria) ? prev.categoria : CATS_VENTA[0] ?? ''
                                }));
                              }}
                              className={cn(
                                "flex-1 h-full rounded-lg flex items-center justify-center transition-all",
                                prodActual.destino === 'venta' ? "bg-emerald-100 text-emerald-600 shadow-sm" : "text-slate-300 hover:text-slate-400"
                              )}
                            >
                              <ShoppingCart className="w-3.5 h-3.5" />
                              <span className="text-[8px] font-black ml-1 uppercase">Venta</span>
                            </button>
                          </div>
                        </div>

                        {/* Valor Paca (2 Cols) */}
                        <div className="md:col-span-2 space-y-2">
                          <Label className="text-[10px] font-black uppercase tracking-widest text-indigo-500 ml-1">
                            Valor {EMBALAJES.find(e => e.value === prodActual.tipoEmbalaje)?.label || 'Paca'} *
                          </Label>
                          <div className="relative group/cost flex">
                              <CurrencyInput
                                  value={prodActual.precioCosto || 0}
                                  onChange={(val) => {
                                    setProdActual(prev => ({
                                      ...prev,
                                      precioCosto: val
                                    }));
                                  }}
                                  icon={Tag}
                                  className={cn(
                                    "h-12 rounded-xl bg-white dark:bg-slate-950 font-black text-xs transition-all w-full",
                                    "border-indigo-100 dark:border-indigo-900/40 text-blue-600 focus:ring-4 focus:ring-indigo-500/10"
                                  )}
                                  placeholder="0"
                              />
                          </div>
                        </div>

                        {/* Costo por Unidad base (2 Cols) - AHORA EDITABLE */}
                        <div className="md:col-span-2 space-y-2">
                          <Label className="text-[10px] font-black uppercase tracking-widest text-blue-500 ml-1">
                            Costo / {getBaseUnit(prodActual.unidadMedida)}
                          </Label>
                          <div className="relative group flex">
                              <CurrencyInput
                                value={costUnit > 0 ? Math.round(costUnit) : 0}
                                onChange={(val) => {
                                  // Cuando el usuario edita el costo unitario, recalculamos el precio del empaque
                                  const factor = FACTOR_UNIDAD[prodActual.unidadMedida || 'kg'] ?? 1;
                                  const qty    = Number(prodActual.cantidadEmbalaje || 1) || 1;
                                  setProdActual(prev => ({ 
                                    ...prev, 
                                    precioCosto: val * qty * factor
                                  }));
                                }}
                                className="h-12 bg-blue-50/50 dark:bg-blue-900/20 border-2 border-blue-400 dark:border-blue-500/40 rounded-xl text-blue-700 dark:text-blue-400 font-black text-xs tabular-nums focus:ring-4 focus:ring-blue-500/10 transition-all w-full"
                                placeholder="0"
                              />
                          </div>
                        </div>

                        {/* Margen (2 Cols) */}
                        <div className="md:col-span-1 space-y-2">
                          <Label className="text-[10px] font-black uppercase tracking-widest text-emerald-500 ml-1">Ganancia %</Label>
                          <div className="relative group">
                            <Zap className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-amber-400" />
                            <Input
                              type="number"
                              min={0}
                              max={500}
                              step={0.5}
                              value={Math.round((prodActual.margenVenta || 0) * 10) / 10}
                              onChange={(e) => {
                                const v = Math.round(Number(e.target.value || 0) * 10) / 10;
                                setProdActual(prev => ({ ...prev, margenVenta: v }));
                              }}
                              className="h-12 pl-9 rounded-xl bg-white dark:bg-slate-950 border-emerald-100 dark:border-emerald-900/40 font-black text-xs text-emerald-600 focus:ring-4 focus:ring-emerald-500/10"
                              placeholder="30"
                            />
                          </div>
                        </div>

                        {/* Venta (2 Cols) */}
                        <div className="md:col-span-2 space-y-2">
                          <Label className="text-[10px] font-black uppercase tracking-widest text-emerald-600 ml-1">Venta / {getBaseUnit(prodActual.unidadMedida)}</Label>
                          <div className="relative group flex gap-1">
                            <CurrencyInput
                                value={sellPrice > 0 ? redondearPrecio(sellPrice) : 0}
                                onChange={(newPrice) => {
                                  if (costUnit > 0) {
                                    const newMargen = ((newPrice / costUnit) - 1) * 100;
                                    setProdActual(prev => ({ ...prev, margenVenta: newMargen }));
                                  }
                                }}
                                icon={ShoppingCart}
                                className="h-12 rounded-xl bg-white dark:bg-slate-950 border-emerald-100 dark:border-emerald-900/40 font-black text-xs text-emerald-700 focus:ring-4 focus:ring-emerald-500/10 w-full"
                                placeholder="0"
                            />
                            {/* Hint dinámico de Venta del Empaque */}
                            <div className="absolute -bottom-5 left-1 text-[9px] text-slate-400 font-bold whitespace-nowrap">
                              Venta {prodActual.tipoEmbalaje || 'Empaque'}: <span className="text-emerald-500 font-black">{formatCurrency(Math.round((prodActual.precioCosto || 0) * (1 + Number(prodActual.margenVenta || 0) / 100)))}</span>
                            </div>
                            {editingUid && (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  onClick={cancelEdit}
                                  className="w-10 h-10 p-0 text-rose-500 hover:bg-rose-50 rounded-xl"
                                  title="Cancelar"
                                >
                                  <X className="w-4 h-4" />
                                </Button>
                            )}
                          </div>
                        </div>
                      </div>
                      
                      {/* FILA 3: ACCIÓN */}
                      <div className="pt-2 flex justify-end border-t border-indigo-100/50 dark:border-indigo-900/20">
                          <Button 
                            id="btn-add-catalogo"
                            type="button" 
                            onClick={addProductoCatalogo} 
                            className={cn(
                              "w-full md:w-auto min-w-[200px] h-12 text-white rounded-xl shadow-lg active:scale-95 transition-all flex items-center justify-center gap-3 px-8",
                              editingUid ? "bg-amber-500 shadow-amber-500/20" : "bg-indigo-600 shadow-indigo-600/20 hover:bg-indigo-700"
                            )}
                          >
                            {editingUid ? <Save className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                            <span className="text-[11px] font-black uppercase tracking-widest">
                              {editingUid ? 'Guardar Cambios' : 'Añadir al Catálogo'}
                            </span>
                          </Button>
                      </div>
                    </div>
                  </CardContent>
                </Card>

                {fotoCapturada && (
                  <div className="relative group rounded-3xl overflow-hidden border-2 border-indigo-200 dark:border-indigo-800 animate-ag-scale-in max-h-48 group">
                    <img src={fotoCapturada} alt="Captura" className="w-full h-full object-cover grayscale group-hover:grayscale-0 transition-all duration-700" />
                    
                    {/* Data Markers Overlays (Simulated visual feedback of detection) */}
                    {!isAnalizando && ocrResult?.productos.map((p, idx) => (
                      <div 
                        key={idx}
                        className="absolute bg-emerald-500/80 backdrop-blur-sm text-white text-[8px] font-black px-1.5 py-0.5 rounded shadow-lg border border-white/20 animate-ag-fade-in"
                        style={{ top: `${20 + idx * 15}%`, left: `${30 + (idx % 2) * 20}%` }}
                      >
                        {p.nombre} - Detectado ({p.confianza}%)
                      </div>
                    ))}

                    <div className={cn(
                      "absolute inset-0 flex flex-col items-center justify-center p-4 transition-all duration-500",
                      isAnalizando ? "bg-indigo-950/60 backdrop-blur-md" : "bg-transparent group-hover:bg-slate-950/40 backdrop-blur-none group-hover:backdrop-blur-[2px]"
                    )}>
                       {isAnalizando ? (
                         <>
                           <Activity className="w-8 h-8 text-cyan-400 animate-pulse mb-2" />
                           <p className="text-white text-[10px] font-black uppercase tracking-[0.2em]">Escaneo Forense en Curso</p>
                         </>
                       ) : (
                         <div className="opacity-0 group-hover:opacity-100 flex flex-col items-center gap-2">
                           <History className="w-6 h-6 text-white" />
                           <p className="text-white text-[9px] font-black uppercase tracking-[0.2em]">Vista Previa de Factura</p>
                           <Button 
                             variant="ghost" size="sm" 
                             className="h-8 rounded-xl bg-white/20 hover:bg-white/30 text-white text-[9px] font-black"
                             onClick={() => setFotoCapturada(null)}
                           >
                             Descartar y Re-escanear
                           </Button>
                         </div>
                       )}
                    </div>
                  </div>
                )}

                {catalogoItems.length > 0 && (
                  <div className="space-y-4">
                    <div className="flex flex-wrap items-center gap-3 sm:gap-4 px-4 sm:px-6 py-3 sm:py-4 bg-slate-50/50 dark:bg-slate-900/40 rounded-2xl border border-slate-100 dark:border-slate-800 animate-ag-slide-up">
                        <div className="flex-1 flex flex-wrap gap-4 sm:gap-6">
                            <div className="flex flex-col">
                                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Insumos</span>
                                <span className="text-sm font-black text-amber-600 tabular-nums">{catalogoItems.filter(i => i.destino === 'insumo').length}</span>
                            </div>
                            <div className="w-px h-8 bg-slate-200 dark:bg-slate-800" />
                            <div className="flex flex-col">
                                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Productos Venta</span>
                                <span className="text-sm font-black text-emerald-600 tabular-nums">{catalogoItems.filter(i => i.destino === 'venta').length}</span>
                            </div>
                            <div className="w-px h-8 bg-slate-200 dark:bg-slate-800" />
                            <div className="flex flex-col">
                                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Inversión Total</span>
                                <span className="text-sm font-black text-indigo-600 tabular-nums">
                                    {formatCurrency(catalogoItems.reduce((acc, curr) => acc + curr.precioCosto, 0))}
                                </span>
                            </div>
                            <div className="w-px h-8 bg-slate-200 dark:bg-slate-800" />
                            <div className="flex flex-col">
                                <span className="text-[9px] font-black uppercase tracking-widest text-slate-400">Ganancia del Ciclo</span>
                                <span className="text-sm font-black text-amber-500 tabular-nums">
                                    +{formatCurrency(catalogoItems.reduce((acc, curr) => {
                                      const ganancia = (curr.precioVenta - curr.costoUnitario) * (curr.cantidadEmbalaje || 1);
                                      return acc + (ganancia > 0 ? ganancia : 0);
                                    }, 0))}
                                </span>
                            </div>
                        </div>
                        <Badge className="bg-indigo-600/10 text-indigo-600 border-indigo-200 dark:bg-indigo-950 dark:text-indigo-400 font-black text-[9px] uppercase px-3 py-1 rounded-lg">Portfolio Live</Badge>
                    </div>

                    {/* Tabla de Suministros (Optimización Volt) */}
                    <div className="overflow-hidden rounded-[2rem] border-2 border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-950 shadow-xl overflow-x-auto">
                      <table className="w-full text-left border-collapse">
                        <thead>
                          <tr className="bg-slate-50 dark:bg-slate-900 border-b border-slate-100 dark:border-slate-800">
                            <th className="px-6 py-4 text-[10px] font-black uppercase tracking-[0.2em] text-slate-400">Producto / Insumo</th>
                            <th className="px-4 py-4 text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 text-center">Und/Pack</th>
                            <th className="px-4 py-4 text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 text-right">Costo Aliado</th>
                            <th className="px-4 py-4 text-[10px] font-black uppercase tracking-[0.2em] text-emerald-500 text-center">Ganancia %</th>
                            <th className="px-4 py-4 text-[10px] font-black uppercase tracking-[0.2em] text-emerald-600 text-right">Precio Venta</th>
                            <th className="px-4 py-4 text-[10px] font-black uppercase tracking-[0.2em] text-amber-500 text-right">Ganancia Est.</th>
                            <th className="px-6 py-4 text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 text-center">Acción</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                          {[...catalogoItems].sort((a, b) => a.nombre.localeCompare(b.nombre)).map((item) => (
                            <TableRow 
                              key={item.uid} 
                              item={item} 
                              isEditing={editingUid === item.uid}
                              onEdit={() => handleEditItem(item)}
                              onDelete={() => { setCatalogoItems(prev => prev.filter(i => i.uid !== item.uid)); setUidsQuitados(prev => [...prev, item.uid]); }}
                              formatCurrency={formatCurrency}
                              embalajes={EMBALAJES}
                              problemas={problemasCatalogo.get(item.uid)}
                            />
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
            </div>

            {/* ── PIE DE FORMULARIO ── */}
            <div className="flex gap-3 pt-6 md:pt-8 sticky bottom-0 bg-white dark:bg-slate-950 bg-opacity-90 backdrop-blur-sm pb-2">
                <Button 
                    type="button" variant="outline" 
                    className="h-16 flex-1 rounded-2xl text-[11px] font-black uppercase tracking-[0.3em] border-2 border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-900 transition-all" 
                    onClick={onClose}
                >
                    Cancelar
                </Button>
                <Button 
                    type="submit" disabled={guardando} 
                    className="h-16 flex-[2] bg-indigo-600 hover:bg-blue-700 text-white rounded-2xl text-[11px] font-black uppercase tracking-[0.3em] shadow-2xl shadow-blue-500/30 border-none transition-all flex items-center justify-center gap-3 active:scale-[0.98]"
                >
                    {guardando ? (
                       <span className="flex items-center gap-2">
                          <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                          Procesando...
                       </span>
                    ) : (
                       <>
                          {editingProveedor ? <CheckCircle2 className="w-5 h-5" /> : <Plus className="w-5 h-5" />}
                          {editingProveedor ? 'Actualizar Aliado' : 'Confirmar Registro'}
                       </>
                    )}
                </Button>
            </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/* ── COMPONENTE MEMORIZADO PARA FILAS (OPTIMIZACIÓN VOLT) ── */
const TableRow = React.memo(({ 
  item, isEditing, onEdit, onDelete, formatCurrency, embalajes, problemas = []
}: { 
  item: ProductoCatalogo; isEditing: boolean; onEdit: () => void; onDelete: () => void; formatCurrency: any; embalajes: any[]; problemas?: ProblemaPrecio[] 
}) => (
  <tr className={cn(
    "transition-all group",
    isEditing ? "bg-indigo-500/10 border-l-4 border-indigo-500 shadow-inner" : "hover:bg-blue-50/30 dark:hover:bg-blue-900/10 border-l-4 border-transparent"
  )}>
    <td className="px-6 py-4">
      <div className="flex items-center gap-4">
        <div className={cn(
          "w-10 h-10 rounded-xl flex items-center justify-center shrink-0 border shadow-sm transition-transform group-hover:scale-110", 
          item.destino === 'insumo' ? "bg-amber-50 text-amber-500 border-amber-100" : "bg-emerald-50 text-emerald-500 border-emerald-100"
        )}>
          {item.destino === 'insumo' ? <FlaskConical className="w-5 h-5" /> : <Store className="w-5 h-5" />}
        </div>
        <div className="min-w-0">
          <p className="text-sm font-black text-slate-800 dark:text-white uppercase leading-tight truncate">{item.nombre}</p>
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">{item.categoria}</p>
          <AvisoPrecio problemas={problemas} className="mt-1" />
        </div>
      </div>
    </td>
    <td className="px-4 py-4 text-center">
      <Badge variant="secondary" className="bg-slate-100 dark:bg-slate-800 text-[10px] font-black uppercase tracking-widest px-2.5 py-1">
        {embalajes.find(e => e.value === item.tipoEmbalaje)?.emoji} {item.cantidadEmbalaje}{(item as any).unidadMedida && (item as any).unidadMedida !== 'und' ? ` ${(item as any).unidadMedida}` : ''}
      </Badge>
    </td>
    <td className="px-4 py-4 text-right">
      <p className="text-sm font-black text-indigo-600 dark:text-indigo-400 tabular-nums">{formatCurrency(item.precioCosto)}</p>
      {item.cantidadEmbalaje > 1 && <p className="text-[9px] uppercase font-black tracking-widest text-slate-400">P.U/{(item as any).unidadMedida || 'kg'}: {formatCurrency(item.costoUnitario)}</p>}
    </td>
    <td className="px-4 py-4 text-center font-black text-[10px] text-emerald-600">
      {item.margenVenta}%
    </td>
    <td className="px-4 py-4 text-right">
      <p className="text-sm font-black text-emerald-600 tabular-nums">{formatCurrency(item.precioVenta)}</p>
    </td>
    <td className="px-4 py-4 text-right">
      {(() => {
        const costoReal = item.cantidadEmbalaje > 1 ? item.precioCosto / item.cantidadEmbalaje : item.precioCosto;
        const gananciaU = item.precioVenta - costoReal;
        const stock = item.stockRecibido || 0;
        return stock > 0 ? (
          <>
            <p className="text-sm font-black text-amber-500 tabular-nums">
              +{formatCurrency(Math.round(gananciaU * stock / 100) * 100)}
            </p>
            <p className="text-[9px] uppercase font-black tracking-widest text-slate-400">
              {stock} und × {formatCurrency(Math.round(gananciaU / 100) * 100)}
            </p>
          </>
        ) : (
          <p className="text-sm font-black text-amber-500 tabular-nums">
            +{formatCurrency(Math.round(gananciaU / 100) * 100)}<span className="text-[9px] text-slate-400">/u</span>
          </p>
        );
      })()}
    </td>
    <td className="px-6 py-4 text-center">
      <div className="flex items-center justify-center gap-1">
        <button
          type="button"
          onClick={onEdit}
          className={cn(
            "w-9 h-9 rounded-xl flex items-center justify-center transition-all border",
            isEditing
              ? "bg-indigo-500 text-white border-indigo-400 cursor-default"
              : "bg-white dark:bg-slate-800 border-slate-200 dark:border-slate-700 text-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-900/30"
          )}
          title={isEditing ? "Editando..." : "Editar"}
        >
          <Edit2 className="w-4 h-4" />
        </button>
        <button
          type="button"
          onClick={onDelete}
          className="w-9 h-9 rounded-xl text-rose-500 hover:bg-rose-50 dark:hover:bg-rose-900/30 flex items-center justify-center transition-all bg-white dark:bg-slate-800 border-slate-100 dark:border-slate-700 border"
          title="Eliminar"
        >
          <Trash2 className="w-4 h-4" />
        </button>
      </div>
    </td>
  </tr>
));

TableRow.displayName = 'TableRow';
