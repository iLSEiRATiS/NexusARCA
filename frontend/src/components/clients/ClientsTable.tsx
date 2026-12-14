import React from 'react';
import type { Client } from '../../services/clientService';
import { Building2, ChevronRight } from 'lucide-react';
import { usePrivacy } from '../../context/PrivacyContext';

interface ClientsTableProps {
  clients: Client[];
  searchTerm: string;
  onSelectClient: (client: Client) => void;
}

const formatPesos = (val: number) =>
  `$${Math.abs(val).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export const ClientsTable: React.FC<ClientsTableProps> = ({
  clients,
  searchTerm,
  onSelectClient,
}) => {
  const { isManagementUnlocked } = usePrivacy();

  const cleanTerm = searchTerm.trim().toLowerCase();
  const cleanTermDigits = searchTerm.replace(/[-\s.]/g, '');

  const filteredClients = clients.filter((c) => {
    if (!cleanTerm) return true;
    const cleanCuit = String(c.cuit || '').replace(/[-\s.]/g, '');
    return (
      c.razon_social.toLowerCase().includes(cleanTerm) ||
      String(c.cuit || '').includes(searchTerm.trim()) ||
      (cleanTermDigits.length > 0 && cleanCuit.includes(cleanTermDigits))
    );
  });

  if (filteredClients.length === 0) {
    return (
      <div className="bg-white border border-slate-200 rounded-xl p-12 text-center shadow-xs space-y-2">
        <Building2 size={40} className="mx-auto text-slate-400" />
        <p className="text-lg font-extrabold text-slate-800">
          No se encontraron clientes
        </p>
        <p className="text-sm text-slate-600">
          {searchTerm
            ? `No hay ningún cliente que coincida con "${searchTerm}".`
            : 'Todavía no hay clientes cargados. Usá el botón "+ Nuevo Cliente" arriba.'}
        </p>
      </div>
    );
  }

  const getCondicionBadge = (cond: string) => {
    switch (cond) {
      case 'RESPONSABLE_INSCRIPTO':
        return (
          <span className="inline-block bg-blue-50 text-blue-800 border border-blue-200 text-xs font-bold px-2.5 py-0.5 rounded-md">
            Resp. Inscripto
          </span>
        );
      case 'MONOTRIBUTO':
        return (
          <span className="inline-block bg-amber-50 text-amber-800 border border-amber-200 text-xs font-bold px-2.5 py-0.5 rounded-md">
            Monotributo
          </span>
        );
      case 'CONSUMIDOR_FINAL':
        return (
          <span className="inline-block bg-slate-100 text-slate-700 border border-slate-300 text-xs font-bold px-2.5 py-0.5 rounded-md">
            Consumidor Final
          </span>
        );
      case 'EXENTO':
        return (
          <span className="inline-block bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold px-2.5 py-0.5 rounded-md">
            Exento
          </span>
        );
      default:
        return (
          <span className="inline-block bg-slate-50 text-slate-700 border border-slate-200 text-xs font-bold px-2.5 py-0.5 rounded-md">
            {cond || 'Sin definir'}
          </span>
        );
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-xl shadow-xs overflow-hidden">
      {/* Vista de escritorio */}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="bg-slate-900 text-white text-sm font-extrabold">
              <th className="py-4 px-6">Cliente</th>
              <th className="py-4 px-4">Condición IVA</th>
              <th className="py-4 px-4 text-right">Saldo Fiscal (ARCA)</th>
              {isManagementUnlocked && (
                <th className="py-4 px-4 text-right">Saldo Interno (Presupuestos)</th>
              )}
              <th className="py-4 px-4 text-right">Saldo a Favor</th>
              <th className="py-4 px-6 text-right w-44">Ficha</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200">
            {filteredClients.map((client) => {
              const blancoNum = Number(client.saldo_blanco || 0);
              const internoNum = Number(client.saldo_interno || 0);
              const favorFiscal = Math.max(0, Number(client.saldo_a_favor_blanco ?? client.saldo_a_favor ?? 0));
              const favorInterno = Math.max(0, Number(client.saldo_a_favor_interno || 0));
              const favorVisible = isManagementUnlocked ? favorFiscal + favorInterno : favorFiscal;

              return (
                <tr
                  key={client.id}
                  onClick={() => onSelectClient(client)}
                  className="hover:bg-blue-50/50 transition-colors cursor-pointer group"
                >
                  {/* Nombre y CUIT */}
                  <td className="py-4 px-6">
                    <div className="font-black text-slate-900 text-base group-hover:text-blue-700 transition-colors">
                      {client.razon_social}
                    </div>
                    <div className="text-sm text-slate-600 font-mono mt-0.5">
                      CUIT: {client.cuit || 'Sin CUIT'}
                    </div>
                  </td>

                  {/* Condición IVA */}
                  <td className="py-4 px-4">
                    {getCondicionBadge(client.condicion_iva)}
                  </td>

                  {/* Saldo Fiscal */}
                  <td className="py-4 px-4 text-right">
                    {blancoNum < -0.05 ? (
                      <div>
                        <span className="font-mono font-black text-base text-red-700">
                          Debe {formatPesos(blancoNum)}
                        </span>
                      </div>
                    ) : (
                      <span className="inline-block bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-extrabold px-2.5 py-1 rounded-md">
                        Al día
                      </span>
                    )}
                  </td>

                  {/* Saldo Interno (solo Modo Gestión Comercial) */}
                  {isManagementUnlocked && (
                    <td className="py-4 px-4 text-right">
                      {internoNum < -0.05 ? (
                        <span className="font-mono font-black text-base text-amber-800">
                          Debe {formatPesos(internoNum)}
                        </span>
                      ) : (
                        <span className="inline-block bg-slate-100 text-slate-700 text-xs font-bold px-2.5 py-1 rounded-md">
                          Al día
                        </span>
                      )}
                    </td>
                  )}

                  {/* Saldo a Favor */}
                  <td className="py-4 px-4 text-right">
                    {favorVisible > 0.05 ? (
                      <span className="font-mono font-black text-base text-emerald-700">
                        {formatPesos(favorVisible)}
                      </span>
                    ) : (
                      <span className="font-mono text-sm text-slate-500">$0,00</span>
                    )}
                  </td>

                  {/* Único botón claro */}
                  <td className="py-4 px-6 text-right">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelectClient(client);
                      }}
                      className="inline-flex items-center gap-1.5 bg-slate-900 group-hover:bg-blue-600 text-white px-4 py-2.5 rounded-lg font-extrabold text-sm transition-colors cursor-pointer shadow-xs whitespace-nowrap"
                    >
                      Abrir ficha
                      <ChevronRight size={16} />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Vista móvil / tablet */}
      <div className="lg:hidden divide-y divide-slate-200">
        {filteredClients.map((client) => {
          const blancoNum = Number(client.saldo_blanco || 0);
          const internoNum = Number(client.saldo_interno || 0);
          const favorFiscal = Math.max(0, Number(client.saldo_a_favor_blanco ?? client.saldo_a_favor ?? 0));
          const favorInterno = Math.max(0, Number(client.saldo_a_favor_interno || 0));
          const favorVisible = isManagementUnlocked ? favorFiscal + favorInterno : favorFiscal;

          return (
            <div
              key={client.id}
              onClick={() => onSelectClient(client)}
              className="p-5 space-y-4 hover:bg-blue-50/40 transition-colors cursor-pointer"
            >
              <div className="flex justify-between items-start gap-3">
                <div className="min-w-0">
                  <h3 className="font-black text-slate-900 text-lg leading-tight">
                    {client.razon_social}
                  </h3>
                  <p className="text-sm text-slate-600 font-mono mt-0.5">
                    CUIT: {client.cuit || 'Sin CUIT'}
                  </p>
                </div>
                {getCondicionBadge(client.condicion_iva)}
              </div>

              <div className={`grid ${isManagementUnlocked ? 'grid-cols-3' : 'grid-cols-2'} gap-3 p-3.5 bg-slate-50 border border-slate-200 rounded-lg`}>
                <div>
                  <span className="text-xs font-bold text-slate-600 block">Saldo Fiscal</span>
                  <span className={`font-mono font-black text-sm ${blancoNum < -0.05 ? 'text-red-700' : 'text-emerald-700'}`}>
                    {blancoNum < -0.05 ? `Debe ${formatPesos(blancoNum)}` : 'Al día'}
                  </span>
                </div>

                {isManagementUnlocked && (
                  <div>
                    <span className="text-xs font-bold text-slate-600 block">Presupuestos</span>
                    <span className={`font-mono font-black text-sm ${internoNum < -0.05 ? 'text-amber-800' : 'text-slate-700'}`}>
                      {internoNum < -0.05 ? `Debe ${formatPesos(internoNum)}` : 'Al día'}
                    </span>
                  </div>
                )}

                <div>
                  <span className="text-xs font-bold text-emerald-700 block">A Favor</span>
                  <span className="font-mono font-black text-sm text-emerald-700">
                    {formatPesos(favorVisible)}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onSelectClient(client);
                }}
                className="w-full bg-slate-900 hover:bg-blue-600 text-white py-3 px-4 rounded-lg font-extrabold text-sm flex items-center justify-center gap-2 transition-colors cursor-pointer"
              >
                Abrir ficha del cliente
                <ChevronRight size={18} />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
