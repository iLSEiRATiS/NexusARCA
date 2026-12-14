import React, { useState, useMemo, useEffect } from 'react';
import type { Client, LoadCreditPayload } from '../../services/clientService';
import {
  ArrowLeft,
  Pencil,
  Download,
  DollarSign,
  PackageOpen,
  Wallet,
  FileSpreadsheet,
  Clock,
  CheckCircle2,
  History,
  AlertCircle,
  ShieldCheck,
  FileText,
  CreditCard,
  User,
  Trash2,
  Undo2,
  Loader2,
} from 'lucide-react';

import { generateCreditNotePDF } from '../../services/pdfService';
import {
  processClientLedger,
  getDocumentClassification,
  type DocumentClassification,
} from '../../utils/accountLedger';
import { usePrivacy } from '../../context/PrivacyContext';
import { formatArgDateTime } from '../../utils/format';
import { ClientPaymentModal, type PaymentDataState } from './ClientPaymentModal';
import { ClientBalanceModal } from './ClientBalanceModal';
import { ClientCreditModal } from './ClientCreditModal';
import { ClientFormModal } from './ClientFormModal';

export type ClientWorkspaceSection = 'movimientos' | 'cobrar' | 'favor' | 'deuda' | 'datos';

const CONDICION_IVA_LABELS: Record<string, string> = {
  RESPONSABLE_INSCRIPTO: 'Responsable Inscripto',
  MONOTRIBUTO: 'Monotributo',
  EXENTO: 'Exento',
  CONSUMIDOR_FINAL: 'Consumidor Final',
  NO_CATEGORIZADO: 'No Categorizado',
};

