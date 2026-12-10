import { useState, useMemo } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  ArrowLeft,
  DollarSign,
  Loader2,
  FileCheck2,
  CheckCircle2,
  FileDown,
  PlusCircle,
  List,
  Calculator,
} from 'lucide-react';

import { clientService } from '../services/clientService';
import { currencyService } from '../services/currencyService';
import { quotationService } from '../services/quotationService';
import { generateQuotationPDF } from '../services/pdfService';
import { parseArgNumber } from '../utils/format';
import type { ParsedCsvResult } from '../utils/csvParser';
import { SaleCartTable, type CartItem } from '../components/sales/SaleCartTable';
import { ClientSearchInput } from '../components/sales/ClientSearchInput';
import { QuickClientModal } from '../components/sales/QuickClientModal';
import { CsvDropzoneBar } from '../components/sales/CsvDropzoneBar';

const NewQuotationPage = () => {
  const queryClient = useQueryClient();

  const [clientCuit, setClientCuit] = useState('');
  const [cart, setCart] = useState<CartItem[]>([]);
  const validezDias = 0;

  // UI helpers
  const [loadedCsvName, setLoadedCsvName] = useState<string | null>(null);
  const [unmatchedCsvClient, setUnmatchedCsvClient] = useState<string | null>(null);
  const [focusFirstPriceSignal, setFocusFirstPriceSignal] = useState(0);

  // Alta rápida de cliente
  const [isQuickClientModalOpen, setIsQuickClientModalOpen] = useState(false);
  const [quickClientInitialQuery, setQuickClientInitialQuery] = useState('');

  // Pantalla de éxito post-emisión
  const [createdQuotation, setCreatedQuotation] = useState<any | null>(null);

  const { data: clients, isLoading: isLoadingClients } = useQuery({
    queryKey: ['clients'],
    queryFn: clientService.getAll,
  });

  const { data: dolar } = useQuery({
    queryKey: ['dolar-bna'],
    queryFn: currencyService.getDolarOficial,
  });

  const cotizacion = Number(dolar || 1);

  // Búsqueda y selección de cliente (mismo comportamiento que Nueva Factura)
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

  // Cálculos en vivo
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
  const totalPresupuesto = totalArs + totalIvaArs;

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
    return list;
  }, [selectedClient, cart.length, itemsSinDescripcion, itemsSinPrecio]);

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

  const createQuotationMutation = useMutation({
    mutationFn: async () => {
      if (!selectedClient) throw new Error('Debe seleccionar un cliente');
      const payload = {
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
            iva_tasa: parseArgNumber(item.iva_tasa),
          };
        }),
        validez_dias: validezDias,
      };
      return quotationService.create(payload);
    },
    onSuccess: (res: any) => {
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      toast.success('Presupuesto generado correctamente');
      setCreatedQuotation(res?.data || res);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    onError: (err: any) => {
      toast.error('Error al generar presupuesto: ' + (err.response?.data?.message || err.message));
    },
  });

  const handleResetForNewQuotation = () => {
    setCreatedQuotation(null);
    setCart([]);
    setClientCuit('');
    setLoadedCsvName(null);
    setUnmatchedCsvClient(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  if (isLoadingClients) {
    return (
      <div className="p-16 text-center space-y-3">
        <Loader2 className="animate-spin text-blue-600 inline-block" size={36} />
        <p className="font-bold text-base text-slate-700">Cargando clientes...</p>
      </div>
    );
  }

  // ── PANTALLA DE ÉXITO POST-CREACIÓN ─────────────────────────────────────────
  if (createdQuotation) {
    return (
      <div className="max-w-2xl mx-auto py-6 sm:py-10 animate-fade-in">
        <div className="bg-white border-2 border-emerald-400 rounded-xl shadow-lg overflow-hidden">
          <div className="bg-emerald-600 text-white p-6 sm:p-8 text-center space-y-2">
            <div className="w-16 h-16 bg-white text-emerald-600 rounded-full flex items-center justify-center mx-auto shadow-md">
              <CheckCircle2 size={38} />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black tracking-tight">
              ¡Presupuesto Generado!
            </h1>
            <p className="text-emerald-100 text-base font-semibold">
              Presupuesto #{String(createdQuotation.id || '').padStart(5, '0')}
            </p>
          </div>

          <div className="p-6 sm:p-8 space-y-6">
            <div className="bg-slate-50 border border-slate-200 rounded-lg p-5 space-y-3">
              <div className="flex justify-between items-center gap-4 text-base">
                <span className="text-slate-600 font-semibold">Cliente:</span>
                <span className="font-extrabold text-slate-900 text-right">
                  {createdQuotation.client?.razon_social || selectedClient?.razon_social}
                </span>
              </div>
              <div className="flex justify-between items-center gap-4 pt-3 border-t border-slate-200">
                <span className="text-slate-800 font-extrabold text-base">Total Presupuestado:</span>
                <span className="font-mono font-black text-2xl text-slate-900">
                  $
                  {Number(createdQuotation.total_real_ars || totalPresupuesto).toLocaleString('es-AR', {
                    minimumFractionDigits: 2,
                    maximumFractionDigits: 2,
                  })}
                </span>
              </div>
            </div>

            <button
              type="button"
              onClick={() => generateQuotationPDF(createdQuotation)}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-4 px-6 rounded-lg font-black text-lg flex items-center justify-center gap-3 shadow-md transition-all cursor-pointer"
            >
              <FileDown size={24} />
              Descargar / Imprimir Presupuesto PDF
            </button>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-200">
              <button
                type="button"
                onClick={handleResetForNewQuotation}
                className="w-full bg-slate-900 hover:bg-slate-800 text-white py-3.5 px-5 rounded-lg font-extrabold text-base flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                <PlusCircle size={20} />
                Hacer otro presupuesto
              </button>

              <Link
                to="/cotizaciones"
                className="w-full bg-white hover:bg-slate-100 text-slate-800 border-2 border-slate-300 py-3.5 px-5 rounded-lg font-extrabold text-base flex items-center justify-center gap-2 transition-colors"
              >
                <List size={20} />
                Ver listado de presupuestos
              </Link>
            </div>
          </div>
        </div>
      </div>
    );
  }

  // ── FORMULARIO EN UNA SOLA PANTALLA ─────────────────────────────────────────
  return (
    <div className="space-y-6 animate-fade-in">
      {/* Encabezado */}
      <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center border-b-2 border-slate-900 pb-4 gap-4">
        <div>
          <Link
            to="/cotizaciones"
            className="inline-flex items-center gap-1.5 text-sm font-bold text-slate-600 hover:text-slate-900 mb-1 transition-colors"
          >
            <ArrowLeft size={16} /> Volver al listado de presupuestos
          </Link>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Nuevo Presupuesto
          </h1>
        </div>

        <div className="bg-blue-50 border border-blue-200 px-4 py-2.5 rounded-lg flex items-center gap-3 self-stretch sm:self-auto justify-between sm:justify-end">
          <span className="text-sm font-bold text-blue-800 flex items-center gap-1">
            <DollarSign size={16} /> Dólar BNA hoy:
          </span>
          <span className="text-xl font-mono font-black text-slate-900">
            ${cotizacion.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </span>
        </div>
      </div>

      {/* Carga rápida CSV */}
      <CsvDropzoneBar
        loadedFileName={loadedCsvName}
        loadedItemCount={cart.length}
        onCsvParsed={handleCsvParsed}
      />

      {/* Layout Principal */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        <div className="xl:col-span-8 space-y-6">
          {/* PASO 1: CLIENTE */}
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
            title="Cliente Destinatario"
          />

          {/* PASO 2: ARTÍCULOS */}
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
          />
        </div>

        {/* RESUMEN LATERAL */}
        <div className="xl:col-span-4">
          <section className="sticky top-24 bg-white border-2 border-slate-900 p-5 sm:p-6 rounded-xl shadow-lg space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-black text-slate-900 flex items-center gap-2">
                <FileCheck2 size={20} className="text-emerald-600" />
                Resumen del Presupuesto
              </h2>
              <span className="px-2.5 py-1 rounded-md bg-emerald-700 text-white text-xs font-extrabold">
                No Fiscal
              </span>
            </div>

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

              <div className="flex justify-between items-center">
                <span className="text-slate-700 font-semibold">IVA incluido en el total</span>
                <span className="font-mono font-bold text-slate-900">
                  ${totalIvaArs.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            </div>

            <div className="bg-emerald-50 border-2 border-emerald-200 rounded-lg p-4 space-y-1">
              <p className="text-sm font-extrabold text-emerald-900">Total Estimado Final (ARS)</p>
              <p className="text-3xl font-black font-mono text-emerald-800 tracking-tight">
                ${totalPresupuesto.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </p>
            </div>

            {missingRequirements.length > 0 && (
              <div className="bg-slate-50 border border-slate-200 rounded-lg p-3.5 space-y-1">
                <p className="text-xs font-extrabold text-slate-700">Para generar el presupuesto falta:</p>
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

            <button
              type="button"
              onClick={() => createQuotationMutation.mutate()}
              disabled={!isReadyToEmit || createQuotationMutation.isPending}
              className="w-full bg-emerald-600 hover:bg-emerald-700 text-white py-4 px-5 font-black text-base rounded-lg transition-all disabled:bg-slate-200 disabled:text-slate-500 disabled:cursor-not-allowed shadow-md flex items-center justify-center gap-2.5 cursor-pointer"
            >
              {createQuotationMutation.isPending ? (
                <>
                  <Loader2 className="animate-spin" size={20} />
                  <span>Generando...</span>
                </>
              ) : (
                <>
                  <Calculator size={20} />
                  <span>Generar Presupuesto</span>
                </>
              )}
            </button>
          </section>
        </div>
      </div>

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

export default NewQuotationPage;
