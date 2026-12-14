import { useState, useEffect, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeft,
  AlertTriangle,
  Calendar,
  Percent,
  DollarSign,
  FileCheck2,
  Loader2,
  ChevronDown,
  ChevronUp,
  CheckCircle2,
  FileDown,
  PlusCircle,
  List,
  ShieldCheck,
  Receipt,
  SlidersHorizontal,
} from 'lucide-react';

import { clientService } from '../services/clientService';
import { currencyService } from '../services/currencyService';
import { generateSalePDF } from '../services/pdfService';
import api from '../services/api';
import { parseArgNumber, formatPresupuestoCode } from '../utils/format';
import type { ParsedCsvResult } from '../utils/csvParser';
import { usePrivacy } from '../context/PrivacyContext';
import { SaleCartTable, type CartItem } from '../components/sales/SaleCartTable';
import { ClientSearchInput } from '../components/sales/ClientSearchInput';
import { QuickClientModal } from '../components/sales/QuickClientModal';
import { CsvDropzoneBar } from '../components/sales/CsvDropzoneBar';

const CONDICION_IVA_LABELS: Record<string, string> = {
  RESPONSABLE_INSCRIPTO: 'Responsable Inscripto',
  MONOTRIBUTO: 'Monotributo',
  EXENTO: 'Exento',
  CONSUMIDOR_FINAL: 'Consumidor Final',
  NO_CATEGORIZADO: 'No Categorizado',
};

