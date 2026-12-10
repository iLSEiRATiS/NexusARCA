import { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { toast } from 'sonner';
import {
  Plus,
  Search,
  FileText,
  FileDown,
  Check,
  X,
  Clock,
  CheckCircle2,
  XCircle,
  Calculator,
  ChevronLeft,
  ChevronRight,
} from 'lucide-react';

import { quotationService } from '../services/quotationService';
import type { Quotation } from '../services/quotationService';
import { generateQuotationPDF } from '../services/pdfService';
import { TableSkeleton } from '../components/Skeletons';
import ConfirmModal from '../components/ConfirmModal';
import { QuotationDetailView } from '../components/quotations/QuotationDetailView';

const formatPesos = (val: number) =>
  `$${Number(val || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const PAGE_SIZE = 25;

const QuotationsPage = () => {
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<string>('TODOS');
  const [currentPage, setCurrentPage] = useState(1);
  const [selectedQuotationId, setSelectedQuotationId] = useState<number | null>(null);

  const [deleteConfirm, setDeleteConfirm] = useState<{ isOpen: boolean; quotationId: number | null }>({
    isOpen: false,
    quotationId: null,
  });

  const [convertConfirm, setConvertConfirm] = useState<{
    isOpen: boolean;
    quotation: Quotation | null;
    tipoComprobante: string;
  }>({
    isOpen: false,
    quotation: null,
    tipoComprobante: 'Factura A',
  });

  const { data, isLoading } = useQuery({
    queryKey: ['quotations'],
    queryFn: () => quotationService.getAll(1, 1000),
  });

  const quotations: Quotation[] = data?.data || [];

  const selectedQuotation = useMemo(() => {
    if (!selectedQuotationId) return null;
    return quotations.find((q) => q.id === selectedQuotationId) || null;
  }, [quotations, selectedQuotationId]);

  useEffect(() => {
    if (selectedQuotationId && !selectedQuotation && !isLoading) {
      setSelectedQuotationId(null);
    }
  }, [selectedQuotationId, selectedQuotation, isLoading]);

  const updateStatusMutation = useMutation({
    mutationFn: ({ id, estado }: { id: number; estado: Quotation['estado'] }) =>
      quotationService.updateStatus(id, estado),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      toast.success('Estado del presupuesto actualizado');
    },
    onError: () => toast.error('Error al actualizar estado'),
  });

  const convertToSaleMutation = useMutation({
    mutationFn: ({ id, tipo_comprobante }: { id: number; tipo_comprobante: string }) =>
      quotationService.convertToSale(id, { tipo_comprobante }),
    onSuccess: (_data, variables) => {
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      queryClient.invalidateQueries({ queryKey: ['sales'] });
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client'] });
      setConvertConfirm({ isOpen: false, quotation: null, tipoComprobante: 'Factura A' });
      toast.success(
        variables.tipo_comprobante === 'Remito'
          ? 'Presupuesto convertido a Remito Interno (REM) sin IVA y cargado al cliente'
          : 'Presupuesto convertido a factura correctamente'
      );
    },
    onError: (err: any) => {
      setConvertConfirm({ isOpen: false, quotation: null, tipoComprobante: 'Factura A' });
      toast.error(err.response?.data?.message || 'Error al convertir presupuesto');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: number) => quotationService.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['quotations'] });
      setDeleteConfirm({ isOpen: false, quotationId: null });
      setSelectedQuotationId(null);
      toast.success('Presupuesto eliminado');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Error al eliminar presupuesto');
    },
  });

  const filteredQuotations = useMemo(() => {
    const searchLower = searchTerm.trim().toLowerCase();
    return quotations.filter((q: Quotation) => {
      const razonSocial = (q.client?.razon_social || '').toLowerCase();
      const cuit = String(q.client?.cuit || '');
      const matchesSearch =
        !searchLower ||
        razonSocial.includes(searchLower) ||
        cuit.includes(searchTerm.trim()) ||
        String(q.id).includes(searchTerm.trim());

      const matchesStatus = filterStatus === 'TODOS' || q.estado === filterStatus;
      return matchesSearch && matchesStatus;
    });
  }, [quotations, searchTerm, filterStatus]);

  const totalPages = Math.max(1, Math.ceil(filteredQuotations.length / PAGE_SIZE));
  const safePage = Math.min(currentPage, totalPages);
  const startIdx = (safePage - 1) * PAGE_SIZE;
  const paginatedQuotations = filteredQuotations.slice(startIdx, startIdx + PAGE_SIZE);

  const metrics = useMemo(() => {
    const pendientes = quotations.filter((q) => q.estado === 'PENDIENTE').length;
    const aceptados = quotations.filter((q) => q.estado === 'ACEPTADO').length;
    const convertidos = quotations.filter((q) => q.estado === 'CONVERTIDO').length;
    const rechazados = quotations.filter((q) => q.estado === 'RECHAZADO').length;
    const totalEstimadoArs = quotations
      .filter((q) => q.estado !== 'RECHAZADO')
      .reduce((acc, q) => acc + Number(q.total_real_ars || 0), 0);
    return { pendientes, aceptados, convertidos, rechazados, totalEstimadoArs };
  }, [quotations]);

  const getStatusBadge = (estado: Quotation['estado']) => {
    switch (estado) {
      case 'PENDIENTE':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-extrabold bg-amber-100 text-amber-900">
            <Clock size={14} /> Pendiente
          </span>
        );
      case 'ACEPTADO':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-extrabold bg-blue-100 text-blue-800">
            <CheckCircle2 size={14} /> Aceptado
          </span>
        );
      case 'CONVERTIDO':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-extrabold bg-emerald-100 text-emerald-800">
            <Check size={14} /> Facturado
          </span>
        );
      case 'RECHAZADO':
        return (
          <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs font-extrabold bg-slate-200 text-slate-700">
            <XCircle size={14} /> Rechazado
          </span>
        );
      default:
        return (
          <span className="px-3 py-1 rounded-md text-xs font-extrabold bg-slate-100 text-slate-700">
            {estado}
          </span>
        );
    }
  };

  if (isLoading) {
    return (
      <div className="p-6 md:p-10 space-y-6">
        <TableSkeleton />
      </div>
    );
  }

  return (
    <div className="animate-fade-in space-y-6">
      {/* Ventana Única de un Presupuesto */}
      {selectedQuotation ? (
        <QuotationDetailView
          quotation={selectedQuotation}
          onClose={() => setSelectedQuotationId(null)}
          onUpdateStatus={(id, estado) => updateStatusMutation.mutate({ id, estado })}
          onRequestConvert={(quotation, tipoComprobante) =>
            setConvertConfirm({ isOpen: true, quotation, tipoComprobante })
          }
          onRequestDelete={(id) => setDeleteConfirm({ isOpen: true, quotationId: id })}
          isStatusPending={updateStatusMutation.isPending}
          isConvertPending={convertToSaleMutation.isPending}
        />
      ) : (
        <>
          {/* Encabezado */}
          <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b-2 border-slate-900 pb-5">
            <div>
              <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
                Presupuestos
              </h1>
              <p className="text-sm text-slate-600 mt-0.5">
                Hacé clic en cualquier presupuesto para ver sus artículos, descargar el PDF o pasarlo a factura
              </p>
            </div>

            <Link
              to="/cotizaciones/nueva"
              className="w-full md:w-auto bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-3 rounded-lg font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors shrink-0"
            >
              <Plus size={18} />
              Nuevo Presupuesto
            </Link>
          </div>

          {/* Tarjetas Resumen */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-600">Total Estimado Activo</p>
                <p className="text-2xl font-black font-mono text-slate-900 mt-1">
                  {formatPesos(metrics.totalEstimadoArs)}
                </p>
              </div>
              <div className="w-11 h-11 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <Calculator size={22} />
              </div>
            </div>

            <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-600">Pendientes</p>
                <p className="text-2xl font-black font-mono text-amber-700 mt-1">
                  {metrics.pendientes}{' '}
                  <span className="text-sm font-semibold text-slate-600">presupuestos</span>
                </p>
              </div>
              <div className="w-11 h-11 rounded-full bg-amber-50 text-amber-600 flex items-center justify-center shrink-0">
                <Clock size={22} />
              </div>
            </div>

            <div className="bg-white border border-slate-200 p-5 rounded-xl shadow-xs flex items-center justify-between">
              <div>
                <p className="text-sm font-bold text-slate-600">Aceptados para Facturar</p>
                <p className="text-2xl font-black font-mono text-blue-700 mt-1">
                  {metrics.aceptados}{' '}
                  <span className="text-sm font-semibold text-slate-600">listos</span>
                </p>
              </div>
              <div className="w-11 h-11 rounded-full bg-blue-50 text-blue-600 flex items-center justify-center shrink-0">
                <CheckCircle2 size={22} />
              </div>
            </div>
          </div>

          {/* Buscador + Filtros Claros */}
          <div className="bg-white border border-slate-200 p-4 rounded-xl shadow-xs space-y-3">
            <div className="relative">
              <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
              <input
                type="text"
                placeholder="Buscar presupuesto por cliente, CUIT o número..."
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
              {[
                { id: 'TODOS', label: `Todos (${quotations.length})` },
                { id: 'PENDIENTE', label: `Pendientes (${metrics.pendientes})` },
                { id: 'ACEPTADO', label: `Aceptados (${metrics.aceptados})` },
                { id: 'CONVERTIDO', label: `Facturados (${metrics.convertidos})` },
                { id: 'RECHAZADO', label: `Rechazados (${metrics.rechazados})` },
              ].map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setFilterStatus(s.id);
                    setCurrentPage(1);
                  }}
                  className={`px-4 py-2 text-sm font-extrabold rounded-lg transition-all border cursor-pointer ${
                    filterStatus === s.id
                      ? 'bg-slate-900 border-slate-900 text-white shadow-xs'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          {/* Lista Limpia de Presupuestos */}
          <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
            {filteredQuotations.length === 0 ? (
              <div className="py-14 px-6 text-center space-y-2">
                <FileText size={40} className="text-slate-400 mx-auto" />
                <p className="text-lg font-extrabold text-slate-800">
                  No se encontraron presupuestos
                </p>
                <p className="text-sm text-slate-600">
                  {searchTerm || filterStatus !== 'TODOS'
                    ? 'Probá quitando los filtros de búsqueda.'
                    : 'Creá tu primer presupuesto usando el botón "+ Nuevo Presupuesto".'}
                </p>
              </div>
            ) : (
              <>
                {/* Vista Escritorio */}
                <div className="hidden lg:block overflow-x-auto">
                  <table className="w-full text-left border-collapse">
                    <thead>
                      <tr className="bg-slate-900 text-white text-sm font-extrabold">
                        <th className="py-4 px-6">Número / Fecha</th>
                        <th className="py-4 px-4">Cliente</th>
                        <th className="py-4 px-4 text-center">Estado</th>
                        <th className="py-4 px-4 text-right">Total Estimado</th>
                        <th className="py-4 px-6 text-right w-56">Acciones</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-200">
                      {paginatedQuotations.map((q: Quotation) => (
                        <tr
                          key={q.id}
                          onClick={() => {
                            setSelectedQuotationId(q.id);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="hover:bg-blue-50/50 transition-colors cursor-pointer group"
                        >
                          <td className="py-4 px-6">
                            <div className="font-mono font-black text-slate-900 text-base">
                              #{String(q.id).padStart(5, '0')}
                            </div>
                            <div className="text-sm text-slate-600 mt-0.5">
                              {new Date(q.fecha).toLocaleDateString('es-AR')}
                            </div>
                          </td>

                          <td className="py-4 px-4">
                            <div className="font-black text-slate-900 text-base group-hover:text-blue-700 transition-colors">
                              {q.client?.razon_social}
                            </div>
                            <div className="text-sm text-slate-600 font-mono mt-0.5">
                              CUIT: {q.client?.cuit || 'Sin CUIT'}
                            </div>
                          </td>

                          <td className="py-4 px-4 text-center">
                            {getStatusBadge(q.estado)}
                          </td>

                          <td className="py-4 px-4 text-right">
                            <span className="font-mono font-black text-base text-slate-900">
                              {formatPesos(q.total_real_ars)}
                            </span>
                          </td>

                          <td className="py-4 px-6 text-right" onClick={(e) => e.stopPropagation()}>
                            <div className="flex items-center justify-end gap-2">
                              <button
                                type="button"
                                onClick={() => generateQuotationPDF(q)}
                                className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 rounded-lg font-extrabold text-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                                title="Descargar PDF"
                              >
                                <FileDown size={16} />
                                PDF
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedQuotationId(q.id);
                                  window.scrollTo({ top: 0, behavior: 'smooth' });
                                }}
                                className="px-4 py-2 bg-slate-900 group-hover:bg-blue-600 text-white rounded-lg font-extrabold text-sm inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                              >
                                Ver
                                <ChevronRight size={16} />
                              </button>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Vista Móvil / Tablet */}
                <div className="lg:hidden divide-y divide-slate-200">
                  {paginatedQuotations.map((q: Quotation) => (
                    <div
                      key={q.id}
                      onClick={() => {
                        setSelectedQuotationId(q.id);
                        window.scrollTo({ top: 0, behavior: 'smooth' });
                      }}
                      className="p-5 space-y-3.5 hover:bg-blue-50/40 transition-colors cursor-pointer"
                    >
                      <div className="flex justify-between items-start gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-black text-slate-900 text-base">
                              #{String(q.id).padStart(5, '0')}
                            </span>
                            {getStatusBadge(q.estado)}
                          </div>
                          <p className="font-black text-slate-900 text-base mt-1.5 leading-tight">
                            {q.client?.razon_social}
                          </p>
                          <p className="text-sm text-slate-600 mt-0.5">
                            {new Date(q.fecha).toLocaleDateString('es-AR')}
                          </p>
                        </div>

                        <div className="text-right shrink-0">
                          <p className="font-mono font-black text-lg text-slate-900">
                            {formatPesos(q.total_real_ars)}
                          </p>
                        </div>
                      </div>

                      <div className="grid grid-cols-2 gap-2.5 pt-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => generateQuotationPDF(q)}
                          className="py-2.5 px-3 bg-emerald-50 hover:bg-emerald-600 text-emerald-800 hover:text-white border border-emerald-200 rounded-lg font-extrabold text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        >
                          <FileDown size={16} />
                          Descargar PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setSelectedQuotationId(q.id);
                            window.scrollTo({ top: 0, behavior: 'smooth' });
                          }}
                          className="py-2.5 px-3 bg-slate-900 hover:bg-blue-600 text-white rounded-lg font-extrabold text-sm flex items-center justify-center gap-1 transition-colors cursor-pointer"
                        >
                          Ver detalle
                          <ChevronRight size={16} />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>

          {filteredQuotations.length > PAGE_SIZE && (
            <div className="flex flex-col sm:flex-row items-center justify-between gap-3 bg-white border border-slate-200 px-5 py-3.5 rounded-xl shadow-xs">
              <span className="text-sm font-semibold text-slate-600">
                Mostrando <strong className="text-slate-900">{startIdx + 1}</strong>–
                <strong className="text-slate-900">
                  {Math.min(startIdx + PAGE_SIZE, filteredQuotations.length)}
                </strong>{' '}
                de <strong className="text-slate-900">{filteredQuotations.length}</strong> presupuestos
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
      )}

      {/* Modal Confirmación Conversión a Factura o Remito */}
      <ConfirmModal
        isOpen={convertConfirm.isOpen}
        title={
          convertConfirm.tipoComprobante === 'Remito'
            ? '¿CONVERTIR A REMITO INTERNO (REM)?'
            : `¿CONVERTIR A ${convertConfirm.tipoComprobante.toUpperCase()}?`
        }
        message={
          convertConfirm.quotation
            ? convertConfirm.tipoComprobante === 'Remito'
              ? `Se generará un Remito Interno (REM) sin IVA para ${
                  convertConfirm.quotation.client?.razon_social || 'el cliente'
                } por el importe neto (${formatPesos(
                  (convertConfirm.quotation.items || []).reduce(
                    (acc: number, it: any) => acc + Number(it.cantidad || 0) * Number(it.precio_unitario_ars || 0),
                    0
                  )
                )}) y se cargará en su saldo interno (sin envío a ARCA). ¿Querés continuar?`
              : `Se emitirá una ${convertConfirm.tipoComprobante} oficial ante ARCA para ${
                  convertConfirm.quotation.client?.razon_social || 'el cliente'
                } por ${formatPesos(convertConfirm.quotation.total_real_ars)}. ¿Querés continuar?`
            : ''
        }
        onConfirm={() => {
          if (convertConfirm.quotation) {
            convertToSaleMutation.mutate({
              id: convertConfirm.quotation.id,
              tipo_comprobante: convertConfirm.tipoComprobante,
            });
          }
        }}
        onCancel={() =>
          setConvertConfirm({ isOpen: false, quotation: null, tipoComprobante: 'Factura A' })
        }
        confirmText={
          convertConfirm.tipoComprobante === 'Remito'
            ? 'SÍ, GENERAR REMITO (REM)'
            : `SÍ, EMITIR ${convertConfirm.tipoComprobante.toUpperCase()}`
        }
      />

      {/* Modal Confirmación Eliminación */}
      <ConfirmModal
        isOpen={deleteConfirm.isOpen}
        title="¿ELIMINAR PRESUPUESTO?"
        message="Se borrará este presupuesto permanentemente. Esta acción no se puede deshacer."
        onConfirm={() => deleteConfirm.quotationId && deleteMutation.mutate(deleteConfirm.quotationId)}
        onCancel={() => setDeleteConfirm({ isOpen: false, quotationId: null })}
        confirmText="SÍ, ELIMINAR"
        variant="danger"
      />
    </div>
  );
};

export default QuotationsPage;
