import React from 'react';
import {
  ArrowLeft,
  FileDown,
  CheckCircle2,
  XCircle,
  Clock,
  Check,
  PackageOpen,
  Trash2,
  ArrowRight,
  Loader2,
  DollarSign,
} from 'lucide-react';
import type { Quotation } from '../../services/quotationService';
import { generateQuotationPDF } from '../../services/pdfService';
import { usePrivacy } from '../../context/PrivacyContext';

interface QuotationDetailViewProps {
  quotation: Quotation;
  onClose: () => void;
  onUpdateStatus: (id: number, estado: Quotation['estado']) => void;
  onRequestConvert: (quotation: Quotation, tipoComprobante: string) => void;
  onRequestDelete: (id: number) => void;
  isStatusPending?: boolean;
  isConvertPending?: boolean;
}

const formatPesos = (val: number) =>
  `$${Number(val || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const QuotationDetailView: React.FC<QuotationDetailViewProps> = ({
  quotation,
  onClose,
  onUpdateStatus,
  onRequestConvert,
  onRequestDelete,
  isStatusPending = false,
  isConvertPending = false,
}) => {
  const { isManagementUnlocked } = usePrivacy();
  const defaultTipoFactura = ['RESPONSABLE_INSCRIPTO', 'MONOTRIBUTO'].includes(
    quotation.client?.condicion_iva || ''
  )
    ? 'Factura A'
    : 'Factura B';

  const getStatusPill = (estado: Quotation['estado']) => {
    switch (estado) {
      case 'PENDIENTE':
        return (
          <span className="px-3 py-1 rounded-md bg-amber-400 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1">
            <Clock size={14} /> Pendiente
          </span>
        );
      case 'ACEPTADO':
        return (
          <span className="px-3 py-1 rounded-md bg-blue-600 text-white text-xs font-extrabold inline-flex items-center gap-1">
            <CheckCircle2 size={14} /> Aceptado
          </span>
        );
      case 'CONVERTIDO':
        return (
          <span className="px-3 py-1 rounded-md bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center gap-1">
            <Check size={14} /> Facturado
          </span>
        );
      case 'RECHAZADO':
        return (
          <span className="px-3 py-1 rounded-md bg-slate-600 text-white text-xs font-extrabold inline-flex items-center gap-1">
            <XCircle size={14} /> Rechazado
          </span>
        );
      default:
        return (
          <span className="px-3 py-1 rounded-md bg-slate-700 text-white text-xs font-extrabold">
            {estado}
          </span>
        );
    }
  };

  const cotizacion = Number(quotation.cotizacion_dolar_usada || 0);
  // Precio real sin IVA (igual que REM)
  const totalArs =
    quotation.items && quotation.items.length > 0
      ? quotation.items.reduce(
          (acc: number, it: any) => acc + Number(it.cantidad || 0) * Number(it.precio_unitario_ars || 0),
          0
        )
      : Number(quotation.total_real_ars || 0);
  const canConvert = quotation.estado === 'PENDIENTE' || quotation.estado === 'ACEPTADO';

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Encabezado Principal */}
      <div className="bg-slate-900 rounded-xl px-5 sm:px-7 py-5 sm:py-6 text-white shadow-sm">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="space-y-1.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-blue-300 hover:text-white transition-colors cursor-pointer mb-1"
            >
              <ArrowLeft size={16} />
              Volver al listado de presupuestos
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                Presupuesto #{String(quotation.id).padStart(5, '0')}
              </h2>
              {getStatusPill(quotation.estado)}
            </div>

            <p className="text-sm text-slate-300">
              Cliente: <strong className="text-white">{quotation.client?.razon_social || 'Cliente'}</strong>
              {quotation.client?.cuit ? ` · CUIT ${quotation.client.cuit}` : ''}
            </p>
            <p className="text-sm text-slate-400">
              Fecha: {new Date(quotation.fecha).toLocaleDateString('es-AR', {
                day: '2-digit',
                month: '2-digit',
                year: 'numeric',
              })}
              {cotizacion > 0 ? ` · Dólar cotizado: ${formatPesos(cotizacion)}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={() => generateQuotationPDF(quotation)}
            className="w-full md:w-auto bg-emerald-600 hover:bg-emerald-700 text-white px-5 py-3.5 rounded-lg font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer shrink-0"
          >
            <FileDown size={18} />
            Descargar Presupuesto PDF
          </button>
        </div>
      </div>

      {/* Total y Acciones Principales en 1 solo bloque claro */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="bg-emerald-50/60 border-2 border-emerald-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between">
          <div>
            <p className="text-sm font-extrabold text-emerald-900">Total Estimado del Presupuesto</p>
            <p className="text-3xl sm:text-4xl font-black font-mono text-emerald-800 mt-1.5">
              {formatPesos(totalArs)}
            </p>
          </div>
          {cotizacion > 0 && (
            <p className="text-sm font-semibold text-emerald-900 mt-3 flex items-center gap-1">
              <DollarSign size={15} />
              Equivalente aproximado: U$D{' '}
              {(totalArs / cotizacion).toLocaleString('es-AR', {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}
            </p>
          )}
        </div>

        {/* Panel de acciones del presupuesto */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 flex flex-col justify-between gap-4 shadow-xs">
          <div>
            <h3 className="text-base font-extrabold text-slate-900">Acciones del Presupuesto</h3>
            <p className="text-sm text-slate-600 mt-0.5">
              {quotation.estado === 'CONVERTIDO'
                ? 'Este presupuesto ya fue convertido en un comprobante.'
                : quotation.estado === 'RECHAZADO'
                  ? 'Este presupuesto está marcado como rechazado. Podés volver a aceptarlo si el cliente cambia de opinión.'
                  : isManagementUnlocked
                    ? `Podés convertirlo a ${defaultTipoFactura} ante ARCA o pasarlo a Remito Interno (REM) sin IVA.`
                    : `Podés convertirlo directamente a ${defaultTipoFactura} ante ARCA o actualizar su estado.`}
            </p>
          </div>

          <div className="flex flex-wrap gap-2.5">
            {canConvert && (
              <>
                <button
                  type="button"
                  onClick={() => onRequestConvert(quotation, defaultTipoFactura)}
                  disabled={isConvertPending}
                  className="flex-1 min-w-[200px] bg-blue-600 hover:bg-blue-700 text-white py-3.5 px-5 rounded-lg font-black text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isConvertPending ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      Emitiendo {defaultTipoFactura}...
                    </>
                  ) : (
                    <>
                      <ArrowRight size={18} />
                      Convertir a {defaultTipoFactura}
                    </>
                  )}
                </button>

                {isManagementUnlocked && (
                  <button
                    type="button"
                    onClick={() => onRequestConvert(quotation, 'Remito')}
                    disabled={isConvertPending}
                    className="flex-1 min-w-[200px] bg-slate-900 hover:bg-purple-700 text-white py-3.5 px-5 rounded-lg font-black text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <ArrowRight size={18} />
                    Convertir a Remito (REM)
                  </button>
                )}
              </>
            )}

            {quotation.estado === 'PENDIENTE' && (
              <>
                <button
                  type="button"
                  onClick={() => onUpdateStatus(quotation.id, 'ACEPTADO')}
                  disabled={isStatusPending}
                  className="px-4 py-3 bg-blue-50 hover:bg-blue-100 text-blue-800 border border-blue-200 rounded-lg font-extrabold text-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <Check size={16} />
                  Marcar Aceptado
                </button>
                <button
                  type="button"
                  onClick={() => onUpdateStatus(quotation.id, 'RECHAZADO')}
                  disabled={isStatusPending}
                  className="px-4 py-3 bg-white hover:bg-red-50 text-slate-700 hover:text-red-700 border border-slate-300 hover:border-red-300 rounded-lg font-bold text-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <XCircle size={16} />
                  Rechazar
                </button>
              </>
            )}

            {quotation.estado === 'RECHAZADO' && (
              <button
                type="button"
                onClick={() => onUpdateStatus(quotation.id, 'PENDIENTE')}
                disabled={isStatusPending}
                className="px-4 py-3 bg-slate-900 hover:bg-blue-600 text-white rounded-lg font-extrabold text-sm inline-flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
              >
                <Clock size={16} />
                Volver a Pendiente
              </button>
            )}

            {quotation.estado === 'CONVERTIDO' && (
              <div className="w-full bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-3 text-sm font-bold text-emerald-900 flex items-center gap-2">
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
                Presupuesto ya facturado (podés ver la factura en la sección Facturas).
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabla de Artículos incluidos */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 sm:px-6 py-4 bg-slate-50 border-b border-slate-200">
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <PackageOpen size={18} className="text-emerald-600" />
            Artículos Presupuestados ({quotation.items?.length || 0})
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[520px]">
            <thead>
              <tr className="border-b border-slate-200 text-slate-700 text-xs font-extrabold bg-slate-50/70">
                <th className="py-3 px-5">Producto / Descripción</th>
                <th className="py-3 px-3 text-center">Kilos</th>
                <th className="py-3 px-3 text-right">Precio Unit. (ARS)</th>
                <th className="py-3 px-5 text-right">Subtotal (ARS)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {(quotation.items || []).map((item: any, idx: number) => {
                const qty = Number(item.cantidad || 0);
                const ivaFactor = 1 + Number(item.iva_tasa ?? 21) / 100;
                const unitArsFinal = Number(item.precio_unitario_ars || 0) * ivaFactor;
                const subArsFinal = qty * unitArsFinal;
                return (
                  <tr key={item.id || idx} className="hover:bg-slate-50">
                    <td className="py-3.5 px-5 font-bold text-slate-900">
                      {item.descripcion || 'Artículo'}
                    </td>
                    <td className="py-3.5 px-3 text-center font-mono font-bold text-slate-800">
                      {qty.toLocaleString('es-AR')} KG
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono font-semibold text-slate-800">
                      {formatPesos(unitArsFinal)}
                    </td>
                    <td className="py-3.5 px-5 text-right font-mono font-extrabold text-slate-900">
                      {formatPesos(subArsFinal)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Zona segura de eliminación */}
      <div className="bg-red-50/70 border border-red-200 rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div>
          <p className="text-base font-extrabold text-red-900">Eliminar presupuesto</p>
          <p className="text-sm text-red-800 mt-0.5">
            Borra esta cotización permanentemente del listado.
          </p>
        </div>
        <button
          type="button"
          onClick={() => onRequestDelete(quotation.id)}
          className="bg-white hover:bg-red-600 text-red-700 hover:text-white border-2 border-red-300 hover:border-red-600 px-4 py-2.5 rounded-lg font-extrabold text-sm flex items-center gap-2 transition-colors cursor-pointer shrink-0"
        >
          <Trash2 size={16} />
          Eliminar presupuesto
        </button>
      </div>
    </div>
  );
};