const NewSalePage = () => {
  const queryClient = useQueryClient();
  const { isManagementUnlocked } = usePrivacy();

  const [fechaVtoPago, setFechaVtoPago] = useState('');
  const [clientCuit, setClientCuit] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);

  const [tipoComprobante, setTipoComprobante] = useState('Factura A');
  const [percepcionIIBB, setPercepcionIIBB] = useState<number | string>('');
  const [percepcionIVA, setPercepcionIVA] = useState<number | string>('');

  // Opciones ARCA de Dólar Manual y Leyenda USD en Factura
  const [usarDolarManual, setUsarDolarManual] = useState(false);
  const [dolarManual, setDolarManual] = useState<string>('');
  const [mostrarMontoUsd, setMostrarMontoUsd] = useState(true);

  // UI helpers
  const [showAdvancedOptions, setShowAdvancedOptions] = useState(false);
  const [loadedCsvName, setLoadedCsvName] = useState<string | null>(null);
  const [unmatchedCsvClient, setUnmatchedCsvClient] = useState<string | null>(null);
  const [focusFirstPriceSignal, setFocusFirstPriceSignal] = useState(0);

  // Modales
  const [isQuickClientModalOpen, setIsQuickClientModalOpen] = useState(false);
  const [quickClientInitialQuery, setQuickClientInitialQuery] = useState('');
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);

  // Pantalla de éxito post-emisión
  const [emittedSale, setEmittedSale] = useState<any | null>(null);

  const { data: clients, isLoading: isLoadingClients } = useQuery({
    queryKey: ['clients'],
    queryFn: clientService.getAll,
  });

  const { data: dolar } = useQuery({
    queryKey: ['dolar-bna'],
    queryFn: currencyService.getDolarOficial,
  });

  const cotizacionBna = Number(dolar || 1);
  const parsedDolarManual = parseArgNumber(dolarManual);
  const cotizacion = usarDolarManual
    ? parsedDolarManual > 0
      ? parsedDolarManual
      : cotizacionBna
    : cotizacionBna;
  const dolarManualInvalido = usarDolarManual && parsedDolarManual <= 0;

  // Si no está en Modo Gestión (PIN), forzar Factura A y ocultar Presupuesto
  useEffect(() => {
    if (!isManagementUnlocked && tipoComprobante === 'Remito') {
      setTipoComprobante('Factura A');
    }
  }, [isManagementUnlocked, tipoComprobante]);

  // Búsqueda y selección de cliente
  const cleanInputCuit = clientCuit.replace(/[-\s.]/g, '');
  const selectedClient = clients?.find((c: any) => {
    const cleanDbCuit = String(c.cuit || '').replace(/[-\s.]/g, '');
    return (cleanInputCuit && cleanDbCuit === cleanInputCuit) || c.cuit === clientCuit;
  });

  const filteredClients = useMemo(() => {
    if (!clients) return [];
    const term = clientCuit.trim().toLowerCase();
    if (!term) return clients;
    return clients.filter((c: any) => {
      const cleanDbCuit = String(c.cuit || '').replace(/[-\s.]/g, '');
      return (
        c.razon_social.toLowerCase().includes(term) ||
        (cleanInputCuit && cleanDbCuit.includes(cleanInputCuit)) ||
        String(c.cuit || '').includes(clientCuit.trim())
      );
    });
  }, [clients, clientCuit, cleanInputCuit]);

  useEffect(() => {
    if (selectedClient) {
      setUnmatchedCsvClient(null);
      setTipoComprobante((prev) => {
        if (!isManagementUnlocked) return 'Factura A';
        if (prev === 'Remito') return prev;
        return ['RESPONSABLE_INSCRIPTO', 'MONOTRIBUTO'].includes(selectedClient.condicion_iva)
          ? 'Factura A'
          : 'Remito';
      });
    }
  }, [selectedClient?.id, selectedClient?.condicion_iva, isManagementUnlocked]);

  const isFacturaADisabled =
    selectedClient && !['RESPONSABLE_INSCRIPTO', 'MONOTRIBUTO'].includes(selectedClient.condicion_iva);

  // Recalcular subtotales en vivo con la cotización actual
  const totalUsd = cart.reduce((acc, item) => {
    const precioNum = parseArgNumber(item.precio);
    const cantNum = parseArgNumber(item.cantidad);
    const priceInUsd = item.moneda === 'USD' ? precioNum : precioNum / cotizacion;
    return acc + cantNum * priceInUsd;
  }, 0);

  const totalArs = totalUsd * cotizacion;
  const totalIvaArs = cart.reduce((acc, item) => {
    const precioNum = parseArgNumber(item.precio);
    const cantNum = parseArgNumber(item.cantidad);
    const priceInArs = item.moneda === 'USD' ? precioNum * cotizacion : precioNum;
    return acc + cantNum * priceInArs * (parseArgNumber(item.iva_tasa) / 100);
  }, 0);

  const percepcionesTotal =
    tipoComprobante === 'Remito'
      ? 0
      : parseArgNumber(percepcionIIBB) + parseArgNumber(percepcionIVA);

  // Split desactivado: las facturas ARCA y los Presupuestos (REM) se emiten como comprobantes separados
  const cobroInternoNum = 0;
  const tieneCobroInterno = false;
  const cobroInternoExcedeNeto = false;

  const netoInterno = tieneCobroInterno ? Math.min(cobroInternoNum, totalArs) : 0;
  const netoOficial = tieneCobroInterno ? Math.max(0, totalArs - netoInterno) : totalArs;
  const ratioOficial = totalArs > 0 && tieneCobroInterno ? netoOficial / totalArs : 1;
  const ivaOficial = tipoComprobante === 'Remito' ? 0 : totalIvaArs * ratioOficial;

  const totalFacturaOficial = netoOficial + ivaOficial + percepcionesTotal;
  const totalRemitoInterno = netoInterno;

  // Validaciones de negocio
  const isConsumidorFinalSinCuit =
    selectedClient?.condicion_iva === 'CONSUMIDOR_FINAL' && (!selectedClient.cuit || selectedClient.cuit === '0');
  const superaTopeCF = isConsumidorFinalSinCuit && totalFacturaOficial >= 10000000;

  const itemsSinPrecio = cart.filter((i) => parseArgNumber(i.precio) <= 0).length;
  const itemsSinDescripcion = cart.filter((i) => !i.descripcion.trim()).length;

  const missingRequirements = useMemo(() => {
    const list: string[] = [];
    if (!selectedClient) list.push('Elegir un cliente registrado');
    if (cart.length === 0) list.push('Cargar un CSV o agregar al menos un artículo');
    if (itemsSinDescripcion > 0) list.push('Completar el nombre de todos los artículos');
    if (itemsSinPrecio > 0) {
      list.push(
        itemsSinPrecio === 1
          ? 'Cargar el precio del artículo pendiente'
          : `Cargar el precio de los ${itemsSinPrecio} artículos pendientes`
      );
    }
    if (superaTopeCF) {
      list.push('El monto supera el límite ($10.000.000) para Consumidor Final sin DNI/CUIT');
    }
    if (cobroInternoExcedeNeto) {
      list.push('El cobro interno no puede igualar o superar el subtotal neto (usá Remito Interno si toda la venta es interna)');
    }
    if (dolarManualInvalido) {
      list.push('Ingresar un precio de dólar manual mayor a 0');
    }
    return list;
  }, [selectedClient, cart.length, itemsSinDescripcion, itemsSinPrecio, superaTopeCF, cobroInternoExcedeNeto, dolarManualInvalido]);

  const isReadyToEmit = missingRequirements.length === 0;

  const updateItem = (id: string, field: keyof CartItem, value: any) => {
    setCart((prev) =>
      prev.map((item) => {
        if (item.id === id) {
          const updated = { ...item, [field]: value };
          if (field === 'cantidad' || field === 'precio' || field === 'moneda') {
            const priceInUsd =
              updated.moneda === 'USD'
                ? parseArgNumber(updated.precio)
                : parseArgNumber(updated.precio) / cotizacion;
            updated.subtotal_usd = parseArgNumber(updated.cantidad) * priceInUsd;
          }
          return updated;
        }
        return item;
      })
    );
  };

  const setAllCurrency = (moneda: 'USD' | 'ARS') => {
    setCart((prev) =>
      prev.map((item) => {
        const priceInUsd =
          moneda === 'USD' ? parseArgNumber(item.precio) : parseArgNumber(item.precio) / cotizacion;
        return {
          ...item,
          moneda,
          subtotal_usd: parseArgNumber(item.cantidad) * priceInUsd,
        };
      })
    );
  };

  const removeItem = (id: string) => {
    setCart((prev) => prev.filter((item) => item.id !== id));
  };

  const addManualItem = () => {
    setCart((prev) => [
      ...prev,
      {
        id: `${Date.now().toString(36)}-${Math.random().toString(36).substring(2, 6)}`,
        descripcion: '',
        cantidad: 1,
        precio: '',
        moneda: 'USD',
        iva_tasa: 21,
        subtotal_usd: 0,
      },
    ]);
  };

  const handleCsvParsed = (result: ParsedCsvResult, fileName: string) => {
    setCart(result.items);
    setLoadedCsvName(fileName);
    setFocusFirstPriceSignal((n) => n + 1);
    toast.success(`${result.items.length} artículos cargados desde ${fileName}`);

    if (result.destino) {
      const destinoLower = result.destino.toLowerCase();
      const matched = clients?.find(
        (c: any) =>
          c.razon_social.toLowerCase().includes(destinoLower) ||
          destinoLower.includes(c.razon_social.toLowerCase())
      );
      if (matched) {
        setClientCuit(matched.cuit);
        setUnmatchedCsvClient(null);
        toast.info(`Cliente detectado automáticamente: ${matched.razon_social}`);
      } else {
        setUnmatchedCsvClient(result.destino);
      }
    }
  };

  const createSaleMutation = useMutation({
    mutationFn: async (payload: any) => {
      return api.post('/sales', payload);
    },
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      const sale = res.data;
      setIsConfirmModalOpen(false);
      setEmittedSale(sale);
      window.scrollTo({ top: 0, behavior: 'smooth' });

      if (sale.cae) {
        toast.success(
          `Factura ${sale.tipo_comprobante} N° ${sale.nro_comprobante} autorizada por ARCA`,
          { duration: 5000 }
        );
      } else {
        toast.success('Comprobante registrado correctamente');
      }
    },
    onError: (err: any) => {
      setIsConfirmModalOpen(false);
      toast.error('No se pudo emitir: ' + (err.response?.data?.message || err.message), {
        duration: 8000,
      });
    },
  });

  const handleEmitNow = () => {
    if (!selectedClient) return;
    const isRemito = tipoComprobante === 'Remito';
    const payload = {
      cuit: selectedClient.cuit,
      client_id: selectedClient.id,
      items: cart.map((item) => {
        const precio_usd =
          item.moneda === 'USD'
            ? parseArgNumber(item.precio)
            : parseArgNumber(item.precio) / cotizacion;
        return {
          descripcion: item.descripcion.trim(),
          cantidad: parseArgNumber(item.cantidad),
          precio_unitario_usd: precio_usd,
          iva_tasa: isRemito ? 0 : parseArgNumber(item.iva_tasa),
        };
      }),
      tipo_comprobante: tipoComprobante,
      percepciones_iibb_ars: isRemito ? 0 : parseArgNumber(percepcionIIBB),
      percepciones_iva_ars: isRemito ? 0 : parseArgNumber(percepcionIVA),
      fecha_vto_pago: fechaVtoPago ? fechaVtoPago : undefined,
      // Facturación 100% independiente (sin Split)
      monto_interno: 0,
      cotizacion_dolar_manual: usarDolarManual && parsedDolarManual > 0 ? parsedDolarManual : undefined,
      mostrar_monto_usd: mostrarMontoUsd,
    };
    createSaleMutation.mutate(payload);
  };

  const handleResetForNewInvoice = () => {
    setEmittedSale(null);
    setCart([]);
    setClientCuit('');
    setLoadedCsvName(null);
    setUnmatchedCsvClient(null);
    setPercepcionIIBB('');
    setPercepcionIVA('');
    setFechaVtoPago('');
    setUsarDolarManual(false);
    setDolarManual('');
    setMostrarMontoUsd(true);
    setShowAdvancedOptions(false);
    setTipoComprobante('Factura A');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const hasAdvancedValues =
    parseArgNumber(percepcionIIBB) > 0 || parseArgNumber(percepcionIVA) > 0 || Boolean(fechaVtoPago);

  // En Modo Gestión (PIN): Factura A o Presupuesto (REM). Fuera de Modo Gestión: únicamente Factura A.
  const availableTypes = isManagementUnlocked ? ['Factura A', 'Remito'] : ['Factura A'];

  if (isLoadingClients) {
    return (
      <div className="p-16 text-center space-y-3">
        <Loader2 className="animate-spin text-blue-600 inline-block" size={36} />
        <p className="font-bold text-base text-slate-700">Cargando clientes...</p>
      </div>
    );
  }

  // ── PANTALLA DE ÉXITO POST-EMISIÓN ──────────────────────────────────────────
  if (emittedSale) {
    const isFiscal = Boolean(emittedSale.cae);
    const remitoInterno = emittedSale.remito_interno
      ? {
          ...emittedSale.remito_interno,
          client: emittedSale.remito_interno.client || emittedSale.client,
        }
      : null;

    return (
      <div className="max-w-2xl mx-auto py-6 sm:py-10 animate-fade-in">
        <div className="bg-white border-2 border-emerald-400 rounded-xl shadow-lg overflow-hidden">
          <div className="bg-emerald-600 text-white p-6 sm:p-8 text-center space-y-2">
            <div className="w-16 h-16 bg-white text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-md">
              <CheckCircle2 size={38} />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              {isFiscal ? '¡Factura Autorizada por ARCA!' : '¡Presupuesto Emitido!'}
            </h1>
            <p className="text-emerald-100 text-base font-semibold">
              {emittedSale.tipo_comprobante === 'Remito'
                ? `Presupuesto N° ${formatPresupuestoCode(emittedSale.nro_comprobante, emittedSale.id)}`
                : `${emittedSale.tipo_comprobante}${emittedSale.nro_comprobante ? ` N° ${emittedSale.nro_comprobante}` : ''}`}
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            {/* Datos clave */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex justify-between items-center gap-4 text-base">
                <span className="text-slate-600 font-semibold">Cliente:</span>
                <span className="font-extrabold text-slate-900 text-right">
                  {emittedSale.client?.razon_social}
                </span>
              </div>
              {emittedSale.cae && (
                <div className="flex justify-between items-center gap-4 text-base">
                  <span className="text-slate-600 font-semibold">CAE ARCA:</span>
                  <span className="font-mono font-extrabold text-emerald-700">
                    {emittedSale.cae}
                  </span>
                </div>
              )}
              <div className="flex justify-between items-center gap-4 pt-3 border-t border-slate-200">
                <span className="text-slate-800 font-extrabold text-base">
                  {remitoInterno ? 'Total Factura Oficial:' : 'Total Emitido:'}
                </span>
                <span className="font-mono font-black text-2xl text-slate-900">
                  $
                  {Number(emittedSale.total_real_ars || 0).toLocaleString('es-AR', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              </div>
              {remitoInterno && (
                <div className="flex justify-between items-center gap-4 bg-amber-50 border border-amber-200 rounded-md px-3.5 py-2.5">
                  <span className="text-amber-950 font-bold text-sm">
                    Remito Interno ({remitoInterno.nro_comprobante}):
                  </span>
                  <span className="font-mono font-extrabold text-lg text-amber-900">
                    $
                    {Number(remitoInterno.total_real_ars || 0).toLocaleString('es-AR', {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
              )}
            </div>

            {/* Acciones principales */}
            <div className="space-y-3">
              <button
                type="button"
                onClick={() => generateSalePDF(emittedSale)}
                className="w-full bg-blue-600 hover:bg-blue-700 text-white py-4 px-6 rounded-lg font-black text-lg flex items-center justify-center gap-3 shadow-md transition-all cursor-pointer"
              >
                <FileDown size={24} />
                Descargar / Imprimir {isFiscal ? 'Factura PDF' : 'Presupuesto PDF'}
              </button>

              {remitoInterno && (
                <button
                  type="button"
                  onClick={() => generateSalePDF(remitoInterno)}
                  className="w-full bg-amber-500 hover:bg-amber-600 text-white py-3.5 px-6 rounded-lg font-extrabold text-base flex items-center justify-center gap-2.5 shadow-sm transition-all cursor-pointer"
                >
                  <FileDown size={20} />
                  Descargar Remito Interno PDF
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={handleResetForNewInvoice}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white py-3.5 px-5 rounded-lg font-extrabold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <PlusCircle size={20} />
                Hacer otra factura
              </button>

              <Link
                to={emittedSale.tipo_comprobante === 'Remito' ? '/cotizaciones' : '/facturacion'}
                className="w-full bg-white hover:bg-slate-100 text-slate-800 border-2 border-slate-300 py-3.5 px-5 rounded-lg font-extrabold text-base flex items-center justify-center gap-2 transition-colors"
              >
                <List size={20} />
                {emittedSale.tipo_comprobante === 'Remito' ? 'Ver Presupuestos' : 'Ver Facturas ARCA'}
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── FORMULARIO PRINCIPAL DE FACTURACIÓN ─────────────────────────────────────
  return (
    <div className="space-y-6 animate-fade-in relative">
      {/* Encabezado limpio */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b-2 border-slate-900 pb-4 gap-4">
        <div>
          <Link
            to={tipoComprobante === 'Remito' ? '/cotizaciones' : '/facturacion'}
            className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 hover:text-slate-900 mb-1 transition-colors"
          >
            <ArrowLeft size={16} />{' '}
            {tipoComprobante === 'Remito' ? 'Volver a Presupuestos' : 'Volver a Facturas ARCA'}
          </Link>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Nueva Factura
          </h1>
        </div>

        <div
          className={`px-4 py-2.5 rounded-lg flex items-center gap-3 self-stretch sm:self-auto justify-between sm:justify-end border ${
            usarDolarManual
              ? 'bg-amber-50 border-amber-300'
              : 'bg-blue-50 border-blue-200'
          }`}
        >
          <span
            className={`text-sm font-bold flex items-center gap-1 ${
              usarDolarManual ? 'text-amber-900' : 'text-blue-800'
            }`}
          >
            <DollarSign size={16} />
            {usarDolarManual ? 'Dólar manual aplicado:' : 'Dólar BNA hoy:'}
          </span>
          <span className="text-xl font-mono font-black text-slate-900">
            ${cotizacion.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      {/* Carga rápida CSV arriba de todo */}
      <CsvDropzoneBar
        loadedFileName={loadedCsvName}
        loadedItemCount={cart.length}
        onCsvParsed={handleCsvParsed}
      />

      {/* Layout Principal: Izquierda (Carga) + Derecha (Resumen y Botón Emitir) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          {/* PASO 1: CLIENTE + TIPO DE COMPROBANTE */}
          <ClientSearchInput
            clientCuit={clientCuit}
            onClientCuitChange={setClientCuit}
            selectedClient={selectedClient}
            filteredClients={filteredClients}
            onSelectClient={(c) => {
              setClientCuit(c.cuit);
              setUnmatchedCsvClient(null);
            }}
            onClearClient={() => setClientCuit('')}
            onOpenQuickRegister={(prefill) => {
              setQuickClientInitialQuery(prefill || clientCuit || '');
              setIsQuickClientModalOpen(true);
            }}
            unmatchedCsvClient={unmatchedCsvClient}
            stepNumber="1"
            title="Cliente y Tipo de Comprobante"
          >
            {/* Selector de tipo de comprobante integrado en el mismo bloque */}
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-extrabold text-slate-800 flex items-center gap-1.5">
                  <Receipt size={16} className="text-blue-600" />
                  Tipo de Comprobante
                </span>
                {selectedClient && (
                  <span className="text-xs font-semibold text-slate-600">
                    Elegido automáticamente según condición fiscal ({CONDICION_IVA_LABELS[selectedClient.condicion_iva] || selectedClient.condicion_iva})
                  </span>
                )}
              </div>

              <div className={`grid gap-3 ${availableTypes.length === 2 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {availableTypes.map((t) => {
                  const disabled = t === 'Factura A' && isFacturaADisabled;
                  const active = tipoComprobante === t;
                  return (
                    <button
                      key={t}
                      type="button"
                      onClick={() => !disabled && setTipoComprobante(t)}
                      disabled={!!disabled}
                      className={`py-3 px-4 text-sm sm:text-base font-extrabold rounded-lg border-2 transition-all cursor-pointer ${
                        disabled
                          ? 'border-slate-100 text-slate-400 bg-slate-50 cursor-not-allowed line-through'
                          : active
                            ? t === 'Remito'
                              ? 'bg-emerald-700 border-emerald-700 text-white shadow-sm'
                              : 'bg-slate-900 border-slate-900 text-white shadow-sm'
                            : 'border-slate-300 bg-white text-slate-800 hover:border-blue-500 hover:bg-blue-50/40'
                      }`}
                    >
                      {t === 'Remito' ? 'Presupuesto' : t}
                    </button>
                  );
                })}
              </div>
            </div>
          </ClientSearchInput>

          {/* PASO 2: ARTÍCULOS Y PRECIOS */}
          <SaleCartTable
            cart={cart}
            cotizacion={cotizacion}
            onUpdateItem={updateItem}
            onRemoveItem={removeItem}
            onAddManualItem={addManualItem}
            onSetAllCurrency={setAllCurrency}
            focusFirstPriceSignal={focusFirstPriceSignal}
            stepNumber="2"
            title="Artículos y Precios"
            showIva={tipoComprobante !== 'Remito'}
          />

          {/* OPCIONES ADICIONALES COLAPSABLES (Percepciones y Vencimiento) */}
          <section className="bg-white border border-slate-200 rounded-lg shadow-xs overflow-hidden">
            <button
              type="button"
              onClick={() => setShowAdvancedOptions((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-slate-50 transition-colors cursor-pointer"
            >
              <div className="flex flex-wrap items-center gap-2.5">
                <SlidersHorizontal size={18} className="text-slate-600" />
                <span className="text-base font-extrabold text-slate-900">
                  Más opciones (Percepciones y Vencimiento)
                </span>
                {hasAdvancedValues && (
                  <span className="text-xs font-bold bg-blue-100 text-blue-800 px-2.5 py-0.5 rounded-full">
                    Con datos cargados
                  </span>
                )}
              </div>
              {showAdvancedOptions ? (
                <ChevronUp size={20} className="text-slate-600 shrink-0" />
              ) : (
                <ChevronDown size={20} className="text-slate-600 shrink-0" />
              )}
            </button>

            {showAdvancedOptions && (
              <div className="px-5 pb-5 pt-2 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-3 gap-4 animate-fade-in">
                {tipoComprobante.includes('Factura') && (
                  <>
                    <div>
                      <label className="block text-sm font-bold text-slate-800 mb-1.5 flex items-center gap-1">
                        <Percent size={14} className="text-slate-500" /> Percepción IIBB (ARS)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-bold">$</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={percepcionIIBB}
                          onChange={(e) => setPercepcionIIBB(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-300 focus:border-blue-600 focus:bg-white rounded-md pl-7 pr-3 py-2.5 font-mono font-bold text-slate-900 outline-none"
                          placeholder="0,00"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-sm font-bold text-slate-800 mb-1.5 flex items-center gap-1">
                        <Percent size={14} className="text-slate-500" /> Percepción IVA (ARS)
                      </label>
                      <div className="relative">
                        <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-bold">$</span>
                        <input
                          type="text"
                          inputMode="decimal"
                          value={percepcionIVA}
                          onChange={(e) => setPercepcionIVA(e.target.value)}
                          className="w-full bg-slate-50 border border-slate-300 focus:border-blue-600 focus:bg-white rounded-md pl-7 pr-3 py-2.5 font-mono font-bold text-slate-900 outline-none"
                          placeholder="0,00"
                        />
                      </div>
                    </div>
                  </>
                )}

                <div>
                  <label className="block text-sm font-bold text-slate-800 mb-1.5 flex items-center gap-1.5">
                    <Calendar size={14} className="text-slate-500" /> Vencimiento de Pago
                  </label>
                  <input
                    type="date"
                    className="w-full bg-slate-50 border border-slate-300 focus:border-blue-600 focus:bg-white rounded-md px-3 py-2.5 font-bold text-slate-900 outline-none"
                    value={fechaVtoPago}
                    onChange={(e) => setFechaVtoPago(e.target.value)}
                  />
                </div>
              </div>
            )}
          </section>
        </div>

        {/* COLUMNA DERECHA: RESUMEN ÚNICO Y BOTÓN DE EMISIÓN */}
        <div className="xl:col-span-4">
          <section className="sticky top-24 bg-white border-2 border-slate-900 p-5 sm:p-6 rounded-xl shadow-lg space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <FileCheck2 size={20} className="text-blue-600" />
                Resumen Final
              </h2>
              <span
                className={`px-2.5 py-1 rounded-md text-white text-xs font-extrabold ${
                  tipoComprobante === 'Remito' ? 'bg-emerald-700' : 'bg-slate-900'
                }`}
              >
                {tipoComprobante === 'Remito' ? 'Presupuesto' : tipoComprobante}
              </span>
            </div>

            {/* Opciones de Dólar Manual y Leyenda USD en PDF (para Facturas ARCA y REMs) */}
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-4">
              {/* Switch 1: Precio dólar manual */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900">Precio dólar manual</p>
                    <p className="text-xs text-slate-600">
                      Emitir con un dólar anterior en lugar del BNA del día (${cotizacionBna.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })})
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={usarDolarManual}
                    onClick={() => {
                      const next = !usarDolarManual;
                      setUsarDolarManual(next);
                      if (next && !dolarManual) {
                        setDolarManual(String(cotizacionBna));
                      }
                    }}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                      usarDolarManual ? 'bg-blue-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                        usarDolarManual ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {usarDolarManual && (
                  <div className="pt-1 animate-fade-in">
                    <label className="block text-xs font-extrabold text-blue-900 mb-1">
                      Valor del dólar a aplicar (ARS)
                    </label>
                    <div className="relative">
                      <span className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-500 font-bold">$</span>
                      <input
                        type="text"
                        inputMode="decimal"
                        value={dolarManual}
                        onChange={(e) => setDolarManual(e.target.value)}
                        onFocus={(e) => e.target.select()}
                        placeholder="Ej: 1450,00"
                        className={`w-full bg-white rounded-md pl-7 pr-3 py-2 font-mono font-black text-base text-slate-900 outline-none border-2 transition-all ${
                          dolarManualInvalido
                            ? 'border-amber-400 focus:border-blue-600'
                            : 'border-blue-400 focus:border-blue-600'
                        }`}
                      />
                    </div>
                  </div>
                )}
              </div>

              {/* Switch 2: Mostrar monto en USD y cotización en el PDF (activado por defecto) */}
              <div className="pt-3 border-t border-slate-200 space-y-1.5">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-extrabold text-slate-900">
                      {tipoComprobante === 'Remito'
                        ? 'Mostrar monto en USD y cotización en el Presupuesto'
                        : 'Mostrar monto en USD en la factura'}
                    </p>
                    <p className="text-xs text-slate-600">
                      {tipoComprobante === 'Remito'
                        ? 'Imprime el precio total en dólares y el dólar tomado en el PDF del presupuesto'
                        : 'Imprime “Monto en USD de factura” arriba de la cotización de referencia'}
                    </p>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={mostrarMontoUsd}
                    onClick={() => setMostrarMontoUsd((v) => !v)}
                    className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors duration-200 ease-in-out ${
                      mostrarMontoUsd ? 'bg-blue-600' : 'bg-slate-300'
                    }`}
                  >
                    <span
                      className={`pointer-events-none inline-block h-6 w-6 transform rounded-full bg-white shadow-sm ring-0 transition duration-200 ease-in-out ${
                        mostrarMontoUsd ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>

                {mostrarMontoUsd && cotizacion > 0 && (
                  <div className="bg-blue-50/80 border border-blue-200 rounded-md px-3 py-2 text-xs text-blue-950 font-mono space-y-0.5">
                    <p className="font-bold">
                      {tipoComprobante === 'Remito' ? 'Monto total en USD' : 'Monto en USD de factura'}: $
                      {(totalFacturaOficial / cotizacion).toLocaleString('es-AR', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </p>
                    <p className="text-slate-600">
                      Cotización USD de referencia: $
                      {cotizacion.toLocaleString('es-AR', {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Desglose único de importes */}
            <div className="space-y-2.5 text-sm">
              <div className="flex justify-between items-center">
                <span className="text-slate-700 font-semibold">Subtotal Neto (ARS)</span>
                <span className="font-mono font-bold text-slate-900">
                  ${totalArs.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>

              <div className="flex justify-between items-center text-slate-600">
                <span>Equivalente en Dólares</span>
                <span className="font-mono font-semibold">
                  U$D {totalUsd.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>

              {tieneCobroInterno && (
                <>
                  <div className="flex justify-between items-center text-amber-900 bg-amber-50 border border-amber-200 px-3 py-2 rounded-md font-bold">
                    <span>Remito Interno (s/IVA)</span>
                    <span className="font-mono">
                      -${totalRemitoInterno.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="flex justify-between items-center text-blue-900 bg-blue-50 border border-blue-200 px-3 py-2 rounded-md font-bold">
                    <span>Neto Oficial ARCA</span>
                    <span className="font-mono">
                      ${netoOficial.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                </>
              )}

              {tipoComprobante !== 'Remito' && (
                <div className="flex justify-between items-center">
                  <span className="text-slate-700 font-semibold">
                    IVA {tieneCobroInterno ? '(sobre oficial)' : ''}
                  </span>
                  <span className="font-mono font-bold text-slate-900">
                    ${ivaOficial.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              )}

              {percepcionesTotal > 0 && (
                <div className="flex justify-between items-center">
                  <span className="text-slate-700 font-semibold">Percepciones</span>
                  <span className="font-mono font-bold text-slate-900">
                    ${percepcionesTotal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>
              )}
            </div>

            {/* Total Gigante */}
            <div className="bg-blue-50 border-2 border-blue-200 rounded-lg p-4 space-y-1.5">
              <p className="text-sm font-extrabold text-blue-900">
                {tipoComprobante === 'Remito' ? 'Total Presupuesto (sin IVA)' : 'Total Final con IVA'}
              </p>
              <p className="text-3xl font-black font-mono text-blue-700 tracking-tight">
                ${totalFacturaOficial.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>

            {/* Alerta Tope CF */}
            {superaTopeCF && (
              <div className="bg-amber-100 border border-amber-400 p-3.5 rounded-lg flex items-start gap-2.5">
                <AlertTriangle className="text-amber-700 shrink-0 mt-0.5" size={20} />
                <div className="text-sm text-amber-950">
                  <p className="font-extrabold">Tope Consumidor Final superado</p>
                  <p className="mt-0.5">
                    Para facturar $10.000.000 o más debés seleccionar un cliente con CUIT o DNI real.
                  </p>
                </div>
              </div>
            )}

            {/* Lista clara de qué falta para poder emitir */}
            {missingRequirements.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
                <p className="text-xs font-extrabold text-slate-700">Para poder emitir falta:</p>
                <ul className="text-sm text-slate-700 space-y-1">
                  {missingRequirements.map((req, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-amber-600 font-black">&bull;</span>
                      <span>{req}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}

            {/* Botón Principal de Emisión */}
            <button
              type="button"
              onClick={() => setIsConfirmModalOpen(true)}
              disabled={!isReadyToEmit || createSaleMutation.isPending}
              className="w-full bg-blue-600 hover:bg-blue-700 text-white py-4 px-5 font-black text-base rounded-lg transition-all disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed shadow-md flex items-center justify-center gap-2.5 cursor-pointer"
            >
              <ShieldCheck size={22} />
              <span>
                Emitir {tipoComprobante === 'Remito' ? 'Presupuesto' : tipoComprobante}
              </span>
            </button>
          </section>
        </div>
      </div>

      {/* MODAL DE CONFIRMACIÓN CLARA (reemplaza window.confirm) */}
      {isConfirmModalOpen && selectedClient && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-xs p-4 animate-fade-in">
          <div className="bg-white border border-slate-200 rounded-xl shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="bg-slate-900 text-white p-6">
              <h3 className="text-xl font-black flex items-center gap-2.5">
                <ShieldCheck size={24} className="text-blue-400" />
                Confirmar Emisión
              </h3>
              <p className="text-slate-300 text-sm mt-1">
                Revisá estos datos antes de enviar el comprobante.
              </p>
            </div>

            <div className="p-6 space-y-4">
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-4 space-y-2.5 text-base">
                <div className="flex justify-between gap-4">
                  <span className="text-slate-600 font-semibold">Cliente:</span>
                  <span className="font-extrabold text-slate-900 text-right">
                    {selectedClient.razon_social}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-600 font-semibold">CUIT:</span>
                  <span className="font-mono font-bold text-slate-900">{selectedClient.cuit}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-600 font-semibold">Comprobante:</span>
                  <span className="font-extrabold text-blue-700">
                    {tipoComprobante === 'Remito' ? 'Presupuesto (sin IVA)' : tipoComprobante}
                  </span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-600 font-semibold">Artículos:</span>
                  <span className="font-bold text-slate-900">{cart.length}</span>
                </div>
                <div className="flex justify-between gap-4">
                  <span className="text-slate-600 font-semibold">Cotización USD:</span>
                  <span className="font-mono font-bold text-slate-900">
                    ${cotizacion.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    {usarDolarManual ? ' (Manual)' : ' (BNA)'}
                  </span>
                </div>

                <div className="pt-3 border-t border-slate-200 flex justify-between items-center gap-4">
                  <span className="font-extrabold text-slate-900">
                    {tieneCobroInterno ? 'Factura Oficial ARCA:' : 'Total a Emitir:'}
                  </span>
                  <span className="font-mono font-black text-2xl text-blue-700">
                    ${totalFacturaOficial.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </div>

                {tieneCobroInterno && (
                  <div className="flex justify-between items-center gap-4 text-sm font-bold text-amber-900 bg-amber-50 border border-amber-200 rounded px-3 py-2">
                    <span>+ Remito Interno (s/IVA):</span>
                    <span className="font-mono">
                      ${totalRemitoInterno.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                    </span>
                  </div>
                )}
              </div>

              <div className="flex flex-col-reverse sm:flex-row gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setIsConfirmModalOpen(false)}
                  disabled={createSaleMutation.isPending}
                  className="sm:w-1/2 py-3.5 px-4 bg-white hover:bg-slate-100 text-slate-800 border-2 border-slate-300 rounded-lg font-extrabold text-base transition-colors cursor-pointer disabled:opacity-50"
                >
                  Volver a revisar
                </button>
                <button
                  type="button"
                  onClick={handleEmitNow}
                  disabled={createSaleMutation.isPending}
                  className="sm:w-1/2 py-3.5 px-4 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-black text-base flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer disabled:bg-blue-400"
                >
                  {createSaleMutation.isPending ? (
                    <>
                      <Loader2 className="animate-spin" size={20} />
                      <span>Autorizando...</span>
                    </>
                  ) : (
                    <span>Sí, Emitir Ahora</span>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* MODAL DE ALTA RÁPIDA DE CLIENTE */}
      <QuickClientModal
        isOpen={isQuickClientModalOpen}
        initialQuery={quickClientInitialQuery}
        onClose={() => setIsQuickClientModalOpen(false)}
        onClientCreated={(newClient) => {
          setClientCuit(newClient.cuit);
          setUnmatchedCsvClient(null);
        }}
      />
    </div>
  );
};

export default NewSalePage;
