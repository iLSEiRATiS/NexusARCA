import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Plus,
  Search,
  CheckCircle2,
  Clock,
  DollarSign,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';
import api from '../services/api';
import { currencyService } from '../services/currencyService';
import { SalesTable } from '../components/sales/SalesTable';
import { SaleDetailView } from '../components/sales/SaleDetailView';
import { ProcessBillingModal } from '../components/sales/ProcessBillingModal';
import ConfirmModal from '../components/ConfirmModal';
import { usePrivacy } from '../context/PrivacyContext';

type SaleStatusFilter = 'TODAS' | 'AUTORIZADAS' | 'PENDIENTES' | 'ANULADAS';

const PAGE_SIZE = 25;

const SalesPage = () => {
  const { isManagementUnlocked } = usePrivacy();
  const queryClient = useQueryClient();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<SaleStatusFilter>('TODAS');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedSaleId, setSelectedSaleId] = useState<number | null>(null);
  const [selectedSaleToProcess, setSelectedSaleToProcess] = useState<any | null>(null);
  const [saleToAnnul, setSaleToAnnul] = useState<any | null>(null);

  const { data: dolarRate } = useQuery({
    queryKey: ['dolar-bna'],
    queryFn: currencyService.getDolarOficial,
  });

  const { data, isLoading } = useQuery({
    queryKey: ['sales'],
    queryFn: async () => {
      const res = await api.get('/sales', { params: { limit: 1000 } });
      return res.data;
    },
  });

  const creditNoteMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await api.post(`/sales/${id}/credit-note`);
      return res.data;
    },
    onSuccess: (resData) => {
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setSaleToAnnul(null);
      const tipo = resData.tipo_comprobante === 'Factura A' ? 'A' : 'B';
      toast.success(`Nota de Crédito ${tipo} emitida correctamente`);
    },
    onError: (err: any) => {
      setSaleToAnnul(null);
      toast.error(err.response?.data?.message || 'Error al emitir nota de crédito');
    },
  });

  const sales = data?.data || [];

  const visibleSales = useMemo(() => {
    return sales.filter((s: any) => {
      if (!isManagementUnlocked) {
        const isInternalRemito = s.tipo_comprobante === 'Remito' && !s.cae;
        if (isInternalRemito) return false;
      }
      return true;
    });
  }, [sales, isManagementUnlocked]);

  // Si se bloquea Modo Gestión mientras ve un remito interno, volver al listado
  const selectedSale = useMemo(() => {
    if (!selectedSaleId) return null;
    return visibleSales.find((s: any) => s.id === selectedSaleId) || null;
  }, [visibleSales, selectedSaleId]);

  useEffect(() => {
    if (selectedSaleId && !selectedSale && !isLoading) {
      setSelectedSaleId(null);
    }
  }, [selectedSaleId, selectedSale, isLoading]);

  const filteredSales = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return visibleSales.filter((s: any) => {
      const isAnulada = s.estado_factura === 'ANULADA';
      const isRemitoEmitido =
        !isAnulada && !s.cae && s.tipo_comprobante === 'Remito' && s.estado_factura === 'FACTURADO';
      const isAutorizada = (Boolean(s.cae) || isRemitoEmitido) && !isAnulada;
      const isPendiente = !s.cae && !isRemitoEmitido && !isAnulada;

      if (statusFilter === 'AUTORIZADAS' && !isAutorizada) return false;
      if (statusFilter === 'PENDIENTES' && !isPendiente) return false;
      if (statusFilter === 'ANULADAS' && !isAnulada) return false;

      if (!term) return true;
      const razonSocial = (s.client?.razon_social || '').toLowerCase();
      const cuit = String(s.client?.cuit || '');
      const nro = String(s.nro_comprobante || '');
      return (
        razonSocial.includes(term) ||
        cuit.includes(term) ||
        nro.includes(term) ||
        String(s.id).includes(searchTerm.trim())
      );
    });
  }, [visibleSales, searchTerm, statusFilter]);

  const metrics = useMemo(() => {
    const totalArs = visibleSales.reduce(
      (acc: number, s: any) => acc + (s.estado_factura !== 'ANULADA' ? Number(s.total_real_ars || 0) : 0),
      0
    );
    const isRemitoDone = (s: any) =>
      !s.cae && s.tipo_comprobante === 'Remito' && s.estado_factura === 'FACTURADO' && s.estado_factura !== 'ANULADA';
    const autorizadasCount = visibleSales.filter(
      (s: any) => (Boolean(s.cae) || isRemitoDone(s)) && s.estado_factura !== 'ANULADA'
    ).length;
    const pendientesCount = visibleSales.filter(
      (s: any) => !s.cae && !isRemitoDone(s) && s.estado_factura !== 'ANULADA'
    ).length;
    const anuladasCount = visibleSales.filter((s: any) => s.estado_factura === 'ANULADA').length;
    return { totalArs, autorizadasCount, pendientesCount, anuladasCount };
  }, [visibleSales]);

  return (
    <div className="animate-fade-in space-y-6">
      {/* Vista Detalle de una Factura (Ventana Única) */}
      {selectedSale ? (
        <SaleDetailView
          sale={selectedSale}
          onClose={() => setSelectedSaleId(null)}
          onProcess={(sale) => setSelectedSaleToProcess(sale)}
          onRequestCreditNote={(sale) => setSaleToAnnul(sale)}
          isCreditNotePending={creditNoteMutation.isPending}
        />
      ) : (
        <>
          {/* Encabezado */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b-2 border-slate-900 pb-5">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                Facturas y Comprobantes
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                Hacé clic en cualquier comprobante para ver sus artículos, descargar el PDF o anularlo
              </p>
            </div>

            <Link
              to="/facturacion/nueva"
              className="w-full md:w-auto bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 rounded-lg font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors shrink-0"
            >
              <Plus size={18} />
              Nueva Factura
            </Link>
          </div>

          {/* Tarjetas Resumen */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-600">Total Facturado Activo</p>
                <p className="text-2xl font-black font-mono text-slate-900 mt-1">
                  ${metrics.totalArs.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </p>
              </div>
              <div className="w-11 h-11 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <DollarSign size={22} />
              </div>
            </div>

            <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-600">Autorizadas por ARCA</p>
                <p className="text-2xl font-black font-mono text-emerald-700 mt-1">
                  {metrics.autorizadasCount}{' '}
                  <span className="text-sm font-semibold text-slate-600">facturas</span>
                </p>
              </div>
              <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 size={22} />
              </div>
            </div>

            <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-600">Pendientes</p>
                <p className="text-2xl font-black font-mono text-amber-700 mt-1">
                  {metrics.pendientesCount}{' '}
                  <span className="text-sm font-semibold text-slate-600">operaciones</span>
                </p>
              </div>
              <div className="w-11 h-11 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Clock size={22} />
              </div>
            </div>
          </div>

          {/* Buscador + Filtros Claros */}
          <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-xs space-y-3">
            <div className="relative">
              <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
              <input
                type="text"
                placeholder="Buscar por cliente, CUIT o número de comprobante..."
                value={searchTerm}
                onChange={(e) => {
                  setSearchTerm(e.target.value);
                  setCurrentPage(1);
                }}
                className="w-full bg-slate-50 border-2 border-slate-300 focus:border-blue-600 focus:bg-white rounded-lg pl-12 pr-10 py-3 text-base font-semibold text-slate-900 outline-none transition-all placeholder:text-slate-500 placeholder:font-normal"
              />
              {searchTerm && (
                <button
                  type="button"
                  onClick={() => {
                    setSearchTerm('');
                    setCurrentPage(1);
                  }}
                  className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
                  title="Limpiar búsqueda"
                >
                  <X size={18} />
                </button>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: 'TODAS', label: `Todas (${visibleSales.length})` },
                  { id: 'AUTORIZADAS', label: `Autorizadas (${metrics.autorizadasCount})` },
                  { id: 'PENDIENTES', label: `Pendientes (${metrics.pendientesCount})` },
                  { id: 'ANULADAS', label: `Anuladas (${metrics.anuladasCount})` },
                ] as { id: SaleStatusFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.id);
                    setCurrentPage(1);
                  }}
                  className={`px-4 py-2 rounded-lg text-sm font-extrabold transition-all border cursor-pointer ${
                    statusFilter === tab.id
                      ? 'bg-slate-900 text-white border-slate-900 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Lista Limpia de Facturas con Paginación */}
          {(() => {
            const totalPages = Math.max(1, Math.ceil(filteredSales.length / PAGE_SIZE));
            const safePage = Math.min(currentPage, totalPages);
            const startIdx = (safePage - 1) * PAGE_SIZE;
            const paginatedSales = filteredSales.slice(startIdx, startIdx + PAGE_SIZE);

            return (
              <>
                <SalesTable
                  sales={paginatedSales}
                  isLoading={isLoading}
                  onSelectSale={(sale) => {
                    setSelectedSaleId(sale.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />

                {filteredSales.length > PAGE_SIZE && (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white border border-slate-200 px-5 py-3.5 rounded-xl shadow-xs">
                    <span className="text-sm font-semibold text-slate-600">
                      Mostrando{' '}
                      <strong className="text-slate-900">{startIdx + 1}</strong>–
                      <strong className="text-slate-900">
                        {Math.min(startIdx + PAGE_SIZE, filteredSales.length)}
                      </strong>{' '}
                      de <strong className="text-slate-900">{filteredSales.length}</strong> comprobantes
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={safePage <= 1}
                        onClick={() => {
                          setCurrentPage((p) => Math.max(1, p - 1));
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-extrabold text-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
                      >
                        <ChevronLeft size={16} /> Anterior
                      </button>
                      <span className="text-sm font-extrabold text-slate-800 px-2">
                        Página {safePage} de {totalPages}
                      </span>
                      <button
                        type="button"
                        disabled={safePage >= totalPages}
                        onClick={() => {
                          setCurrentPage((p) => Math.min(totalPages, p + 1));
                          window.scrollTo({ top: 0, behavior: 'smooth' });
                        }}
                        className="px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-sm font-extrabold text-slate-800 disabled:opacity-40 disabled:cursor-not-allowed inline-flex items-center gap-1 cursor-pointer"
                      >
                        Siguiente <ChevronRight size={16} />
                      </button>
                    </div>
                  </div>
                )}
              </>
            );
          })()}
        </>
      )}

      {/* Modal de Procesamiento / Emisión AFIP para pendientes */}
      <ProcessBillingModal
        isOpen={Boolean(selectedSaleToProcess)}
        sale={selectedSaleToProcess}
        dolarRate={dolarRate}
        onClose={() => setSelectedSaleToProcess(null)}
        onSuccess={() => setSelectedSaleToProcess(null)}
      />

      {/* Modal de Confirmación clara para Nota de Crédito */}
      <ConfirmModal
        isOpen={Boolean(saleToAnnul)}
        title="¿ANULAR FACTURA CON NOTA DE CRÉDITO?"
        message={
          saleToAnnul
            ? `Se emitirá una Nota de Crédito ${
                saleToAnnul.tipo_comprobante === 'Factura A' ? 'A' : 'B'
              } oficial ante ARCA para anular la factura ${
                saleToAnnul.nro_comprobante || `#${String(saleToAnnul.id).padStart(5, '0')}`
              } de ${saleToAnnul.client?.razon_social || 'el cliente'}. ¿Querés continuar?`
            : ''
        }
        onConfirm={() => {
          if (saleToAnnul) {
            creditNoteMutation.mutate(saleToAnnul.id);
          }
        }}
        onCancel={() => setSaleToAnnul(null)}
        confirmText="SÍ, EMITIR NOTA DE CRÉDITO"
        variant="danger"
      />
    </div>
  );
};

export default SalesPage;
