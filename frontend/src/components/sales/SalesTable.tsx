import {
  Loader2,
  CheckCircle2,
  XCircle,
  FileDown,
  Clock,
  AlertCircle,
  ChevronRight,
} from 'lucide-react';
import { generateSalePDF } from '../../services/pdfService';
import { formatPresupuestoCode } from '../../utils/format';

interface SalesTableProps {
  sales: any[];
  isLoading: boolean;
  onSelectSale: (sale: any) => void;
  emptyTitle?: string;
  emptySubtitle?: string;
}

const formatPesos = (val: number) =>
  `$${Number(val || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const SalesTable = ({
  sales,
  isLoading,
  onSelectSale,
  emptyTitle = 'No se encontraron facturas',
  emptySubtitle = 'Probá cambiando el filtro o creá una nueva desde el botón azul «+ Nueva Factura» de arriba.',
}: SalesTableProps) => {
  const getTipoBadge = (tipo: string = '', isAnulada: boolean) => {
    if (isAnulada) return 'bg-red-50 text-red-800 border-red-200';
    if (tipo.includes('Factura A')) return 'bg-blue-50 text-blue-800 border-blue-200';
    if (tipo.includes('Factura B')) return 'bg-slate-100 text-slate-800 border-slate-300';
    if (tipo.includes('Remito')) return 'bg-emerald-50 text-emerald-800 border-emerald-200';
    return 'bg-slate-50 text-slate-700 border-slate-200';
  };

  const getTipoLabel = (tipo: string = '') => {
    if (tipo === 'Remito') return 'Presupuesto';
    return tipo || 'Comprobante';
  };

  if (isLoading) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-16 text-center shadow-xs space-y-2">
        <Loader2 className="animate-spin inline-block text-blue-600" size={34} />
        <p className="text-base font-bold text-slate-600">Cargando facturas...</p>
      </div>
    );
  }

  if (sales.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-14 text-center shadow-xs space-y-2">
        <AlertCircle size={38} className="text-slate-400 mx-auto" />
        <p className="text-lg font-extrabold text-slate-800">{emptyTitle}</p>
        <p className="text-sm text-slate-600">{emptySubtitle}</p>
      </div>
    );
  }

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
      {/* Vista Escritorio */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-900 text-white text-sm font-extrabold">
              <th className="py-4 px-6">Comprobante / Fecha</th>
              <th className="py-4 px-4">Cliente</th>
              <th className="py-4 px-4 text-center">Estado</th>
              <th className="py-4 px-4 text-right">Total (ARS)</th>
              <th className="py-4 px-6 text-right w-56">Acciones</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {sales.map((sale: any) => {
              const isAnulada = sale.estado_factura === 'ANULADA';
              const isAutorizada = Boolean(sale.cae);
              const isRemitoEmitido =
                !isAnulada && !isAutorizada && sale.tipo_comprobante === 'Remito' && sale.estado_factura === 'FACTURADO';

              return (
                <tr
                  key={sale.id}
                  onClick={() => onSelectSale(sale)}
                  className="hover:bg-blue-50/50 transition-colors cursor-pointer group"
                >
                  {/* Comprobante / Fecha */}
                  <td className="py-4 px-6">
                    <div className="flex items-center gap-2">
                      <span className={`px-2.5 py-0.5 border text-xs font-extrabold rounded-md ${getTipoBadge(sale.tipo_comprobante, isAnulada)}`}>
                        {getTipoLabel(sale.tipo_comprobante)}
                      </span>
                      <span className="font-mono font-black text-slate-900 text-sm">
                        {sale.tipo_comprobante === 'Remito'
                          ? `N° ${formatPresupuestoCode(sale.nro_comprobante, sale.id)}`
                          : sale.nro_comprobante
                            ? `N° ${sale.nro_comprobante}`
                            : `#${String(sale.id).padStart(5, '0')}`}
                      </span>
                    </div>
                    <div className="text-sm text-slate-600 mt-1">
                      {new Date(sale.fecha).toLocaleDateString('es-AR', {
                        day: '2-digit',
                        month: '2-digit',
                        year: 'numeric',
                      })}
                    </div>
                  </td>

                  {/* Cliente */}
                  <td className="py-4 px-4">
                    <div className="font-black text-slate-900 text-base group-hover:text-blue-700 transition-colors">
                      {sale.client?.razon_social || 'Consumidor Final'}
                    </div>
                    <div className="text-sm text-slate-600 font-mono mt-0.5">
                      CUIT: {sale.client?.cuit || 'Sin CUIT'}
                    </div>
                  </td>

                  {/* Estado */}
                  <td className="py-4 px-4 text-center">
                    {isAnulada ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-red-100 text-red-800 text-xs font-extrabold">
                        <XCircle size={14} /> Anulada
                      </span>
                    ) : isAutorizada ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-100 text-emerald-800 text-xs font-extrabold">
                        <CheckCircle2 size={14} /> Emitida
                      </span>
                    ) : isRemitoEmitido ? (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-emerald-100 text-emerald-800 text-xs font-extrabold">
                        <CheckCircle2 size={14} /> Emitido
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md bg-amber-100 text-amber-900 text-xs font-extrabold">
                        <Clock size={14} /> Pendiente
                      </span>
                    )}
                  </td>

                  {/* Total */}
                  <td className="py-4 px-4 text-right">
                    <span className={`font-mono font-black text-base ${isAnulada ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                      {formatPesos(sale.total_real_ars)}
                    </span>
                  </td>

                  {/* 2 acciones limpias: PDF rápido + Ver detalle */}
                  <td className="py-4 px-6 text-right" onClick={(e) => e.stopPropagation()}>
                    <div className="flex items-center justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => generateSalePDF(sale)}
                        className="px-3.5 py-2 bg-blue-50 hover:bg-blue-600 text-blue-800 hover:text-white border border-blue-200 rounded-lg font-extrabold text-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                        title="Descargar PDF"
                      >
                        <FileDown size={16} />
                        PDF
                      </button>

                      <button
                        type="button"
                        onClick={() => onSelectSale(sale)}
                        className="px-4 py-2 bg-slate-900 group-hover:bg-blue-600 text-white rounded-lg font-extrabold text-sm inline-flex items-center gap-1 transition-colors cursor-pointer whitespace-nowrap"
                      >
                        Ver
                        <ChevronRight size={16} />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Vista Móvil / Tablet */}
      <div className="lg:hidden divide-y divide-slate-200">
        {sales.map((sale: any) => {
          const isAnulada = sale.estado_factura === 'ANULADA';
          const isAutorizada = Boolean(sale.cae);
          const isRemitoEmitido =
            !isAnulada && !isAutorizada && sale.tipo_comprobante === 'Remito' && sale.estado_factura === 'FACTURADO';

          return (
            <div
              key={sale.id}
              onClick={() => onSelectSale(sale)}
              className="p-5 space-y-3.5 hover:bg-blue-50/40 transition-colors cursor-pointer"
            >
              <div className="flex justify-between items-start gap-3">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`px-2.5 py-0.5 border text-xs font-extrabold rounded-md ${getTipoBadge(sale.tipo_comprobante, isAnulada)}`}>
                      {getTipoLabel(sale.tipo_comprobante)}
                    </span>
                    <span className="font-mono font-black text-slate-900 text-sm">
                      {sale.tipo_comprobante === 'Remito'
                        ? `N° ${formatPresupuestoCode(sale.nro_comprobante, sale.id)}`
                        : sale.nro_comprobante
                          ? `N° ${sale.nro_comprobante}`
                          : `#${String(sale.id).padStart(5, '0')}`}
                    </span>
                  </div>
                  <p className="font-black text-slate-900 text-base mt-1.5 leading-tight">
                    {sale.client?.razon_social || 'Consumidor Final'}
                  </p>
                  <p className="text-sm text-slate-600 mt-0.5">
                    {new Date(sale.fecha).toLocaleDateString('es-AR')}
                  </p>
                </div>

                <div className="text-right shrink-0">
                  <p className={`font-mono font-black text-lg ${isAnulada ? 'text-slate-400 line-through' : 'text-slate-900'}`}>
                    {formatPesos(sale.total_real_ars)}
                  </p>
                  <div className="mt-1">
                    {isAnulada ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-100 text-red-800 text-xs font-extrabold">
                        Anulada
                      </span>
                    ) : isAutorizada ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-xs font-extrabold">
                        Emitida
                      </span>
                    ) : isRemitoEmitido ? (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-100 text-emerald-800 text-xs font-extrabold">
                        Emitido
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-100 text-amber-900 text-xs font-extrabold">
                        Pendiente
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2.5 pt-1" onClick={(e) => e.stopPropagation()}>
                <button
                  type="button"
                  onClick={() => generateSalePDF(sale)}
                  className="py-2.5 px-3 bg-blue-50 hover:bg-blue-600 text-blue-800 hover:text-white border border-blue-200 rounded-lg font-extrabold text-sm flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <FileDown size={16} />
                  Descargar PDF
                </button>
                <button
                  type="button"
                  onClick={() => onSelectSale(sale)}
                  className="py-2.5 px-3 bg-slate-900 hover:bg-blue-600 text-white rounded-lg font-extrabold text-sm flex items-center justify-center gap-1 transition-colors cursor-pointer"
                >
                  Ver detalle
                  <ChevronRight size={16} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
