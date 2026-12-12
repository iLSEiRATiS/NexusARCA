import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Navigate } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Search,
  CheckCircle2,
  XCircle,
  Calculator,
  X,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

import api from '../services/api';
import { SalesTable } from '../components/sales/SalesTable';
import { SaleDetailView } from '../components/sales/SaleDetailView';
import ConfirmModal from '../components/ConfirmModal';
import { usePrivacy } from '../context/PrivacyContext';

type RemFilter = 'TODOS' | 'EMITIDOS' | 'ANULADOS';

const PAGE_SIZE = 25;

const formatPesos = (val: number) =>
  `$${Number(val || 0).toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;

const QuotationsPage = () => {
  const { isManagementUnlocked } = usePrivacy();
  const queryClient = useQueryClient();

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<RemFilter>('TODOS');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedRemId, setSelectedRemId] = useState<number | null>(null);
  const [remToAnnul, setRemToAnnul] = useState<any | null>(null);

  const { data, isLoading } = useQuery({
    queryKey: ['sales'],
    queryFn: async () => {
      const res = await api.get('/sales', { params: { limit: 1000 } });
      return res.data;
    },
    enabled: isManagementUnlocked,
  });

  const annulRemMutation = useMutation({
    mutationFn: async (id: number) => {
      const res = await api.post(`/sales/${id}/annul-remito`);
      return res.data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client'] });
      setRemToAnnul(null);
      toast.success('Comprobante REM anulado y saldo interno revertido');
    },
    onError: (err: any) => {
      setRemToAnnul(null);
      toast.error(err.response?.data?.message || 'Error al anular comprobante REM');
    },
  });

  const sales = data?.data || [];

  // Presupuestos: muestra exclusivamente todos los comprobantes REM (sin IVA / fuera de ARCA)
  const remSales = useMemo(() => {
    return sales.filter((s: any) => s.tipo_comprobante === 'Remito');
  }, [sales]);

  const selectedRem = useMemo(() => {
    if (!selectedRemId) return null;
    return remSales.find((s: any) => s.id === selectedRemId) || null;
  }, [remSales, selectedRemId]);

  useEffect(() => {
    if (selectedRemId && !selectedRem && !isLoading) {
      setSelectedRemId(null);
    }
  }, [selectedRemId, selectedRem, isLoading]);

  const metrics = useMemo(() => {
    let emitidosArs = 0;
    let anuladosArs = 0;
    let emitidosCount = 0;
    let anuladosCount = 0;

    for (const s of remSales) {
      const amount = Number(s.total_real_ars || 0);
      if (s.estado_factura === 'ANULADA') {
        anuladosCount += 1;
        anuladosArs += amount;
      } else {
        emitidosCount += 1;
        emitidosArs += amount;
      }
    }

    return {
      totalCount: remSales.length,
      emitidosArs,
      anuladosArs,
      emitidosCount,
      anuladosCount,
    };
  }, [remSales]);

  const filteredRems = useMemo(() => {
    const term = searchTerm.trim().toLowerCase();
    return remSales.filter((s: any) => {
      const isAnulado = s.estado_factura === 'ANULADA';
      const isEmitido = !isAnulado;

      if (statusFilter === 'EMITIDOS' && !isEmitido) return false;
      if (statusFilter === 'ANULADOS' && !isAnulado) return false;

      if (!term) return true;
      const razonSocial = (s.client?.razon_social || '').toLowerCase();
      const cuit = String(s.client?.cuit || '');
      const nro = String(s.nro_comprobante || '').toLowerCase();
      return (
        razonSocial.includes(term) ||
        cuit.includes(term) ||
        nro.includes(term) ||
        String(s.id).includes(searchTerm.trim())
      );
    });
  }, [remSales, searchTerm, statusFilter]);

  // Sin Modo Gestión (PIN) no se permite acceder a Presupuestos
  if (!isManagementUnlocked) {
    return <Navigate to="/facturacion" replace />;
  }

  return (
    <div className="animate-fade-in space-y-6">
      {/* Ventana Única de un Presupuesto (REM) */}
      {selectedRem ? (
        <SaleDetailView
          sale={selectedRem}
          onClose={() => setSelectedRemId(null)}
          onRequestAnnulRemito={(sale) => setRemToAnnul(sale)}
          isAnnulRemitoPending={annulRemMutation.isPending}
          backLabel="Volver a Presupuestos"
        />
      ) : (
        <>
          {/* Encabezado limpio (creación centralizada únicamente en "+ Nueva Factura" del header) */}
          <div className="border-b-2 border-slate-900 pb-5">
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Presupuestos
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Listado de comprobantes REM (sin IVA). Hacé clic en cualquiera para ver sus artículos, descargar el PDF o anularlo. Para crear uno nuevo usá el botón azul <strong>+ Nueva Factura</strong> de arriba y elegí <strong>Presupuesto</strong>.
            </p>
          </div>

          {/* Tarjetas Resumen */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-600">Total Emitido Vigente (sin IVA)</p>
                <p className="text-2xl font-black font-mono text-slate-900 mt-1">
                  {formatPesos(metrics.emitidosArs)}
                </p>
              </div>
              <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <Calculator size={22} />
              </div>
            </div>

            <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-600">Presupuestos Emitidos</p>
                <p className="text-2xl font-black font-mono text-emerald-700 mt-1">
                  {metrics.emitidosCount}{' '}
                  <span className="text-sm font-semibold text-slate-600">vigentes</span>
                </p>
              </div>
              <div className="w-11 h-11 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                <CheckCircle2 size={22} />
              </div>
            </div>

            <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-600">Presupuestos Anulados</p>
                <p className="text-2xl font-black font-mono text-red-700 mt-1">
                  {metrics.anuladosCount}{' '}
                  <span className="text-sm font-semibold text-slate-600">anulados</span>
                </p>
              </div>
              <div className="w-11 h-11 rounded-full bg-red-50 text-red-600 flex items-center justify-center shrink-0">
                <XCircle size={22} />
              </div>
            </div>
          </div>

          {/* Buscador + 3 Filtros Claros y Simétricos con Facturas ARCA */}
          <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-xs space-y-3">
            <div className="relative">
              <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
              <input
                type="text"
                placeholder="Buscar presupuesto REM por cliente, CUIT o número (ej: REM-13)..."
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
                  { id: 'TODOS', label: `Todos (${metrics.totalCount})` },
                  { id: 'EMITIDOS', label: `Emitidos (${formatPesos(metrics.emitidosArs)})` },
                  { id: 'ANULADOS', label: `Anulados (${formatPesos(metrics.anuladosArs)})` },
                ] as { id: RemFilter; label: string }[]
              ).map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => {
                    setStatusFilter(tab.id);
                    setCurrentPage(1);
                  }}
                  className={`px-4 py-2.5 rounded-lg text-sm font-extrabold transition-all border cursor-pointer ${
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

          {/* Lista Limpia de Presupuestos REM con Paginación */}
          {(() => {
            const totalPages = Math.max(1, Math.ceil(filteredRems.length / PAGE_SIZE));
            const safePage = Math.min(currentPage, totalPages);
            const startIdx = (safePage - 1) * PAGE_SIZE;
            const paginatedRems = filteredRems.slice(startIdx, startIdx + PAGE_SIZE);

            return (
              <>
                <SalesTable
                  sales={paginatedRems}
                  isLoading={isLoading}
                  emptyTitle="No se encontraron presupuestos (REM)"
                  emptySubtitle="Probá cambiando el filtro de búsqueda o emití uno nuevo desde el botón azul «+ Nueva Factura» eligiendo Presupuesto."
                  onSelectSale={(sale) => {
                    setSelectedRemId(sale.id);
                    window.scrollTo({ top: 0, behavior: 'smooth' });
                  }}
                />

                {filteredRems.length > PAGE_SIZE && (
                  <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white border border-slate-200 px-5 py-3.5 rounded-xl shadow-xs">
                    <span className="text-sm font-semibold text-slate-600">
                      Mostrando{' '}
                      <strong className="text-slate-900">{startIdx + 1}</strong>–
                      <strong className="text-slate-900">
                        {Math.min(startIdx + PAGE_SIZE, filteredRems.length)}
                      </strong>{' '}
                      de <strong className="text-slate-900">{filteredRems.length}</strong> comprobantes REM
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

      {/* Modal de Confirmación clara para anular un REM */}
      <ConfirmModal
        isOpen={Boolean(remToAnnul)}
        title="¿ANULAR PRESUPUESTO (REM)?"
        message={
          remToAnnul
            ? `Se anulará el comprobante ${
                remToAnnul.nro_comprobante || `REM-${String(remToAnnul.id).padStart(5, '0')}`
              } de ${
                remToAnnul.client?.razon_social || 'el cliente'
              } por ${formatPesos(remToAnnul.total_real_ars)} y se revertirá de su saldo interno. ¿Querés continuar?`
            : ''
        }
        onConfirm={() => {
          if (remToAnnul) {
            annulRemMutation.mutate(remToAnnul.id);
          }
        }}
        onCancel={() => setRemToAnnul(null)}
        confirmText="SÍ, ANULAR COMPROBANTE REM"
        variant="danger"
      />
    </div>
  );
};

export default QuotationsPage;
