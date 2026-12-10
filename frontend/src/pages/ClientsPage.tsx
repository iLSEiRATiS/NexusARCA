import { useState, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { clientService, type Client } from '../services/clientService';
import { toast } from 'sonner';
import { generateAccountStatementPDF, generateSalePDF } from '../services/pdfService';
import ConfirmModal from '../components/ConfirmModal';
import { TableSkeleton } from '../components/Skeletons';
import { Plus, Search, X } from 'lucide-react';

import { ClientFormModal } from '../components/clients/ClientFormModal';
import type { PaymentDataState } from '../components/clients/ClientPaymentModal';
import { ClientDetailModal, type ClientWorkspaceSection } from '../components/clients/ClientDetailModal';
import { ClientsTable } from '../components/clients/ClientsTable';
import { getDocumentClassification } from '../utils/accountLedger';
import { getLocalDateString, parseArgNumber } from '../utils/format';
import { usePrivacy } from '../context/PrivacyContext';

const createEmptyPaymentData = (defaultImputacion: 'BLANCO' | 'INTERNO' = 'BLANCO'): PaymentDataState => ({
  monto: '',
  metodo: 'EFECTIVO',
  referencia: '',
  imputacion: defaultImputacion,
  fecha: getLocalDateString(),
  nro_cheque: '',
  fecha_vto_cheque: '',
  caja: '',
});

const ClientsPage = () => {
  const { isManagementUnlocked } = usePrivacy();
  const queryClient = useQueryClient();
  const [searchTerm, setSearchTerm] = useState('');

  // Vista activa: Lista ↔ Alta de Cliente ↔ Ventana Única de Cliente
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false);
  const [selectedClient, setSelectedClient] = useState<Client | null>(null);
  const [activeSection, setActiveSection] = useState<ClientWorkspaceSection>('movimientos');
  const [creditInitialMode, setCreditInitialMode] = useState<'add' | 'impute'>('add');

  // Estado del formulario de cobro (dentro de la ventana única)
  const [paymentData, setPaymentData] = useState<PaymentDataState>(createEmptyPaymentData('BLANCO'));

  // Modal confirmación eliminar
  const [deleteConfirm, setDeleteConfirm] = useState<{ isOpen: boolean; clientId: number | null }>({
    isOpen: false,
    clientId: null,
  });

  // ── Queries ──────────────────────────────────────────────────────────────
  const { data: clients = [], isLoading } = useQuery({
    queryKey: ['clients'],
    queryFn: clientService.getAll,
  });

  const { data: clientDetails, isLoading: isLoadingDetails } = useQuery({
    queryKey: ['client', selectedClient?.id],
    queryFn: async () => {
      if (!selectedClient?.id) return null;
      return await clientService.getById(selectedClient.id);
    },
    enabled: !!selectedClient?.id,
  });

  // Mantener selectedClient sincronizado con la lista fresca
  useEffect(() => {
    if (selectedClient && clients.length > 0) {
      const refreshed = clients.find((c: Client) => c.id === selectedClient.id);
      if (refreshed) {
        setSelectedClient(refreshed);
      }
    }
  }, [clients]);

  // ── Mutaciones ───────────────────────────────────────────────────────────
  const createMutation = useMutation({
    mutationFn: clientService.create,
    onSuccess: (newClient) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      setIsCreateModalOpen(false);
      toast.success('Cliente registrado correctamente');
      if (newClient?.id) {
        setSelectedClient(newClient);
        setActiveSection('movimientos');
      }
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || err.message || 'Error al registrar cliente';
      toast.error(msg);
    },
  });

  const updateMutation = useMutation({
    mutationFn: (data: any) => {
      if (!selectedClient?.id) throw new Error('No hay cliente seleccionado');
      return clientService.update(selectedClient.id, data);
    },
    onSuccess: (updatedClient) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client', selectedClient?.id] });
      setSelectedClient((prev: any) => (prev ? { ...prev, ...updatedClient } : updatedClient));
      toast.success('Datos del cliente actualizados');
    },
    onError: (err: any) => {
      const msg = err.response?.data?.message || err.message || 'Error al actualizar cliente';
      toast.error(msg);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: clientService.delete,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      toast.success('Cliente eliminado');
      setDeleteConfirm({ isOpen: false, clientId: null });
      setSelectedClient(null);
      setActiveSection('movimientos');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || 'Error al eliminar cliente');
    },
  });

  const paymentMutation = useMutation({
    mutationFn: async (data: any) => {
      if (!selectedClient?.id) throw new Error('No hay cliente seleccionado');
      return clientService.registerPayment(selectedClient.id, data);
    },
    onSuccess: (result: any) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client', selectedClient?.id] });
      if (result?.client) {
        setSelectedClient(result.client);
      }
      setPaymentData(createEmptyPaymentData('BLANCO'));
      setActiveSection('movimientos');
      toast.success('Cobro registrado correctamente');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || err.message || 'Error al registrar cobro');
    },
  });

  const deletePaymentMutation = useMutation({
    mutationFn: async (paymentId: number) => {
      if (!selectedClient?.id) throw new Error('No hay cliente seleccionado');
      return clientService.deletePayment(selectedClient.id, paymentId);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client', selectedClient?.id] });
      toast.success('Movimiento deshecho correctamente');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || err.message || 'Error al deshacer movimiento');
    },
  });

  const loadCreditMutation = useMutation({
    mutationFn: async (data: any) => {
      if (!selectedClient?.id) throw new Error('No hay cliente seleccionado');
      return clientService.loadCredit(selectedClient.id, data);
    },
    onSuccess: (updatedClient, variables) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client', updatedClient.id] });
      setSelectedClient((prev: any) => (prev?.id === updatedClient.id ? { ...prev, ...updatedClient } : prev));
      setActiveSection('movimientos');
      toast.success(
        variables.imputar_a_deuda
          ? 'Saldo a favor aplicado a la factura correctamente'
          : 'Saldo a favor actualizado correctamente'
      );
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || err.message || 'Error al actualizar el saldo a favor');
    },
  });

  const updateBalanceMutation = useMutation({
    mutationFn: async (data: any) => {
      if (!selectedClient?.id) throw new Error('No hay cliente seleccionado');
      return clientService.update(selectedClient.id, data);
    },
    onSuccess: (updatedClient) => {
      queryClient.invalidateQueries({ queryKey: ['clients'] });
      queryClient.invalidateQueries({ queryKey: ['client', selectedClient?.id] });
      setSelectedClient((prev: any) => (prev ? { ...prev, ...updatedClient } : updatedClient));
      setActiveSection('movimientos');
      toast.success('Saldo actualizado correctamente');
    },
    onError: (err: any) => {
      toast.error(err.response?.data?.message || err.message || 'Error al actualizar saldos');
    },
  });

  // ── Helpers ──────────────────────────────────────────────────────────────
  const handleSelectClient = (client: Client) => {
    setSelectedClient(client);
    setActiveSection('movimientos');
    setIsCreateModalOpen(false);
    const defaultImp =
      isManagementUnlocked &&
      Number(client.saldo_blanco || 0) >= -0.05 &&
      Number(client.saldo_interno || 0) < -0.05
        ? 'INTERNO'
        : 'BLANCO';
    setPaymentData(createEmptyPaymentData(defaultImp));
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSectionChange = (section: ClientWorkspaceSection) => {
    if (section === 'cobrar' && selectedClient) {
      const defaultImp =
        isManagementUnlocked &&
        Number(selectedClient.saldo_blanco || 0) >= -0.05 &&
        Number(selectedClient.saldo_interno || 0) < -0.05
          ? 'INTERNO'
          : 'BLANCO';
      setPaymentData(createEmptyPaymentData(defaultImp));
    }
    if (section === 'favor') {
      setCreditInitialMode('add');
    }
    setActiveSection(section);
  };

  const applyDebtToPayment = (item: any) => {
    const isVenta = item.type === 'venta';
    const rawMonto =
      item.saldoPendiente !== undefined
        ? Number(item.saldoPendiente)
        : isVenta
          ? Number(item.total_real_ars || item.monto_ars || 0)
          : Math.abs(Number(item.monto_ars || 0));

    const info = item.classification || getDocumentClassification(item);
    const imputacion = info.caracter === 'INTERNO' || item.tipo === 'INTERNO' ? 'INTERNO' : 'BLANCO';
    const referencia = `Cobro ${info.title}`;

    setPaymentData({
      monto: rawMonto,
      metodo: 'EFECTIVO',
      referencia,
      imputacion,
      fecha: getLocalDateString(),
      nro_cheque: '',
      fecha_vto_cheque: '',
      caja: '',
    });
  };

  const handleQuickPay = (item: any) => {
    applyDebtToPayment(item);
    setActiveSection('cobrar');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePaymentSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const monto = parseArgNumber(paymentData.monto);
    if (!selectedClient?.id) {
      toast.error('No hay cliente seleccionado');
      return;
    }
    if (isNaN(monto) || monto <= 0) {
      toast.error('El monto debe ser un número mayor a 0');
      return;
    }

    if (paymentData.metodo === 'SALDO_A_FAVOR') {
      const isInterno = paymentData.imputacion === 'INTERNO';
      const available = isInterno
        ? Math.max(0, Number(selectedClient.saldo_a_favor_interno || 0))
        : Math.max(0, Number(selectedClient.saldo_a_favor_blanco ?? selectedClient.saldo_a_favor ?? 0));
      if (monto > available + 0.001) {
        toast.error(
          `El monto ($${monto.toLocaleString('es-AR', { minimumFractionDigits: 2 })}) supera el saldo a favor ${isInterno ? 'interno' : 'fiscal'} disponible ($${available.toLocaleString('es-AR', { minimumFractionDigits: 2 })})`
        );
        return;
      }
    }

    paymentMutation.mutate({ ...paymentData, monto });
  };

  const handleExportStatement = () => {
    if (!selectedClient || !clientDetails) return;
    const rawSales = (clientDetails.sales || []).filter((s: any) => {
      if (isManagementUnlocked) return true;
      return !(String(s.tipo_comprobante || '').toLowerCase() === 'remito' && !s.cae);
    });
    const rawPayments = (clientDetails.payments || []).filter((p: any) => {
      if (isManagementUnlocked) return true;
      if (p.tipo === 'INTERNO') return false;
      if (p.tipo === 'A_FAVOR' && /\[interno\]|\binterno\b/i.test(p.referencia || '')) return false;
      return true;
    });
    const history = [
      ...rawSales.map((s: any) => ({ ...s, tipo_original: s.tipo, tipo: 'FACTURACIÓN' })),
      ...rawPayments.map((p: any) => ({ ...p, tipo_original: p.tipo, tipo: 'COBRO' })),
    ].sort((a, b) => new Date(b.fecha).getTime() - new Date(a.fecha).getTime());
    generateAccountStatementPDF(clientDetails || selectedClient, history, {
      showInternal: isManagementUnlocked,
    });
  };

  if (isLoading) {
    return (
      <div className="p-6 md:p-10">
        <TableSkeleton />
      </div>
    );
  }

  return (
    <div className="animate-fade-in space-y-6">
      {/* Encabezado Principal (solo visible cuando estamos en la lista o alta) */}
      {!selectedClient && (
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 border-b-2 border-slate-900 pb-5">
          <div>
            <h1 className="text-2xl sm:text-3xl font-black text-slate-900 tracking-tight">
              Clientes y Cuentas Corrientes
            </h1>
            <p className="text-sm text-slate-600 mt-0.5">
              Hacé clic en cualquier cliente para ver sus facturas, cobrar o editar sus datos
            </p>
          </div>

          {!isCreateModalOpen && (
            <button
              type="button"
              onClick={() => setIsCreateModalOpen(true)}
              className="w-full md:w-auto bg-blue-600 hover:bg-blue-700 text-white px-5 py-3 rounded-lg font-extrabold text-sm flex items-center justify-center gap-2 shadow-sm transition-colors cursor-pointer shrink-0"
            >
              <Plus size={18} />
              Nuevo Cliente
            </button>
          )}
        </div>
      )}

      {/* Buscador grande y cómodo en la lista */}
      {!selectedClient && !isCreateModalOpen && (
        <div className="relative">
          <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
          <input
            type="text"
            placeholder="Buscar cliente por nombre o CUIT..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full bg-white border-2 border-slate-300 focus:border-blue-600 rounded-xl pl-12 pr-10 py-3.5 text-base font-semibold text-slate-900 outline-none transition-all placeholder:text-slate-500 placeholder:font-normal shadow-xs"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-800 p-1 cursor-pointer"
              title="Limpiar búsqueda"
            >
              <X size={18} />
            </button>
          )}
        </div>
      )}

      {/* Alta de Cliente */}
      <ClientFormModal
        isOpen={isCreateModalOpen}
        mode="create"
        onClose={() => setIsCreateModalOpen(false)}
        onSubmit={(data) => createMutation.mutate(data)}
        isPending={createMutation.isPending}
      />

      {/* Ventana Única del Cliente Seleccionado */}
      <ClientDetailModal
        isOpen={Boolean(selectedClient)}
        client={selectedClient}
        clientDetails={clientDetails}
        isLoadingDetails={isLoadingDetails}
        activeSection={activeSection}
        onSectionChange={handleSectionChange}
        onClose={() => {
          setSelectedClient(null);
          setActiveSection('movimientos');
        }}
        paymentData={paymentData}
        setPaymentData={setPaymentData}
        onPaymentSubmit={handlePaymentSubmit}
        onSelectDebtForPayment={applyDebtToPayment}
        onQuickPay={handleQuickPay}
        isPaymentPending={paymentMutation.isPending}
        creditInitialMode={creditInitialMode}
        onCreditSubmit={(data) => loadCreditMutation.mutate(data)}
        isCreditPending={loadCreditMutation.isPending}
        onBalanceSubmit={(data) => updateBalanceMutation.mutate(data)}
        isBalancePending={updateBalanceMutation.isPending}
        onUpdateClient={(data) => updateMutation.mutate(data)}
        isUpdatePending={updateMutation.isPending}
        onRequestDeleteClient={(id) => setDeleteConfirm({ isOpen: true, clientId: id })}
        onDeletePayment={(id) => deletePaymentMutation.mutate(id)}
        isDeletePaymentPending={deletePaymentMutation.isPending}
        onDownloadSale={(s) => generateSalePDF(s)}
        onExportStatement={handleExportStatement}
      />

      {/* Lista Simplificada de Clientes */}
      {!selectedClient && !isCreateModalOpen && (
        <ClientsTable
          clients={clients}
          searchTerm={searchTerm}
          onSelectClient={handleSelectClient}
        />
      )}

      {/* Modal Confirmación Eliminación */}
      <ConfirmModal
        isOpen={deleteConfirm.isOpen}
        title="¿ELIMINAR CLIENTE?"
        message="Esta acción es irreversible y eliminará todo el historial contable y de comprobantes asociado a este cliente. ¿Estás seguro de continuar?"
        onConfirm={() => {
          if (deleteConfirm.clientId) {
            deleteMutation.mutate(deleteConfirm.clientId);
          }
        }}
        onCancel={() => setDeleteConfirm({ isOpen: false, clientId: null })}
        confirmText="ELIMINAR PERMANENTEMENTE"
        variant="danger"
      />
    </div>
  );
};

export default ClientsPage;
