import { useState, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
} from 'recharts';
import {
  TrendingUp,
  TrendingDown,
  ShieldCheck,
  Calendar,
  DollarSign,
  Receipt,
  AlertCircle,
  CheckCircle2,
  Clock,
  FileText,
  ArrowRight,
  Calculator,
} from 'lucide-react';

import { clientService } from '../services/clientService';
import { currencyService } from '../services/currencyService';
import { quotationService } from '../services/quotationService';
import api from '../services/api';
import { usePrivacy } from '../context/PrivacyContext';
import { getLocalDateString } from '../utils/format';

const formatPesos = (val: number, decimals = 0) =>
  `$${Number(val || 0).toLocaleString('es-AR', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  })}`;

const MONTH_SHORT_NAMES = [
  'Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun',
  'Jul', 'Ago', 'Sep', 'Oct', 'Nov', 'Dic',
];

const CustomTooltip = ({ active, payload }: any) => {
  if (active && payload && payload.length) {
    const d = payload[0].payload;
    return (
      <div className="bg-slate-900 text-white px-4 py-3 rounded-lg shadow-xl border border-slate-700 space-y-1">
        <p className="text-xs font-bold text-slate-300">{d.label}</p>
        <p className="text-lg font-black font-mono text-white">{formatPesos(d.total, 2)}</p>
        <p className="text-xs text-blue-300 font-semibold">
          {d.count} {d.count === 1 ? 'comprobante' : 'comprobantes'}
        </p>
      </div>
    );
  }
  return null;
};

