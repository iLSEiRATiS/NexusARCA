import { useState, useRef } from 'react';
import { Search, UserPlus, AlertTriangle, Building2, Wallet, CheckCircle2, X } from 'lucide-react';
import { usePrivacy } from '../../context/PrivacyContext';

const CONDICION_IVA_LABELS: Record<string, string> = {
  RESPONSABLE_INSCRIPTO: 'Responsable Inscripto',
  MONOTRIBUTO: 'Monotributo',
  EXENTO: 'Exento',
  CONSUMIDOR_FINAL: 'Consumidor Final',
  NO_CATEGORIZADO: 'No Categorizado',
};

interface ClientSearchInputProps {
  clientCuit: string;
  onClientCuitChange: (cuit: string) => void;
  selectedClient: any | undefined;
  filteredClients: any[];
  onSelectClient: (client: any) => void;
  onClearClient?: () => void;
  onOpenQuickRegister: (prefillQuery?: string) => void;
  unmatchedCsvClient?: string | null;
  stepNumber?: string;
  title?: string;
  children?: React.ReactNode;
}

export const ClientSearchInput = ({
  clientCuit,
  onClientCuitChange,
  selectedClient,
  filteredClients,
  onSelectClient,
  onClearClient,
  onOpenQuickRegister,
  unmatchedCsvClient,
  stepNumber = '1',
  title = 'Cliente',
  children,
}: ClientSearchInputProps) => {
  const { isManagementUnlocked } = usePrivacy();
  const [showDropdown, setShowDropdown] = useState(false);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const cuitNoRegistrado = clientCuit.trim().length >= 4 && !selectedClient && filteredClients.length === 0;

  const handleClear = () => {
    if (onClearClient) {
      onClearClient();
    } else {
      onClientCuitChange('');
    }
    setTimeout(() => {
      inputRef.current?.focus();
      setShowDropdown(true);
    }, 30);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && filteredClients.length === 1) {
      e.preventDefault();
      onSelectClient(filteredClients[0]);
      setShowDropdown(false);
    }
  };

  const saldoMostrado = selectedClient
    ? isManagementUnlocked
      ? Number(selectedClient.saldo_deuda || 0)
      : Number(selectedClient.saldo_blanco || 0)
    : 0;

  return (
    <section className="bg-white border border-slate-200 p-5 sm:p-6 rounded-lg shadow-xs space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
          <span className="w-7 h-7 bg-slate-900 text-white rounded-full flex items-center justify-center text-sm font-black shrink-0">
            {stepNumber}
          </span>
          {title}
        </h2>

        {!selectedClient && (
          <button
            type="button"
            onClick={() => onOpenQuickRegister(clientCuit || unmatchedCsvClient || '')}
            className="text-sm font-bold text-blue-700 hover:text-blue-900 hover:bg-blue-50 border border-blue-200 px-3.5 py-2 rounded-md flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <UserPlus size={16} />
            Nuevo Cliente
          </button>
        )}
      </div>

      {/* Aviso si el CSV traía un cliente que no se encontró */}
      {!selectedClient && unmatchedCsvClient && (
        <div className="p-4 bg-amber-50 border border-amber-300 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-amber-950">
            <AlertTriangle size={20} className="text-amber-600 shrink-0 mt-0.5" />
            <div className="text-sm">
              <p className="font-bold">
                El archivo CSV indica &ldquo;{unmatchedCsvClient}&rdquo;, pero no coincide con ningún cliente cargado.
              </p>
              <p className="text-amber-800 mt-0.5">
                Buscalo abajo o registralo en un segundo sin perder los artículos.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onOpenQuickRegister(unmatchedCsvClient)}
            className="bg-slate-900 hover:bg-blue-600 text-white px-4 py-2.5 text-sm font-bold rounded-md transition-colors flex items-center justify-center gap-2 shrink-0 cursor-pointer"
          >
            <UserPlus size={16} />
            Registrar &ldquo;{unmatchedCsvClient}&rdquo;
          </button>
        </div>
      )}

      {/* Cliente seleccionado vs Buscador */}
      {selectedClient ? (
        <div className="p-4 sm:p-5 bg-emerald-50/70 border-2 border-emerald-300 rounded-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
          <div className="flex items-start gap-3 min-w-0">
            <CheckCircle2 size={24} className="text-emerald-600 shrink-0 mt-0.5" />
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-900 font-black text-lg leading-tight">
                  {selectedClient.razon_social}
                </span>
                <span className="px-2.5 py-0.5 text-xs font-bold bg-blue-600 text-white rounded-md">
                  {CONDICION_IVA_LABELS[selectedClient.condicion_iva] || selectedClient.condicion_iva?.replace(/_/g, ' ')}
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-700 mt-1">
                <span className="font-mono font-semibold">CUIT: {selectedClient.cuit || 'Sin CUIT'}</span>
                <span className="inline-flex items-center gap-1.5 font-semibold">
                  <Wallet size={15} className="text-slate-500" />
                  Saldo:
                  <span className={`font-mono font-extrabold ${saldoMostrado < 0 ? 'text-red-700' : 'text-emerald-700'}`}>
                    {saldoMostrado < 0 ? 'Debe ' : saldoMostrado > 0 ? 'A favor ' : ''}
                    ${Math.abs(saldoMostrado).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            onClick={handleClear}
            className="bg-white hover:bg-slate-100 text-slate-800 border border-slate-300 px-4 py-2.5 rounded-md font-bold text-sm flex items-center gap-1.5 shrink-0 cursor-pointer transition-colors"
          >
            <X size={16} />
            Cambiar cliente
          </button>
        </div>
      ) : (
        <div className="relative">
          <div className="relative">
            <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-500 pointer-events-none" />
            <input
              ref={inputRef}
              type="text"
              placeholder="Escribí el nombre del cliente o el número de CUIT..."
              className="w-full bg-slate-50 border-2 border-slate-300 rounded-lg pl-12 pr-10 py-3.5 font-semibold text-slate-900 text-base outline-none focus:border-blue-600 focus:bg-white transition-all placeholder:text-slate-500 placeholder:font-normal"
              value={clientCuit}
              onChange={(e) => {
                onClientCuitChange(e.target.value);
                setShowDropdown(true);
              }}
              onFocus={() => setShowDropdown(true)}
              onBlur={() => setTimeout(() => setShowDropdown(false), 250)}
              onKeyDown={handleKeyDown}
            />
            {clientCuit && (
              <button
                type="button"
                onClick={() => onClientCuitChange('')}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-1 cursor-pointer"
                title="Limpiar búsqueda"
              >
                <X size={18} />
              </button>
            )}
          </div>

          {/* Lista de sugerencias */}
          {showDropdown && (
            <div className="absolute z-30 w-full bg-white border-2 border-slate-300 mt-1.5 shadow-xl rounded-lg max-h-[340px] overflow-y-auto">
              {filteredClients.length > 0 ? (
                filteredClients.slice(0, 25).map((c: any) => (
                  <button
                    key={c.id}
                    type="button"
                    className="w-full text-left p-4 border-b border-slate-100 hover:bg-blue-50 cursor-pointer flex justify-between items-center gap-3 transition-colors"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelectClient(c);
                      setShowDropdown(false);
                    }}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <Building2 size={18} className="text-slate-500 shrink-0" />
                      <div className="min-w-0">
                        <p className="font-bold text-slate-900 text-base truncate">{c.razon_social}</p>
                        <p className="text-sm text-slate-600">
                          {CONDICION_IVA_LABELS[c.condicion_iva] || c.condicion_iva?.replace(/_/g, ' ')}
                        </p>
                      </div>
                    </div>
                    <span className="text-slate-800 text-sm font-mono font-bold bg-slate-100 px-2.5 py-1 rounded border border-slate-200 shrink-0">
                      {c.cuit}
                    </span>
                  </button>
                ))
              ) : (
                <div className="p-5 text-slate-600 text-sm font-semibold text-center">
                  No se encontraron clientes con &ldquo;{clientCuit}&rdquo;
                </div>
              )}

              <button
                type="button"
                className="w-full p-3.5 bg-slate-900 text-white font-extrabold text-sm cursor-pointer hover:bg-blue-600 transition-colors flex justify-center items-center gap-2 sticky bottom-0"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onOpenQuickRegister(clientCuit);
                  setShowDropdown(false);
                }}
              >
                <UserPlus size={16} />
                Registrar nuevo cliente ahora
              </button>
            </div>
          )}

          {cuitNoRegistrado && !showDropdown && (
            <div className="mt-3 p-3.5 bg-amber-50 border border-amber-300 rounded-lg flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
              <div className="text-sm font-bold text-amber-950 flex items-center gap-2">
                <AlertTriangle size={18} className="text-amber-600 shrink-0" />
                <span>Este cliente o CUIT no está registrado todavía</span>
              </div>
              <button
                type="button"
                onClick={() => onOpenQuickRegister(clientCuit)}
                className="bg-slate-900 hover:bg-blue-600 text-white px-4 py-2 text-sm font-bold rounded-md transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <UserPlus size={15} /> Registrar Cliente
              </button>
            </div>
          )}
        </div>
      )}

      {/* Contenido extra (ej. Selector de Tipo de Comprobante en Facturación) */}
      {children}
    </section>
  );
};
