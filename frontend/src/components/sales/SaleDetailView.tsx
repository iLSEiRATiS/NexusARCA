import React from 'react';
import {
  ArrowLeft,
  FileDown,
  CheckCircle2,
  XCircle,
  Clock,
  ShieldCheck,
  FileText,
  PackageOpen,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { generateSalePDF, generateCreditNotePDF } from '../../services/pdfService';
import { formatArgDateTime, formatCalendarDate } from '../../utils/format';
import { usePrivacy } from '../../context/PrivacyContext';

interface SaleDetailViewProps {
  sale: any;
  onClose: () => void;
  onProcess?: (sale: any) => void;
  onRequestCreditNote?: (sale: any) => void;
  isCreditNotePending?: boolean;
  onRequestAnnulRemito?: (sale: any) => void;
  isAnnulRemitoPending?: boolean;
  backLabel?: string;
}

const formatPesos = (val: number) =>
  `$${Number(val || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const SaleDetailView: React.FC<SaleDetailViewProps> = ({
  sale,
  onClose,
  onProcess,
  onRequestCreditNote,
  isCreditNotePending = false,
  onRequestAnnulRemito,
  isAnnulRemitoPending = false,
  backLabel,
}) => {
  const { isManagementUnlocked } = usePrivacy();
  const isRemito = sale.tipo_comprobante === 'Remito';
  const isAnulada = sale.estado_factura === 'ANULADA';
  const isAutorizada = Boolean(sale.cae);
  const isRemitoEmitido =
    !isAnulada && !isAutorizada && isRemito && sale.estado_factura === 'FACTURADO';
  const canProcess = Boolean(onProcess) && sale.estado_factura === 'PENDIENTE' && !isAutorizada && !isAnulada;
  const canAnnul =
    Boolean(onRequestCreditNote) &&
    isAutorizada &&
    ['Factura A', 'Factura B'].includes(sale.tipo_comprobante) &&
    !isAnulada;
  const canAnnulRemito = Boolean(onRequestAnnulRemito) && isRemito && !isAutorizada && !isAnulada;

  const subtotalArs = Number(sale.subtotal_ars || 0);
  const ivaArs = Number(sale.iva_ars || 0);
  const percepIibb = Number(sale.percepciones_iibb_ars || 0);
  const percepIva = Number(sale.percepciones_iva_ars || 0);
  const percepcionesTotal = percepIibb + percepIva;
  const totalArs = Number(sale.total_real_ars || 0);
  const cotizacion = Number(sale.cotizacion_dolar_usada || 0);

  const comprobanteTitle = isRemito
    ? `Presupuesto ${sale.nro_comprobante || `REM-${String(sale.id).padStart(5, '0')}`}`
    : sale.nro_comprobante
      ? `${sale.tipo_comprobante || 'Comprobante'} N° ${sale.nro_comprobante}`
      : `${sale.tipo_comprobante || 'Comprobante'} #${String(sale.id).padStart(5, '0')}`;

  const effectiveBackLabel = backLabel || (isRemito ? 'Volver a Presupuestos (REM)' : 'Volver a Facturas ARCA');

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
              {effectiveBackLabel}
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight">
                {comprobanteTitle}
              </h2>

              {isAnulada ? (
                <span className="px-3 py-1 rounded-md bg-red-600 text-white text-xs font-extrabold inline-flex items-center gap-1">
                  <XCircle size={14} /> Anulada
                </span>
              ) : isAutorizada ? (
                <span className="px-3 py-1 rounded-md bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center gap-1">
                  <CheckCircle2 size={14} /> Autorizada ARCA
                </span>
              ) : isRemitoEmitido ? (
                <span className="px-3 py-1 rounded-md bg-emerald-600 text-white text-xs font-extrabold inline-flex items-center gap-1">
                  <CheckCircle2 size={14} /> REM Emitido
                </span>
              ) : (
                <span className="px-3 py-1 rounded-md bg-amber-500 text-slate-950 text-xs font-extrabold inline-flex items-center gap-1">
                  <Clock size={14} /> Pendiente
                </span>
              )}
            </div>

            <p className="text-sm text-slate-300">
              Cliente: <strong className="text-white">{sale.client?.razon_social || 'Consumidor Final'}</strong>
              {sale.client?.cuit ? ` · CUIT ${sale.client.cuit}` : ''}
            </p>
            <p className="text-sm text-slate-400">
              Emitida: {formatArgDateTime(sale.fecha, sale.createdAt)}
            </p>
          </div>

          {/* Botones principales de descarga */}
          <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
            <button
              type="button"
              onClick={() => generateSalePDF(sale)}
              className="flex-1 md:flex-none bg-blue-600 hover:bg-blue-700 text-white px-5 py-3.5 rounded-lg font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
            >
              <FileDown size={18} />
              Descargar {isAutorizada ? 'Factura PDF' : isRemito ? 'Presupuesto REM PDF' : 'Comprobante PDF'}
            </button>

            {isAnulada && sale.cae_nota_credito && (
              <button
                type="button"
                onClick={() => generateCreditNotePDF(sale)}
                className="flex-1 md:flex-none bg-red-600 hover:bg-red-700 text-white px-5 py-3.5 rounded-lg font-extrabold text-sm flex items-center justify-center gap-2 shadow-md transition-colors cursor-pointer"
              >
                <FileDown size={18} />
                Descargar Nota de Crédito PDF
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Aviso si está anulada */}
      {isAnulada && (
        <div className="bg-red-50 border-2 border-red-200 rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <XCircle size={24} className="text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-base font-black text-red-900">
                {isRemito
                  ? 'Este comprobante REM fue anulado'
                  : 'Esta factura fue anulada con Nota de Crédito'}
              </p>
              <p className="text-sm text-red-800 mt-0.5">
                {isRemito
                  ? 'El importe fue descontado del saldo interno del cliente.'
                  : `${sale.nro_comprobante_nc ? `Nota de Crédito N° ${sale.nro_comprobante_nc}` : 'Nota de Crédito emitida'}${
                      sale.cae_nota_credito ? ` · CAE NC: ${sale.cae_nota_credito}` : ''
                    }`}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Aviso si está pendiente de procesar */}
      {canProcess && (
        <div className="bg-amber-50 border-2 border-amber-300 rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Clock size={24} className="text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="text-base font-black text-amber-950">
                Esta operación está pendiente de facturar
              </p>
              <p className="text-sm text-amber-900 mt-0.5">
                {isManagementUnlocked
                  ? 'Podés autorizarla ante ARCA o convertirla en Remito Interno ahora mismo.'
                  : 'Podés autorizarla ante ARCA ahora mismo.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onProcess?.(sale)}
            className="bg-slate-900 hover:bg-blue-600 text-white px-5 py-3 rounded-lg font-extrabold text-sm flex items-center gap-2 shrink-0 transition-colors cursor-pointer"
          >
            <FileText size={18} />
            Procesar / Facturar ahora
          </button>
        </div>
      )}

      {/* Tarjetas Resumen: Importes y Datos Fiscales */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Desglose de Importes */}
        <div className="bg-white border-2 border-blue-200 rounded-xl p-5 sm:p-6 space-y-3 shadow-xs">
          <h3 className="text-base font-extrabold text-slate-900 border-b border-slate-200 pb-2.5">
            Resumen de Importes
          </h3>
          <div className="space-y-2 text-sm">
            {subtotalArs > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-700 font-semibold">Subtotal Neto</span>
                <span className="font-mono font-bold text-slate-900">{formatPesos(subtotalArs)}</span>
              </div>
            )}
            {ivaArs > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-700 font-semibold">IVA</span>
                <span className="font-mono font-bold text-slate-900">{formatPesos(ivaArs)}</span>
              </div>
            )}
            {percepcionesTotal > 0 && (
              <div className="flex justify-between">
                <span className="text-slate-700 font-semibold">Percepciones (IIBB / IVA)</span>
                <span className="font-mono font-bold text-slate-900">{formatPesos(percepcionesTotal)}</span>
              </div>
            )}
          </div>
          <div className="pt-3 border-t border-slate-200 flex justify-between items-center">
            <span className="text-base font-extrabold text-slate-900">Total Final (ARS)</span>
            <span className="text-2xl sm:text-3xl font-black font-mono text-blue-700">
              {formatPesos(totalArs)}
            </span>
          </div>
        </div>

        {/* Datos Fiscales ARCA */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-3 shadow-xs">
          <h3 className="text-base font-extrabold text-slate-900 border-b border-slate-200 pb-2.5 flex items-center gap-2">
            <ShieldCheck size={18} className="text-blue-600" />
            Datos del Comprobante
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
            <div>
              <span className="text-slate-600 block text-xs font-bold">Operación interna</span>
              <span className="font-mono font-extrabold text-slate-900">
                #{String(sale.id).padStart(5, '0')}
              </span>
            </div>
            <div>
              <span className="text-slate-600 block text-xs font-bold">Tipo de comprobante</span>
              <span className="font-extrabold text-slate-900">
                {isRemito ? 'Presupuesto (REM sin IVA)' : sale.tipo_comprobante || 'Comprobante'}
              </span>
            </div>
            {!isRemito && (
              <>
                <div>
                  <span className="text-slate-600 block text-xs font-bold">CAE ARCA</span>
                  <span className="font-mono font-extrabold text-slate-900">
                    {sale.cae || 'Sin CAE'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-600 block text-xs font-bold">Vencimiento CAE</span>
                  <span className="font-mono font-bold text-slate-900">
                    {formatCalendarDate(sale.vto_cae)}
                  </span>
                </div>
              </>
            )}
            {cotizacion > 0 && (
              <div>
                <span className="text-slate-600 block text-xs font-bold">Cotización USD aplicada</span>
                <span className="font-mono font-bold text-slate-900">{formatPesos(cotizacion)}</span>
              </div>
            )}
            {cotizacion > 0 && sale.mostrar_monto_usd !== false && (
              <div>
                <span className="text-slate-600 block text-xs font-bold">Equivalente en USD</span>
                <span className="font-mono font-extrabold text-blue-700">
                  U$D {(totalArs / cotizacion).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                </span>
              </div>
            )}
            {sale.fecha_vto_pago && (
              <div>
                <span className="text-slate-600 block text-xs font-bold">Vencimiento de pago</span>
                <span className="font-mono font-bold text-slate-900">
                  {formatCalendarDate(sale.fecha_vto_pago)}
                </span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Tabla de Artículos Facturados */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="px-5 sm:px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <h3 className="text-base font-extrabold text-slate-900 flex items-center gap-2">
            <PackageOpen size={18} className="text-blue-600" />
            Artículos Facturados ({sale.items?.length || 0})
          </h3>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse min-w-[540px]">
            <thead>
              <tr className="border-b border-slate-200 text-slate-700 text-xs font-extrabold bg-slate-50/70">
                <th className="py-3 px-5">Producto / Descripción</th>
                <th className="py-3 px-3 text-center">Kilos</th>
                <th className="py-3 px-3 text-right">Precio Unit. (ARS)</th>
                {!isRemito && <th className="py-3 px-3 text-center">IVA</th>}
                <th className="py-3 px-5 text-right">Subtotal (ARS)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 text-sm">
              {(sale.items || []).map((item: any, idx: number) => {
                const qty = Number(item.cantidad || 0);
                const unitArs = Number(item.precio_unitario_ars || 0);
                const subArs = qty * unitArs;
                return (
                  <tr key={item.id || idx} className="hover:bg-slate-50">
                    <td className="py-3.5 px-5 font-bold text-slate-900">
                      {item.descripcion || item.product?.nombre || 'Artículo'}
                    </td>
                    <td className="py-3.5 px-3 text-center font-mono font-bold text-slate-800">
                      {qty.toLocaleString('es-AR')} KG
                    </td>
                    <td className="py-3.5 px-3 text-right font-mono font-semibold text-slate-800">
                      {formatPesos(unitArs)}
                    </td>
                    {!isRemito && (
                      <td className="py-3.5 px-3 text-center font-bold text-slate-700">
                        {Number(item.iva_tasa ?? 0)}%
                      </td>
                    )}
                    <td className="py-3.5 px-5 text-right font-mono font-extrabold text-slate-900">
                      {formatPesos(subArs)}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Zona segura de anulación con Nota de Crédito */}
      {canAnnul && (
        <div className="bg-red-50/70 border border-red-200 rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle size={22} className="text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-base font-extrabold text-red-900">
                ¿Necesitás anular esta {sale.tipo_comprobante}?
              </p>
              <p className="text-sm text-red-800 mt-0.5">
                Se emitirá una Nota de Crédito {sale.tipo_comprobante === 'Factura A' ? 'A' : 'B'} oficial ante ARCA y se descontará del saldo del cliente.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onRequestCreditNote?.(sale)}
            disabled={isCreditNotePending}
            className="bg-white hover:bg-red-600 text-red-700 hover:text-white border-2 border-red-300 hover:border-red-600 px-5 py-3 rounded-lg font-extrabold text-sm flex items-center gap-2 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            {isCreditNotePending ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Emitiendo Nota de Crédito...
              </>
            ) : (
              <>
                <XCircle size={16} />
                Anular con Nota de Crédito
              </>
            )}
          </button>
        </div>
      )}

      {/* Zona segura de anulación de Presupuesto REM */}
      {canAnnulRemito && (
        <div className="bg-red-50/70 border border-red-200 rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <AlertTriangle size={22} className="text-red-600 shrink-0 mt-0.5" />
            <div>
              <p className="text-base font-extrabold text-red-900">
                ¿Necesitás anular este Presupuesto (REM)?
              </p>
              <p className="text-sm text-red-800 mt-0.5">
                Se marcará como anulado y se descontará del saldo interno del cliente.
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onRequestAnnulRemito?.(sale)}
            disabled={isAnnulRemitoPending}
            className="bg-white hover:bg-red-600 text-red-700 hover:text-white border-2 border-red-300 hover:border-red-600 px-5 py-3 rounded-lg font-extrabold text-sm flex items-center gap-2 transition-colors cursor-pointer shrink-0 disabled:opacity-50"
          >
            {isAnnulRemitoPending ? (
              <>
                <Loader2 size={16} className="animate-spin" />
                Anulando REM...
              </>
            ) : (
              <>
                <XCircle size={16} />
                Anular Presupuesto REM
              </>
            )}
          </button>
        </div>
      )}
    </div>
  );
};