const Dashboard = () => {
  const { isManagementUnlocked } = usePrivacy();
  const [chartRange, setChartRange] = useState<'7d' | '6m'>('7d');

  const { data: clients = [], isLoading: loadingClients } = useQuery({
    queryKey: ['clients'],
    queryFn: clientService.getAll,
  });

  const { data: salesData, isLoading: loadingSales } = useQuery({
    queryKey: ['sales'],
    queryFn: async () => {
      const res = await api.get('/sales', { params: { limit: 1000 } });
      return res.data;
    },
  });

  const { data: quotationsData } = useQuery({
    queryKey: ['quotations'],
    queryFn: () => quotationService.getAll(1, 1000),
  });

  const { data: configData } = useQuery({
    queryKey: ['config'],
    queryFn: async () => {
      const res = await api.get('/config');
      return res.data;
    },
  });

  const { data: dolar } = useQuery({
    queryKey: ['dolar-bna'],
    queryFn: currencyService.getDolarOficial,
  });

  const sales = salesData?.data || [];
  const quotations = quotationsData?.data || [];

  // Filtrar ventas visibles según Modo Fiscal Oficial vs Gestión Comercial y excluir ANULADAS
  const activeVisibleSales = useMemo(() => {
    return sales.filter((s: any) => {
      if (s.estado_factura === 'ANULADA') return false;
      if (!isManagementUnlocked) {
        const isInternalRemito =
          String(s.tipo_comprobante || '').toLowerCase() === 'remito' && !s.cae;
        if (isInternalRemito) return false;
      }
      return true;
    });
  }, [sales, isManagementUnlocked]);

  const now = new Date();
  const todayStr = getLocalDateString(now);
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  const prevMonthDate = new Date(currentYear, currentMonth - 1, 1);
  const prevMonth = prevMonthDate.getMonth();
  const prevMonthYear = prevMonthDate.getFullYear();

  // ── KPIs principales ──
  const kpis = useMemo(() => {
    // 1. Facturado hoy
    const salesToday = activeVisibleSales.filter(
      (s: any) => getLocalDateString(new Date(s.fecha)) === todayStr
    );
    const totalToday = salesToday.reduce((acc: number, s: any) => acc + Number(s.total_real_ars || 0), 0);

    // 2. Facturado este mes vs mes anterior
    const salesThisMonth = activeVisibleSales.filter((s: any) => {
      const d = new Date(s.fecha);
      return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    });
    const totalThisMonth = salesThisMonth.reduce((acc: number, s: any) => acc + Number(s.total_real_ars || 0), 0);

    const salesPrevMonth = activeVisibleSales.filter((s: any) => {
      const d = new Date(s.fecha);
      return d.getMonth() === prevMonth && d.getFullYear() === prevMonthYear;
    });
    const totalPrevMonth = salesPrevMonth.reduce((acc: number, s: any) => acc + Number(s.total_real_ars || 0), 0);

    const monthVariation =
      totalPrevMonth > 0 ? ((totalThisMonth - totalPrevMonth) / totalPrevMonth) * 100 : null;

    // 3. Por cobrar Fiscal (ARCA) — separado estrictamente
    const fiscalDebtors = clients.filter((c: any) => Number(c.saldo_blanco || 0) < -0.05);
    const totalFiscalDebt = fiscalDebtors.reduce(
      (acc: number, c: any) => acc + Math.abs(Number(c.saldo_blanco || 0)),
      0
    );

    // 4a. Por cobrar Interno (Remitos) — solo Modo Gestión Comercial
    const internoDebtors = clients.filter((c: any) => Number(c.saldo_interno || 0) < -0.05);
    const totalInternoDebt = internoDebtors.reduce(
      (acc: number, c: any) => acc + Math.abs(Number(c.saldo_interno || 0)),
      0
    );

    // 4b. Presupuestos activos (Pendientes / Aceptados) — mostrado en Modo Fiscal Oficial
    const activeQuotes = quotations.filter(
      (q: any) => q.estado === 'PENDIENTE' || q.estado === 'ACEPTADO'
    );
    const totalActiveQuotes = activeQuotes.reduce(
      (acc: number, q: any) => acc + Number(q.total_real_ars || 0),
      0
    );

    return {
      totalToday,
      countToday: salesToday.length,
      totalThisMonth,
      countThisMonth: salesThisMonth.length,
      monthVariation,
      totalFiscalDebt,
      fiscalDebtorsCount: fiscalDebtors.length,
      totalInternoDebt,
      internoDebtorsCount: internoDebtors.length,
      totalActiveQuotes,
      activeQuotesCount: activeQuotes.length,
    };
  }, [activeVisibleSales, clients, quotations, todayStr, currentMonth, currentYear, prevMonth, prevMonthYear]);

  // ── Datos del gráfico (Últimos 7 días o Últimos 6 meses) ──
  const chartData = useMemo(() => {
    if (chartRange === '7d') {
      const days = [...Array(7)]
        .map((_, i) => {
          const d = new Date();
          d.setDate(d.getDate() - i);
          return getLocalDateString(d);
        })
        .reverse();

      return days.map((dateStr) => {
        const daySales = activeVisibleSales.filter(
          (s: any) => getLocalDateString(new Date(s.fecha)) === dateStr
        );
        const total = daySales.reduce((acc: number, s: any) => acc + Number(s.total_real_ars || 0), 0);
        const parts = dateStr.split('-');
        return {
          label: `${parts[2]}/${parts[1]}`,
          total,
          count: daySales.length,
        };
      });
    }

    // Últimos 6 meses
    const months = [...Array(6)]
      .map((_, i) => {
        const d = new Date(currentYear, currentMonth - i, 1);
        return { month: d.getMonth(), year: d.getFullYear() };
      })
      .reverse();

    return months.map(({ month, year }) => {
      const monthSales = activeVisibleSales.filter((s: any) => {
        const d = new Date(s.fecha);
        return d.getMonth() === month && d.getFullYear() === year;
      });
      const total = monthSales.reduce((acc: number, s: any) => acc + Number(s.total_real_ars || 0), 0);
      return {
        label: `${MONTH_SHORT_NAMES[month]} ${String(year).slice(-2)}`,
        total,
        count: monthSales.length,
      };
    });
  }, [activeVisibleSales, chartRange, currentMonth, currentYear]);

  const chartPeriodTotal = useMemo(
    () => chartData.reduce((acc, d) => acc + d.total, 0),
    [chartData]
  );

  // ── Top 5 Clientes con deuda pendiente ──
  const topDebtors = useMemo(() => {
    return clients
      .map((c: any) => {
        const deudaFiscal = Number(c.saldo_blanco || 0) < -0.05 ? Math.abs(Number(c.saldo_blanco)) : 0;
        const deudaInterno =
          isManagementUnlocked && Number(c.saldo_interno || 0) < -0.05
            ? Math.abs(Number(c.saldo_interno))
            : 0;
        return {
          ...c,
          deudaFiscal,
          deudaInterno,
          sortKey: deudaFiscal + deudaInterno,
        };
      })
      .filter((c: any) => c.sortKey > 0)
      .sort((a: any, b: any) => b.sortKey - a.sortKey)
      .slice(0, 5);
  }, [clients, isManagementUnlocked]);

  // ── Últimos 5 comprobantes activos ──
  const recentSales = useMemo(() => activeVisibleSales.slice(0, 5), [activeVisibleSales]);

  if (loadingClients || loadingSales) {
    return (
      <div className="py-20 text-center space-y-3">
        <div className="w-9 h-9 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
        <p className="font-bold text-base text-slate-600">Cargando resumen del negocio...</p>
      </div>
    );
  }

  const todayFormatted = new Intl.DateTimeFormat('es-AR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(now);

  const monthNameFormatted = new Intl.DateTimeFormat('es-AR', { month: 'long' }).format(now);
  const isProduction = configData?.modo_produccion === true;
  const puntoVenta = configData?.punto_venta || 1;

  return (
    <div className="space-y-7 animate-fade-in">
      {/* ── ENCABEZADO CALMO Y CLARO ── */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b-2 border-slate-900 pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
            Resumen del Negocio
          </h1>
          <p className="text-sm font-semibold text-slate-600 capitalize flex items-center gap-1.5 mt-1">
            <Calendar size={15} className="text-slate-500" />
            {todayFormatted}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`text-xs font-extrabold px-3 py-2 rounded-lg flex items-center gap-1.5 border ${
              isProduction
                ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                : 'bg-amber-50 text-amber-900 border-amber-300'
            }`}
          >
            <ShieldCheck size={15} />
            {isProduction ? `ARCA Producción · PV ${puntoVenta}` : `Homologación AFIP · PV ${puntoVenta}`}
          </span>

          {dolar && (
            <span className="text-xs font-extrabold px-3 py-2 rounded-lg bg-blue-50 text-blue-900 border border-blue-200 flex items-center gap-1 font-mono">
              <DollarSign size={14} className="text-blue-600" />
              USD BNA: {formatPesos(Number(dolar), 2)}
            </span>
          )}
        </div>
      </div>

      {/* ── 4 MÉTRICAS CLAVE (GRANDES Y FÁCILES DE INTERPRETAR) ── */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        {/* 1. Facturado Hoy */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-extrabold text-slate-700">Facturado Hoy</span>
            <div className="w-9 h-9 rounded-lg bg-blue-50 text-blue-600 flex items-center justify-center">
              <Receipt size={19} />
            </div>
          </div>
          <p className="text-2xl sm:text-3xl font-black font-mono text-slate-900 tracking-tight">
            {formatPesos(kpis.totalToday)}
          </p>
          <p className="text-sm text-slate-600 pt-2 border-t border-slate-100">
            {kpis.countToday === 0
              ? 'Sin emisiones hoy todavía'
              : `${kpis.countToday} ${kpis.countToday === 1 ? 'comprobante hoy' : 'comprobantes hoy'}`}
          </p>
        </div>

        {/* 2. Facturado este Mes */}
        <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col justify-between space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-sm font-extrabold text-slate-700 capitalize">
              Facturado en {monthNameFormatted}
            </span>
            <div className="w-9 h-9 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center">
              <TrendingUp size={19} />
            </div>
          </div>
          <p className="text-2xl sm:text-3xl font-black font-mono text-slate-900 tracking-tight">
            {formatPesos(kpis.totalThisMonth)}
          </p>
          <div className="flex items-center justify-between gap-2 text-sm pt-2 border-t border-slate-100">
            <span className="text-slate-600">
              {kpis.countThisMonth} {kpis.countThisMonth === 1 ? 'comprobante' : 'comprobantes'}
            </span>
            {kpis.monthVariation !== null && (
              <span
                className={`inline-flex items-center gap-0.5 font-extrabold text-xs px-2 py-0.5 rounded-md ${
                  kpis.monthVariation >= 0
                    ? 'bg-emerald-100 text-emerald-800'
                    : 'bg-red-100 text-red-800'
                }`}
              >
                {kpis.monthVariation >= 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                {kpis.monthVariation >= 0 ? '+' : ''}
                {kpis.monthVariation.toFixed(0)}% vs mes ant.
              </span>
            )}
          </div>
        </div>

        {/* 3. Por Cobrar — Fiscal (ARCA) */}
        <div
          className={`bg-white border-2 rounded-xl p-5 shadow-xs flex flex-col justify-between space-y-3 ${
            kpis.totalFiscalDebt > 0 ? 'border-red-200' : 'border-emerald-200'
          }`}
        >
          <div className="flex items-center justify-between">
            <span className="text-sm font-extrabold text-slate-700">Por Cobrar (Fiscal ARCA)</span>
            <div
              className={`w-9 h-9 rounded-lg flex items-center justify-center ${
                kpis.totalFiscalDebt > 0
                  ? 'bg-red-50 text-red-600'
                  : 'bg-emerald-50 text-emerald-600'
              }`}
            >
              {kpis.totalFiscalDebt > 0 ? <AlertCircle size={19} /> : <CheckCircle2 size={19} />}
            </div>
          </div>
          <p
            className={`text-2xl sm:text-3xl font-black font-mono tracking-tight ${
              kpis.totalFiscalDebt > 0 ? 'text-red-700' : 'text-emerald-700'
            }`}
          >
            {kpis.totalFiscalDebt > 0 ? formatPesos(kpis.totalFiscalDebt) : 'Al día'}
          </p>
          <p className="text-sm text-slate-600 pt-2 border-t border-slate-100">
            {kpis.fiscalDebtorsCount === 0
              ? 'Ningún cliente debe facturas'
              : `${kpis.fiscalDebtorsCount} ${kpis.fiscalDebtorsCount === 1 ? 'cliente con deuda' : 'clientes con deuda'}`}
          </p>
        </div>

        {/* 4. Tarjeta Dinámica: Por Cobrar Interno (Modo Gestión) o Presupuestos Activos (Modo Fiscal) */}
        {isManagementUnlocked ? (
          <div
            className={`bg-white border-2 rounded-xl p-5 shadow-xs flex flex-col justify-between space-y-3 ${
              kpis.totalInternoDebt > 0 ? 'border-amber-300' : 'border-slate-200'
            }`}
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-extrabold text-slate-700">Por Cobrar (Remitos)</span>
              <div className="w-9 h-9 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
                <Clock size={19} />
              </div>
            </div>
            <p
              className={`text-2xl sm:text-3xl font-black font-mono tracking-tight ${
                kpis.totalInternoDebt > 0 ? 'text-amber-800' : 'text-slate-800'
              }`}
            >
              {kpis.totalInternoDebt > 0 ? formatPesos(kpis.totalInternoDebt) : 'Al día'}
            </p>
            <p className="text-sm text-slate-600 pt-2 border-t border-slate-100">
              {kpis.internoDebtorsCount === 0
                ? 'Sin remitos pendientes'
                : `${kpis.internoDebtorsCount} ${kpis.internoDebtorsCount === 1 ? 'cliente con remitos' : 'clientes con remitos'}`}
            </p>
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl p-5 shadow-xs flex flex-col justify-between space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-sm font-extrabold text-slate-700">Presupuestos Abiertos</span>
              <div className="w-9 h-9 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
                <Calculator size={19} />
              </div>
            </div>
            <p className="text-2xl sm:text-3xl font-black font-mono text-slate-900 tracking-tight">
              {formatPesos(kpis.totalActiveQuotes)}
            </p>
            <p className="text-sm text-slate-600 pt-2 border-t border-slate-100">
              {kpis.activeQuotesCount === 0
                ? 'Sin presupuestos pendientes'
                : `${kpis.activeQuotesCount} ${kpis.activeQuotesCount === 1 ? 'presupuesto activo' : 'presupuestos activos'}`}
            </p>
          </div>
        )}
      </div>

      {/* ── GRÁFICO PRINCIPAL DE EVOLUCIÓN (7 DÍAS / 6 MESES) ── */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-7 shadow-xs space-y-5">
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-slate-200 pb-4">
          <div>
            <h2 className="text-lg font-black text-slate-900">
              Evolución de Facturación
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Total del período:{' '}
              <strong className="font-mono text-slate-900">{formatPesos(chartPeriodTotal, 2)}</strong>{' '}
              <span className="text-slate-500">(sin contar facturas anuladas)</span>
            </p>
          </div>

          <div className="inline-flex bg-slate-100 border border-slate-200 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setChartRange('7d')}
              className={`px-4 py-2 rounded-md text-sm font-extrabold transition-all cursor-pointer ${
                chartRange === '7d'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Últimos 7 días
            </button>
            <button
              type="button"
              onClick={() => setChartRange('6m')}
              className={`px-4 py-2 rounded-md text-sm font-extrabold transition-all cursor-pointer ${
                chartRange === '6m'
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'text-slate-700 hover:text-slate-900'
              }`}
            >
              Últimos 6 meses
            </button>
          </div>
        </div>

        <div className="h-[280px] w-full min-w-0">
          <ResponsiveContainer width="100%" height="100%" minWidth={0} minHeight={260}>
            <BarChart data={chartData} margin={{ top: 10, right: 12, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
              <XAxis
                dataKey="label"
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#334155', fontSize: 13, fontWeight: 700 }}
                dy={8}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fill: '#475569', fontSize: 12, fontWeight: 600 }}
                width={65}
                tickFormatter={(val) => {
                  if (val >= 1000000) return `$${(val / 1000000).toFixed(1)}M`;
                  if (val >= 1000) return `$${(val / 1000).toFixed(0)}k`;
                  return `$${val}`;
                }}
              />
              <Tooltip content={<CustomTooltip />} cursor={{ fill: '#f1f5f9' }} />
              <Bar dataKey="total" fill="#2563eb" radius={[6, 6, 0, 0]} maxBarSize={52} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* ── DOS PANELES PRÁCTICOS DE SEGUIMIENTO ── */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Panel Izquierdo: Clientes con Saldo Pendiente */}
        <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden flex flex-col">
          <div className="px-5 sm:px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-900">
                Mayores Saldos Pendientes
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Clientes con cobros pendientes ordenados de mayor a menor
              </p>
            </div>
            <Link
              to="/clientes"
              className="text-sm font-extrabold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1 shrink-0"
            >
              Ver todos <ArrowRight size={15} />
            </Link>
          </div>

          <div className="p-5 flex-1">
            {topDebtors.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <CheckCircle2 size={38} className="text-emerald-600 mx-auto" />
                <p className="text-base font-extrabold text-slate-900">
                  ¡Toda la cartera está al día!
                </p>
                <p className="text-sm text-slate-600">
                  No hay clientes con deuda pendiente en este momento.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {topDebtors.map((c: any) => (
                  <div
                    key={c.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <p className="font-extrabold text-slate-900 text-base truncate">
                        {c.razon_social}
                      </p>
                      <p className="text-xs text-slate-600 font-mono">CUIT: {c.cuit || 'Sin CUIT'}</p>
                    </div>
                    <div className="text-right shrink-0 space-y-0.5">
                      {c.deudaFiscal > 0 && (
                        <p className="font-mono font-black text-base text-red-700">
                          {isManagementUnlocked ? 'Fiscal: ' : ''}
                          {formatPesos(c.deudaFiscal, 2)}
                        </p>
                      )}
                      {isManagementUnlocked && c.deudaInterno > 0 && (
                        <p className="font-mono font-bold text-sm text-amber-800">
                          Remitos: {formatPesos(c.deudaInterno, 2)}
                        </p>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Panel Derecho: Últimas 5 Emisiones Activas */}
        <section className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden flex flex-col">
          <div className="px-5 sm:px-6 py-4 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-black text-slate-900">
                Últimas Emisiones Activas
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Los comprobantes más recientes registrados en el sistema
              </p>
            </div>
            <Link
              to="/facturacion"
              className="text-sm font-extrabold text-blue-700 hover:text-blue-900 inline-flex items-center gap-1 shrink-0"
            >
              Ver todas <ArrowRight size={15} />
            </Link>
          </div>

          <div className="p-5 flex-1">
            {recentSales.length === 0 ? (
              <div className="py-10 text-center space-y-2">
                <FileText size={38} className="text-slate-400 mx-auto" />
                <p className="text-base font-extrabold text-slate-800">
                  Sin emisiones activas todavía
                </p>
                <p className="text-sm text-slate-600">
                  Cuando emitas una factura desde &ldquo;Nueva Factura&rdquo;, aparecerá resumida acá.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {recentSales.map((s: any) => (
                  <div
                    key={s.id}
                    className="py-3.5 first:pt-0 last:pb-0 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-extrabold text-slate-900 text-base truncate">
                          {s.client?.razon_social || 'Consumidor Final'}
                        </span>
                        <span className="text-xs font-bold bg-blue-50 text-blue-800 border border-blue-200 px-2 py-0.5 rounded-md">
                          {s.tipo_comprobante}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600 mt-0.5">
                        {new Date(s.fecha).toLocaleDateString('es-AR')}
                        {s.nro_comprobante ? ` · N° ${s.nro_comprobante}` : ''}
                      </p>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono font-black text-base text-slate-900">
                        {formatPesos(Number(s.total_real_ars || 0), 2)}
                      </p>
                      <span
                        className={`text-xs font-bold ${
                          s.cae
                            ? 'text-emerald-700'
                            : s.tipo_comprobante === 'Remito' && s.estado_factura === 'FACTURADO'
                              ? 'text-purple-700'
                              : 'text-amber-700'
                        }`}
                      >
                        {s.cae
                          ? 'Autorizada'
                          : s.tipo_comprobante === 'Remito' && s.estado_factura === 'FACTURADO'
                            ? 'Emitido'
                            : 'Pendiente'}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};

export default Dashboard;