const formatPesos = (val: number) =>
  `$${Math.abs(val).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const renderCaracterBadge = (info: DocumentClassification) => {
  if (info.caracter === 'FISCAL') {
    return (
      <span className="bg-blue-50 border border-blue-200 text-blue-800 text-xs font-bold px-2.5 py-0.5 inline-flex items-center gap-1 rounded-md">
        <ShieldCheck size={13} className="text-blue-600" />
        {info.caracterLabel}
      </span>
    );
  }
  if (info.caracter === 'INTERNO') {
    return (
      <span className="bg-purple-50 border border-purple-200 text-purple-800 text-xs font-bold px-2.5 py-0.5 inline-flex items-center gap-1 rounded-md">
        <FileText size={13} className="text-purple-600" />
        {info.caracterLabel}
      </span>
    );
  }
  return (
    <span className="bg-slate-100 border border-slate-300 text-slate-700 text-xs font-bold px-2.5 py-0.5 inline-flex items-center gap-1 rounded-md">
      {info.caracterLabel}
    </span>
  );
};

interface ClientDetailModalProps {
  isOpen: boolean;
  client: Client | null;
  clientDetails: any;
  isLoadingDetails: boolean;
  activeSection: ClientWorkspaceSection;
  onSectionChange: (section: ClientWorkspaceSection) => void;
  onClose: () => void;

  // Cobros
  paymentData: PaymentDataState;
  setPaymentData: React.Dispatch<React.SetStateAction<PaymentDataState>>;
  onPaymentSubmit: (e: React.FormEvent) => void;
  onSelectDebtForPayment: (debt: any) => void;
  onQuickPay: (item: any) => void;
  isPaymentPending: boolean;

  // Saldo a Favor
  creditInitialMode: 'add' | 'impute';
  onCreditSubmit: (data: LoadCreditPayload) => void;
  isCreditPending: boolean;

  // Ajuste de Deuda
  onBalanceSubmit: (data: any) => void;
  isBalancePending: boolean;

  // Datos y eliminación
  onUpdateClient: (data: any) => void;
  isUpdatePending: boolean;
  onRequestDeleteClient: (clientId: number) => void;

  // Acciones sobre movimientos y PDF
  onDeletePayment: (paymentId: number) => void;
  isDeletePaymentPending: boolean;
  onDownloadSale: (sale: any) => void;
  onExportStatement: () => void;
}

export const ClientDetailModal: React.FC<ClientDetailModalProps> = ({
  isOpen,
  client,
  clientDetails,
  isLoadingDetails,
  activeSection,
  onSectionChange,
  onClose,
  paymentData,
  setPaymentData,
  onPaymentSubmit,
  onSelectDebtForPayment,
  onQuickPay,
  isPaymentPending,
  creditInitialMode,
  onCreditSubmit,
  isCreditPending,
  onBalanceSubmit,
  isBalancePending,
  onUpdateClient,
  isUpdatePending,
  onRequestDeleteClient,
  onDeletePayment,
  isDeletePaymentPending,
  onDownloadSale,
  onExportStatement,
}) => {
  const { isManagementUnlocked } = usePrivacy();
  const [movementTab, setMovementTab] = useState<'pendientes' | 'pagados' | 'historial'>('pendientes');

  const effectiveClient = clientDetails || client;

  // Al cambiar de cliente, volver a la sub-solapa de pendientes
  useEffect(() => {
    setMovementTab('pendientes');
  }, [client?.id]);

  // Ledger completo (para formularios de cobro/crédito) + ledger filtrado según Modo Fiscal/Gestión
  const { fullPendingDebts, transactions, pendingDebts, paidDebts } = useMemo(() => {
    if (!isOpen || !effectiveClient) {
      return { fullPendingDebts: [], transactions: [], pendingDebts: [], paidDebts: [] };
    }
    const fullLedger = processClientLedger(effectiveClient, clientDetails);
    if (isManagementUnlocked) {
      return {
        fullPendingDebts: fullLedger.pendingDebts,
        transactions: fullLedger.transactions,
        pendingDebts: fullLedger.pendingDebts,
        paidDebts: fullLedger.paidDebts,
      };
    }
    return {
      fullPendingDebts: fullLedger.pendingDebts,
      transactions: fullLedger.transactions.filter(
        (t) =>
          t.classification?.caracter === 'FISCAL' ||
          (t.classification?.caracter === 'FAVOR' && !t.classification?.isInternoFavor)
      ),
      pendingDebts: fullLedger.pendingDebts.filter((d) => d.classification?.caracter === 'FISCAL'),
      paidDebts: fullLedger.paidDebts.filter((p) => p.classification?.caracter === 'FISCAL'),
    };
  }, [isOpen, effectiveClient, clientDetails, isManagementUnlocked]);

  if (!isOpen || !client || !effectiveClient) return null;

  const saldoBlancoNum = Number(effectiveClient.saldo_blanco || 0);
  const saldoInternoNum = Number(effectiveClient.saldo_interno || 0);
  const saldoAFavorFiscal = Math.max(
    0,
    Number(effectiveClient.saldo_a_favor_blanco ?? effectiveClient.saldo_a_favor ?? 0)
  );
  const saldoAFavorInterno = Math.max(0, Number(effectiveClient.saldo_a_favor_interno || 0));
  const saldoAFavorVisible = isManagementUnlocked
    ? saldoAFavorFiscal + saldoAFavorInterno
    : saldoAFavorFiscal;

  const navTabs: {
    id: ClientWorkspaceSection;
    label: string;
    icon: React.ReactNode;
    badge?: number;
    accent?: 'emerald';
  }[] = [
    {
      id: 'movimientos',
      label: 'Facturas y Movimientos',
      icon: <FileText size={18} />,
      badge: pendingDebts.length > 0 ? pendingDebts.length : undefined,
    },
    {
      id: 'cobrar',
      label: 'Registrar Cobro',
      icon: <DollarSign size={18} />,
      accent: 'emerald',
    },
    {
      id: 'favor',
      label: 'Saldo a Favor',
      icon: <Wallet size={18} />,
    },
    {
      id: 'deuda',
      label: 'Ajustar Deuda',
      icon: <Pencil size={18} />,
    },
    {
      id: 'datos',
      label: 'Datos del Cliente',
      icon: <User size={18} />,
    },
  ];

  return (
    <div className="space-y-6 animate-fade-in">
      {/* ── ENCABEZADO SUPERIOR DE LA FICHA ── */}
      <div className="bg-slate-900 rounded-xl px-5 sm:px-7 py-5 sm:py-6 text-white shadow-sm">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div className="space-y-1.5 min-w-0">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center gap-1.5 text-sm font-bold text-blue-300 hover:text-white transition-colors cursor-pointer mb-1"
            >
              <ArrowLeft size={16} />
              Volver a la lista de clientes
            </button>

            <div className="flex flex-wrap items-center gap-2.5">
              <h2 className="text-2xl sm:text-3xl font-black tracking-tight leading-tight">
                {effectiveClient.razon_social}
              </h2>
              <span className="px-2.5 py-1 text-xs font-extrabold bg-blue-600 text-white rounded-md">
                {CONDICION_IVA_LABELS[effectiveClient.condicion_iva] ||
                  effectiveClient.condicion_iva?.replace(/_/g, ' ') ||
                  'Sin condición IVA'}
              </span>
            </div>

            <p className="text-sm text-slate-300 font-mono">
              CUIT / DNI: <strong className="text-white">{effectiveClient.cuit || 'Sin CUIT'}</strong>
              {effectiveClient.telefono ? ` · Tel: ${effectiveClient.telefono}` : ''}
            </p>
          </div>

          <button
            type="button"
            onClick={onExportStatement}
            className="bg-white/10 hover:bg-white/20 text-white border border-white/25 px-4 py-3 rounded-lg text-sm font-extrabold flex items-center gap-2 transition-colors cursor-pointer shrink-0"
          >
            <FileSpreadsheet size={18} className="text-emerald-400" />
            Descargar Resumen PDF
          </button>
        </div>
      </div>

      {/* ── TARJETAS DE SALDO SIEMPRE VISIBLES (SEPARADAS, SIN DEUDA TOTAL COMBINADA) ── */}
      <div className={`grid grid-cols-1 ${isManagementUnlocked ? 'md:grid-cols-3' : 'md:grid-cols-2'} gap-4`}>
        {/* 1. Saldo Fiscal (ARCA) */}
        <div
          className={`p-5 rounded-xl border-2 bg-white shadow-xs ${
            saldoBlancoNum < -0.05 ? 'border-red-200' : 'border-emerald-200'
          }`}
        >
          <p className="text-sm font-extrabold text-slate-700">Saldo Fiscal (Oficial ARCA)</p>
          {saldoBlancoNum < -0.05 ? (
            <>
              <p className="text-2xl sm:text-3xl font-black font-mono text-red-700 mt-1.5">
                Debe {formatPesos(saldoBlancoNum)}
              </p>
              <p className="text-sm text-slate-600 mt-1">Facturas oficiales pendientes de cobro</p>
            </>
          ) : (
            <>
              <p className="text-2xl sm:text-3xl font-black text-emerald-700 mt-1.5">Al día</p>
              <p className="text-sm text-slate-600 mt-1">Sin deuda fiscal pendiente ($0,00)</p>
            </>
          )}
        </div>

        {/* 2. Saldo Interno (Solo en Modo Gestión Comercial) */}
        {isManagementUnlocked && (
          <div
            className={`p-5 rounded-xl border-2 bg-white shadow-xs ${
              saldoInternoNum < -0.05 ? 'border-amber-300' : 'border-slate-200'
            }`}
          >
            <p className="text-sm font-extrabold text-slate-700">Saldo Interno (Presupuestos)</p>
            {saldoInternoNum < -0.05 ? (
              <>
                <p className="text-2xl sm:text-3xl font-black font-mono text-amber-800 mt-1.5">
                  Debe {formatPesos(saldoInternoNum)}
                </p>
                <p className="text-sm text-slate-600 mt-1">Presupuestos pendientes de cobro</p>
              </>
            ) : (
              <>
                <p className="text-2xl sm:text-3xl font-black text-slate-800 mt-1.5">Al día</p>
                <p className="text-sm text-slate-600 mt-1">Sin presupuestos pendientes ($0,00)</p>
              </>
            )}
          </div>
        )}

        {/* 3. Saldo a Favor */}
        <div className="p-5 rounded-xl border-2 border-emerald-200 bg-emerald-50/40 shadow-xs">
          <p className="text-sm font-extrabold text-emerald-900 flex items-center gap-1.5">
            <Wallet size={16} className="text-emerald-700" />
            Saldo a Favor
          </p>
          <p className="text-2xl sm:text-3xl font-black font-mono text-emerald-700 mt-1.5">
            {formatPesos(saldoAFavorVisible)}
          </p>
          {isManagementUnlocked && saldoAFavorVisible > 0 ? (
            <p className="text-xs font-bold text-emerald-900 mt-1">
              Fiscal: {formatPesos(saldoAFavorFiscal)} · Interno: {formatPesos(saldoAFavorInterno)}
            </p>
          ) : (
            <p className="text-sm text-slate-600 mt-1">
              {saldoAFavorVisible > 0 ? 'Crédito disponible para usar en cobros' : 'Sin crédito a favor'}
            </p>
          )}
        </div>
      </div>

      {/* ── BARRA ÚNICA DE NAVEGACIÓN DE LA FICHA (TODO EN LA MISMA VENTANA) ── */}
      <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
        <div className="bg-slate-100 border-b border-slate-200 p-2.5 flex flex-wrap gap-2">
          {navTabs.map((tab) => {
            const isActive = activeSection === tab.id;
            const activeClass =
              tab.accent === 'emerald'
                ? 'bg-emerald-600 text-white shadow-sm'
                : 'bg-slate-900 text-white shadow-sm';
            const inactiveClass =
              tab.accent === 'emerald'
                ? 'bg-white text-emerald-800 border border-emerald-300 hover:bg-emerald-50'
                : 'bg-white text-slate-800 border border-slate-200 hover:bg-slate-50';

            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => onSectionChange(tab.id)}
                className={`flex-1 min-w-[155px] px-4 py-3 rounded-lg font-extrabold text-sm flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  isActive ? activeClass : inactiveClass
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {tab.badge !== undefined && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-xs font-black ${
                      isActive ? 'bg-amber-400 text-slate-950' : 'bg-amber-100 text-amber-900'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* ── CONTENIDO DE LA SECCIÓN ACTIVA ── */}
        <div className="p-5 sm:p-7">
          {/* ═══════════════════ SECCIÓN 1: FACTURAS Y MOVIMIENTOS ═══════════════════ */}
          {activeSection === 'movimientos' && (
            <div className="space-y-5">
              {/* Sub-filtros claros */}
              <div className="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-200">
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setMovementTab('pendientes')}
                    className={`px-4 py-2.5 rounded-lg text-sm font-extrabold flex items-center gap-2 transition-all cursor-pointer border ${
                      movementTab === 'pendientes'
                        ? 'bg-amber-500 text-white border-amber-500 shadow-xs'
                        : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <Clock size={16} />
                    Pendientes ({pendingDebts.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setMovementTab('pagados')}
                    className={`px-4 py-2.5 rounded-lg text-sm font-extrabold flex items-center gap-2 transition-all cursor-pointer border ${
                      movementTab === 'pagados'
                        ? 'bg-emerald-600 text-white border-emerald-600 shadow-xs'
                        : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <CheckCircle2 size={16} />
                    Pagados ({paidDebts.length})
                  </button>

                  <button
                    type="button"
                    onClick={() => setMovementTab('historial')}
                    className={`px-4 py-2.5 rounded-lg text-sm font-extrabold flex items-center gap-2 transition-all cursor-pointer border ${
                      movementTab === 'historial'
                        ? 'bg-blue-600 text-white border-blue-600 shadow-xs'
                        : 'bg-slate-50 text-slate-800 border-slate-300 hover:bg-slate-100'
                    }`}
                  >
                    <History size={16} />
                    Historial Completo ({transactions.length})
                  </button>
                </div>
              </div>

              {isLoadingDetails ? (
                <div className="text-center py-12 space-y-2">
                  <Loader2 className="animate-spin text-blue-600 mx-auto" size={32} />
                  <p className="text-base font-bold text-slate-600">Cargando movimientos...</p>
                </div>
              ) : (
                <div className="space-y-3.5">
                  {/* ── SUB-TAB: PENDIENTES ── */}
                  {movementTab === 'pendientes' && (
                    <>
                      {pendingDebts.length === 0 ? (
                        <div className="bg-emerald-50/60 border border-emerald-200 rounded-xl p-10 text-center space-y-2">
                          <CheckCircle2 size={40} className="text-emerald-600 mx-auto" />
                          <p className="text-lg font-black text-slate-900">
                            ¡Este cliente está al día!
                          </p>
                          <p className="text-sm text-slate-600">
                            No tiene facturas ni comprobantes pendientes de cobro.
                          </p>
                        </div>
                      ) : (
                        pendingDebts.map((item: any, idx: number) => {
                          const isVenta = item.type === 'venta';
                          const info: DocumentClassification =
                            item.classification || getDocumentClassification(item);
                          const montoNum =
                            item.saldoPendiente !== undefined
                              ? Number(item.saldoPendiente)
                              : isVenta
                                ? Number(item.total_real_ars)
                                : Math.abs(Number(item.monto_ars));
                          const isPartial = Boolean(item.isPartial);

                          return (
                            <div
                              key={`pending-${idx}`}
                              className={`bg-white border-2 rounded-xl overflow-hidden transition-all ${
                                isPartial ? 'border-amber-300' : 'border-slate-200 hover:border-blue-400'
                              }`}
                            >
                              <div className="p-4 sm:p-5 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4">
                                <div className="flex-1 min-w-0 space-y-1.5">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-black text-slate-900 text-base">
                                      {info.title}
                                    </span>
                                    {renderCaracterBadge(info)}
                                    {isPartial ? (
                                      <span className="bg-amber-500 text-white text-xs font-extrabold px-2.5 py-0.5 rounded-md">
                                        Cobro Parcial
                                      </span>
                                    ) : (
                                      <span className="bg-amber-100 text-amber-900 text-xs font-extrabold px-2.5 py-0.5 rounded-md">
                                        Pendiente
                                      </span>
                                    )}
                                  </div>

                                  <p className="text-sm text-slate-600">
                                    {formatArgDateTime(item.fecha, item.createdAt)}
                                    {info.cae ? ` · CAE ${info.cae}` : ''}
                                  </p>

                                  {isPartial && (
                                    <div className="mt-2 inline-flex flex-wrap items-center gap-3 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2 text-sm">
                                      <span>
                                        Original:{' '}
                                        <strong className="font-mono">
                                          {formatPesos(
                                            Number(
                                              item.totalOriginal ||
                                                (isVenta ? item.total_real_ars : item.monto_ars)
                                            )
                                          )}
                                        </strong>
                                      </span>
                                      <span className="text-emerald-700 font-bold">
                                        Cobrado: <strong className="font-mono">{formatPesos(Number(item.totalPagado || 0))}</strong>
                                      </span>
                                      <span className="text-red-700 font-extrabold">
                                        Resta: <strong className="font-mono">{formatPesos(montoNum)}</strong>
                                      </span>
                                    </div>
                                  )}
                                </div>

                                <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-between lg:justify-end">
                                  <div className="lg:text-right">
                                    <p className="text-xl font-black font-mono text-red-700">
                                      {formatPesos(montoNum)}
                                    </p>
                                    <p className="text-xs font-bold text-slate-600">
                                      {isPartial ? 'Resta cobrar' : 'Pendiente'}
                                    </p>
                                  </div>

                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => onQuickPay(item)}
                                      className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer shadow-xs"
                                    >
                                      <DollarSign size={16} />
                                      {isPartial ? 'Cobrar Resto' : 'Cobrar'}
                                    </button>

                                    {isVenta && (
                                      <button
                                        type="button"
                                        onClick={() => onDownloadSale({ ...item, client })}
                                        className="px-3.5 py-2.5 bg-blue-50 hover:bg-blue-600 text-blue-800 hover:text-white border border-blue-200 font-bold text-sm rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                                      >
                                        <Download size={16} />
                                        PDF
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>

                              {isVenta && item.items && item.items.length > 0 && (
                                <div className="px-5 py-3 border-t border-slate-100 bg-slate-50">
                                  <p className="text-xs font-bold text-slate-600 flex items-center gap-1.5 mb-1.5">
                                    <PackageOpen size={14} /> Artículos incluidos:
                                  </p>
                                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-1 text-sm">
                                    {item.items.map((si: any, sIdx: number) => (
                                      <div key={sIdx} className="flex justify-between gap-3">
                                        <span className="text-slate-700 font-semibold truncate">
                                          {si.descripcion || si.product?.nombre}
                                        </span>
                                        <span className="font-mono font-bold text-slate-900 shrink-0">
                                          {si.cantidad} KG
                                        </span>
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })
                      )}
                    </>
                  )}

                  {/* ── SUB-TAB: PAGADOS ── */}
                  {movementTab === 'pagados' && (
                    <>
                      {paidDebts.length === 0 ? (
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-10 text-center space-y-2">
                          <AlertCircle size={36} className="text-slate-400 mx-auto" />
                          <p className="text-base font-extrabold text-slate-800">
                            Todavía no hay comprobantes pagados
                          </p>
                          <p className="text-sm text-slate-600">
                            Cuando registres cobros, las facturas canceladas aparecerán acá.
                          </p>
                        </div>
                      ) : (
                        paidDebts.map((item: any, idx: number) => {
                          const isVenta = item.type === 'venta';
                          const info: DocumentClassification =
                            item.classification || getDocumentClassification(item);
                          const montoNum = isVenta
                            ? Number(item.total_real_ars)
                            : Math.abs(Number(item.monto_ars));

                          return (
                            <div
                              key={`paid-${idx}`}
                              className="bg-white border border-emerald-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4"
                            >
                              <div className="flex-1 min-w-0 space-y-1.5">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-black text-slate-900 text-base">
                                    {info.title}
                                  </span>
                                  {renderCaracterBadge(info)}
                                  <span className="bg-emerald-100 text-emerald-900 text-xs font-extrabold px-2.5 py-0.5 rounded-md inline-flex items-center gap-1">
                                    <CheckCircle2 size={13} /> Pagado
                                  </span>
                                  {(item.nro_cheque || item.paymentInfo?.nro_cheque) && (
                                    <span className="bg-amber-100 text-amber-900 font-mono text-xs font-bold px-2.5 py-0.5 rounded-md inline-flex items-center gap-1">
                                      <CreditCard size={13} />
                                      Cheque N° {item.nro_cheque || item.paymentInfo?.nro_cheque}
                                    </span>
                                  )}
                                </div>
                                <p className="text-sm text-slate-600">
                                  {item.paymentInfo ? (
                                    <>
                                      Cobrado el {formatArgDateTime(item.paymentInfo.fecha, item.paymentInfo.createdAt)} ·{' '}
                                      {item.paymentInfo.metodo_pago}
                                    </>
                                  ) : (
                                    <>{formatArgDateTime(item.fecha, item.createdAt)}</>
                                  )}
                                </p>
                              </div>

                              <div className="flex items-center gap-3 w-full lg:w-auto justify-between lg:justify-end">
                                <p className="text-xl font-black font-mono text-emerald-700">
                                  {formatPesos(montoNum)}
                                </p>
                                {isVenta && (
                                  <button
                                    type="button"
                                    onClick={() => onDownloadSale({ ...item, client })}
                                    className="px-3.5 py-2 bg-blue-50 hover:bg-blue-600 text-blue-800 hover:text-white border border-blue-200 font-bold text-sm rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                                  >
                                    <Download size={16} />
                                    PDF
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        })
                      )}
                    </>
                  )}

                  {/* ── SUB-TAB: HISTORIAL COMPLETO ── */}
                  {movementTab === 'historial' && (
                    <>
                      {transactions.length === 0 ? (
                        <div className="bg-slate-50 border border-slate-200 rounded-xl p-10 text-center text-slate-600 font-bold text-base">
                          Sin movimientos registrados todavía.
                        </div>
                      ) : (
                        transactions.map((item: any, idx: number) => {
                          const isVenta = item.type === 'venta';
                          const isAnulada = isVenta && item.estado_factura === 'ANULADA';
                          const isDebt =
                            (isVenta && !isAnulada) ||
                            (['SALDO_PREVIO', 'AJUSTE_SALDO'].includes(item.metodo_pago) &&
                              Number(item.monto_ars) < 0) ||
                            (item.tipo === 'A_FAVOR' && Number(item.monto_ars) < 0);
                          const info: DocumentClassification =
                            item.classification || getDocumentClassification(item);

                          const matchingSale = !isVenta
                            ? (clientDetails?.sales || []).find((s: any) => {
                                const ref = (item.referencia || '').toLowerCase();
                                const nro = (s.nro_comprobante || '').toLowerCase();
                                if (nro && ref.includes(nro)) return true;
                                const idStr = String(s.id);
                                const padId = idStr.padStart(5, '0');
                                return ref.includes(`#${padId}`) || ref.includes(`#${idStr}`);
                              })
                            : null;

                          return (
                            <div
                              key={`history-${idx}`}
                              className="bg-white border border-slate-200 rounded-xl p-4 sm:p-5 flex flex-col lg:flex-row justify-between items-start lg:items-center gap-4"
                            >
                              <div className="flex-1 min-w-0 space-y-1">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="font-black text-slate-900 text-base">
                                    {info.title}
                                  </span>
                                  {renderCaracterBadge(info)}
                                  {isAnulada && (
                                    <span className="bg-red-100 text-red-800 border border-red-200 text-xs font-extrabold px-2.5 py-0.5 rounded-md">
                                      Anulada (NC)
                                    </span>
                                  )}
                                  {item.nro_cheque && (
                                    <span className="bg-amber-100 text-amber-900 font-mono text-xs font-bold px-2.5 py-0.5 rounded-md inline-flex items-center gap-1">
                                      <CreditCard size={13} /> Cheque N° {item.nro_cheque}
                                    </span>
                                  )}
                                  {item.caja && (
                                    <span className="bg-blue-50 text-blue-800 text-xs font-bold px-2.5 py-0.5 rounded-md">
                                      Caja: {item.caja}
                                    </span>
                                  )}
                                </div>
                                <p className="text-sm text-slate-600">
                                  {formatArgDateTime(item.fecha, item.createdAt)} · {info.subtitle}
                                </p>
                              </div>

                              <div className="flex flex-wrap items-center gap-3 w-full lg:w-auto justify-between lg:justify-end">
                                <p
                                  className={`text-xl font-black font-mono ${
                                    isAnulada
                                      ? 'text-slate-400 line-through'
                                      : isDebt
                                        ? 'text-slate-900'
                                        : 'text-emerald-700'
                                  }`}
                                >
                                  {isVenta
                                    ? `-${formatPesos(Number(item.total_real_ars || item.monto_ars))}`
                                    : ['SALDO_PREVIO', 'AJUSTE_SALDO'].includes(item.metodo_pago) ||
                                        item.tipo === 'A_FAVOR'
                                      ? `${Number(item.monto_ars) < 0 ? '-' : '+'}${formatPesos(Number(item.monto_ars))}`
                                      : `+${formatPesos(Number(item.monto_ars || item.total_real_ars))}`}
                                </p>

                                <div className="flex items-center gap-2">
                                  {isVenta && (
                                    <button
                                      type="button"
                                      onClick={() => onDownloadSale({ ...item, client })}
                                      className="px-3 py-2 bg-blue-50 hover:bg-blue-600 text-blue-800 hover:text-white border border-blue-200 font-bold text-sm rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                                    >
                                      <Download size={15} />
                                      PDF
                                    </button>
                                  )}

                                  {isAnulada && item.cae_nota_credito && (
                                    <button
                                      type="button"
                                      onClick={() => generateCreditNotePDF({ ...item, client })}
                                      className="px-3 py-2 bg-red-50 hover:bg-red-600 text-red-800 hover:text-white border border-red-200 font-bold text-sm rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                                    >
                                      <Download size={15} />
                                      NC PDF
                                    </button>
                                  )}

                                  {matchingSale && (
                                    <button
                                      type="button"
                                      onClick={() => onDownloadSale({ ...matchingSale, client })}
                                      className="px-3 py-2 bg-slate-100 hover:bg-blue-50 text-slate-800 hover:text-blue-700 border border-slate-300 font-bold text-sm rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                                    >
                                      <Download size={15} />
                                      Factura PDF
                                    </button>
                                  )}

                                  {!isVenta && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        if (
                                          window.confirm(
                                            '¿Seguro que querés deshacer este cobro o ajuste?'
                                          )
                                        ) {
                                          onDeletePayment(item.id);
                                        }
                                      }}
                                      disabled={isDeletePaymentPending}
                                      className="px-3 py-2 border border-red-200 text-red-700 hover:bg-red-600 hover:text-white rounded-lg text-sm font-bold flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                                      title="Deshacer movimiento"
                                    >
                                      <Undo2 size={15} />
                                      Deshacer
                                    </button>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          {/* ═══════════════════ SECCIÓN 2: REGISTRAR COBRO ═══════════════════ */}
          {activeSection === 'cobrar' && (
            <div className="space-y-4">
              <div className="border-b border-slate-200 pb-3">
                <h3 className="text-lg font-black text-slate-900">Registrar Cobro</h3>
                <p className="text-sm text-slate-600">
                  Elegí la factura o ingresá el monto cobrado. Los saldos de arriba se actualizan al confirmar.
                </p>
              </div>
              <ClientPaymentModal
                isOpen={true}
                embedded={true}
                client={effectiveClient}
                pendingDebts={fullPendingDebts}
                paymentData={paymentData}
                setPaymentData={setPaymentData}
                onClose={() => onSectionChange('movimientos')}
                onSubmit={onPaymentSubmit}
                onSelectDebt={onSelectDebtForPayment}
                isPending={isPaymentPending}
              />
            </div>
          )}

          {/* ═══════════════════ SECCIÓN 3: SALDO A FAVOR ═══════════════════ */}
          {activeSection === 'favor' && (
            <div className="space-y-4">
              <div className="border-b border-slate-200 pb-3">
                <h3 className="text-lg font-black text-slate-900">Gestión de Saldo a Favor</h3>
                <p className="text-sm text-slate-600">
                  Cargá crédito a favor del cliente o usalo para cancelar facturas pendientes.
                </p>
              </div>
              <ClientCreditModal
                isOpen={true}
                embedded={true}
                client={effectiveClient}
                pendingDebts={fullPendingDebts}
                initialMode={creditInitialMode}
                onClose={() => onSectionChange('movimientos')}
                onSubmit={onCreditSubmit}
                isPending={isCreditPending}
              />
            </div>
          )}

          {/* ═══════════════════ SECCIÓN 4: AJUSTAR DEUDA ═══════════════════ */}
          {activeSection === 'deuda' && (
            <div className="space-y-4">
              <div className="border-b border-slate-200 pb-3">
                <h3 className="text-lg font-black text-slate-900">Ajustar o Cargar Deuda</h3>
                <p className="text-sm text-slate-600">
                  Modificá el saldo pendiente actual o sumá una deuda de un comprobante anterior.
                </p>
              </div>
              <ClientBalanceModal
                isOpen={true}
                embedded={true}
                client={effectiveClient}
                onClose={() => onSectionChange('movimientos')}
                onSubmit={onBalanceSubmit}
                isPending={isBalancePending}
              />
            </div>
          )}

          {/* ═══════════════════ SECCIÓN 5: DATOS DEL CLIENTE ═══════════════════ */}
          {activeSection === 'datos' && (
            <div className="space-y-8">
              <div className="space-y-4">
                <div className="border-b border-slate-200 pb-3">
                  <h3 className="text-lg font-black text-slate-900">Datos del Cliente</h3>
                  <p className="text-sm text-slate-600">
                    Podés revisar o actualizar cualquier dato fiscal o de contacto y guardar los cambios.
                  </p>
                </div>

                <ClientFormModal
                  isOpen={true}
                  embedded={true}
                  mode="edit"
                  initialData={effectiveClient}
                  onClose={() => onSectionChange('movimientos')}
                  onSubmit={onUpdateClient}
                  isPending={isUpdatePending}
                />
              </div>

              {/* Zona segura para eliminar cliente (evita clics accidentales) */}
              <div className="border-t border-slate-200 pt-6">
                <div className="bg-red-50/70 border border-red-200 rounded-xl p-5 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
                  <div>
                    <p className="text-base font-extrabold text-red-900">Eliminar cliente</p>
                    <p className="text-sm text-red-800 mt-0.5">
                      Esta acción borra el cliente y todo su historial de forma permanente.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRequestDeleteClient(effectiveClient.id)}
                    className="bg-white hover:bg-red-600 text-red-700 hover:text-white border-2 border-red-300 hover:border-red-600 px-4 py-2.5 rounded-lg font-extrabold text-sm flex items-center gap-2 transition-colors cursor-pointer shrink-0"
                  >
                    <Trash2 size={16} />
                    Eliminar cliente
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
