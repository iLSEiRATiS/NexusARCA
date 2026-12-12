import { useEffect, useRef } from 'react';
import { Plus, Trash2, PackageOpen, AlertCircle } from 'lucide-react';
import { parseArgNumber } from '../../utils/format';

export interface CartItem {
  id: string;
  descripcion: string;
  cantidad: number | string;
  precio: number | string;
  moneda: 'USD' | 'ARS';
  iva_tasa: number | string;
  subtotal_usd: number;
}

interface SaleCartTableProps {
  cart: CartItem[];
  cotizacion: number;
  onUpdateItem: (id: string, field: keyof CartItem, value: any) => void;
  onRemoveItem: (id: string) => void;
  onAddManualItem: () => void;
  onSetAllCurrency?: (moneda: 'USD' | 'ARS') => void;
  focusFirstPriceSignal?: number;
  stepNumber?: string;
  title?: string;
  showIva?: boolean;
}

const STANDARD_IVA_RATES = [21, 10.5, 27, 5, 2.5, 0];

export const SaleCartTable = ({
  cart,
  cotizacion,
  onUpdateItem,
  onRemoveItem,
  onAddManualItem,
  onSetAllCurrency,
  focusFirstPriceSignal = 0,
  stepNumber = '2',
  title = 'Artículos y Precios',
  showIva = true,
}: SaleCartTableProps) => {
  const priceRefs = useRef<Record<string, HTMLInputElement | null>>({});

  // Al cargar un CSV, enfocar automáticamente el precio del primer artículo
  useEffect(() => {
    if (focusFirstPriceSignal > 0 && cart.length > 0) {
      const firstId = cart[0].id;
      setTimeout(() => {
        const input = priceRefs.current[firstId];
        if (input) {
          input.focus();
          input.select();
        }
      }, 80);
    }
  }, [focusFirstPriceSignal]);

  const missingPricesCount = cart.filter((item) => parseArgNumber(item.precio) <= 0).length;
  const allUsd = cart.length > 0 && cart.every((i) => i.moneda === 'USD');
  const allArs = cart.length > 0 && cart.every((i) => i.moneda === 'ARS');

  const handlePriceKeyDown = (e: React.KeyboardEvent<HTMLInputElement>, index: number) => {
    if (e.key === 'Enter') {
      e.preventDefault();
      const nextItem = cart[index + 1];
      if (nextItem) {
        const nextInput = priceRefs.current[nextItem.id];
        if (nextInput) {
          nextInput.focus();
          nextInput.select();
        }
      }
    }
  };

  return (
    <section className="bg-white border border-slate-200 p-5 sm:p-6 rounded-lg shadow-xs space-y-5">
      {/* Header */}
      <div className="flex flex-wrap justify-between items-center gap-3 border-b border-slate-200 pb-4">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="text-base sm:text-lg font-extrabold text-slate-900 flex items-center gap-2.5">
            <span className="w-7 h-7 bg-slate-900 text-white rounded-full flex items-center justify-center text-sm font-black shrink-0">
              {stepNumber}
            </span>
            {title}
          </h2>

          {cart.length > 0 && (
            <span className="text-sm font-bold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-full">
              {cart.length} {cart.length === 1 ? 'ítem' : 'ítems'}
            </span>
          )}

          {missingPricesCount > 0 && (
            <span className="inline-flex items-center gap-1.5 text-sm font-bold text-amber-900 bg-amber-100 border border-amber-300 px-3 py-0.5 rounded-full">
              <AlertCircle size={15} className="text-amber-700" />
              {missingPricesCount === 1
                ? 'Falta cargar 1 precio'
                : `Faltan cargar ${missingPricesCount} precios`}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          {cart.length > 1 && onSetAllCurrency && (
            <div className="flex items-center gap-1.5 bg-slate-100 border border-slate-200 rounded-md p-1">
              <span className="text-xs font-bold text-slate-600 px-1.5">Todos:</span>
              <button
                type="button"
                onClick={() => onSetAllCurrency('USD')}
                className={`px-2.5 py-1 rounded text-xs font-extrabold transition-all cursor-pointer ${
                  allUsd ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:bg-white'
                }`}
              >
                U$D
              </button>
              <button
                type="button"
                onClick={() => onSetAllCurrency('ARS')}
                className={`px-2.5 py-1 rounded text-xs font-extrabold transition-all cursor-pointer ${
                  allArs ? 'bg-slate-900 text-white shadow-xs' : 'text-slate-700 hover:bg-white'
                }`}
              >
                ARS
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={onAddManualItem}
            className="text-sm font-extrabold text-blue-700 hover:text-blue-900 bg-blue-50 hover:bg-blue-100 border border-blue-200 flex items-center gap-1.5 px-3.5 py-2 rounded-md transition-colors cursor-pointer"
          >
            <Plus size={16} />
            Agregar artículo
          </button>
        </div>
      </div>

      {cart.length === 0 ? (
        <div className="text-center py-10 px-4 border-2 border-dashed border-slate-200 rounded-lg bg-slate-50/70 space-y-3">
          <PackageOpen size={40} className="text-slate-400 mx-auto" />
          <p className="text-base font-extrabold text-slate-800">
            Todavía no hay artículos cargados
          </p>
          <p className="text-sm text-slate-600 max-w-md mx-auto">
            Subí un archivo CSV arriba para cargar todo automáticamente, o agregá un artículo manualmente.
          </p>
          <button
            type="button"
            onClick={onAddManualItem}
            className="mt-2 inline-flex items-center gap-2 bg-slate-900 hover:bg-blue-600 text-white px-5 py-2.5 rounded-md font-bold text-sm transition-colors cursor-pointer"
          >
            <Plus size={16} />
            Agregar artículo manual
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="overflow-x-auto -mx-1 px-1">
            <table className="w-full text-left border-collapse min-w-[600px]">
              <thead>
                <tr className="border-b-2 border-slate-200 text-slate-700 text-xs font-extrabold bg-slate-50">
                  <th className="py-2.5 px-2.5">Producto / Descripción</th>
                  <th className="py-2.5 px-1.5 text-center w-20">Kilos</th>
                  <th className="py-2.5 px-1.5 text-center w-24">Moneda</th>
                  <th className="py-2.5 px-1.5 text-right w-32">Precio Unit.</th>
                  {showIva && <th className="py-2.5 px-1.5 text-center w-20">IVA</th>}
                  <th className="py-2.5 px-2 text-right w-32">Subtotal ARS</th>
                  <th className="py-2.5 px-1 text-center w-10"></th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {cart.map((item, index) => {
                  const precioNum = parseArgNumber(item.precio);
                  const cantidadNum = parseArgNumber(item.cantidad);
                  const priceInArs = item.moneda === 'USD' ? precioNum * cotizacion : precioNum;
                  const subtotalArs = cantidadNum * priceInArs;
                  const needsPrice = precioNum <= 0;
                  const currentIva = parseArgNumber(item.iva_tasa);
                  const ivaOptions = STANDARD_IVA_RATES.includes(currentIva)
                    ? STANDARD_IVA_RATES
                    : [currentIva, ...STANDARD_IVA_RATES];

                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${needsPrice ? 'bg-amber-50/40' : 'hover:bg-slate-50'}`}
                    >
                      {/* Descripción */}
                      <td className="py-3 px-2.5">
                        <input
                          type="text"
                          value={item.descripcion}
                          onChange={(e) => onUpdateItem(item.id, 'descripcion', e.target.value)}
                          className="w-full bg-white border border-slate-300 focus:border-blue-600 rounded-md outline-none font-bold text-slate-900 text-sm py-2 px-3"
                          placeholder="Ej: Ácido cítrico, Flete..."
                        />
                      </td>

                      {/* Cantidad */}
                      <td className="py-3 px-2">
                        <input
                          type="text"
                          inputMode="decimal"
                          value={item.cantidad}
                          onChange={(e) => onUpdateItem(item.id, 'cantidad', e.target.value)}
                          onFocus={(e) => e.target.select()}
                          className="w-full bg-white border border-slate-300 focus:border-blue-600 rounded-md outline-none font-mono font-bold text-slate-900 text-sm text-center py-2 px-2"
                          placeholder="1"
                        />
                      </td>

                      {/* Moneda (1 clic) */}
                      <td className="py-3 px-2">
                        <div className="inline-flex w-full border border-slate-300 rounded-md overflow-hidden bg-slate-100">
                          <button
                            type="button"
                            onClick={() => onUpdateItem(item.id, 'moneda', 'USD')}
                            className={`flex-1 py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                              item.moneda === 'USD'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-700 hover:bg-white'
                            }`}
                          >
                            U$D
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateItem(item.id, 'moneda', 'ARS')}
                            className={`flex-1 py-2 text-xs font-extrabold transition-colors cursor-pointer ${
                              item.moneda === 'ARS'
                                ? 'bg-slate-900 text-white'
                                : 'text-slate-700 hover:bg-white'
                            }`}
                          >
                            ARS
                          </button>
                        </div>
                      </td>

                      {/* Precio Unitario */}
                      <td className="py-3 px-2">
                        <div className="relative">
                          <span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500 pointer-events-none">
                            {item.moneda === 'USD' ? 'U$D' : '$'}
                          </span>
                          <input
                            ref={(el) => {
                              priceRefs.current[item.id] = el;
                            }}
                            type="text"
                            inputMode="decimal"
                            value={item.precio === 0 ? '' : item.precio}
                            onChange={(e) => onUpdateItem(item.id, 'precio', e.target.value)}
                            onFocus={(e) => e.target.select()}
                            onKeyDown={(e) => handlePriceKeyDown(e, index)}
                            className={`w-full rounded-md outline-none font-mono font-extrabold text-slate-900 text-base text-right py-2 pl-11 pr-2.5 transition-all ${
                              needsPrice
                                ? 'bg-amber-50 border-2 border-amber-400 focus:border-blue-600 focus:bg-white'
                                : 'bg-white border border-slate-300 focus:border-blue-600'
                            }`}
                            placeholder="0,00"
                          />
                        </div>
                      </td>

                      {/* IVA % */}
                      {showIva && (
                        <td className="py-3 px-2">
                          <select
                            value={currentIva}
                            onChange={(e) => onUpdateItem(item.id, 'iva_tasa', Number(e.target.value))}
                            className="w-full bg-white border border-slate-300 focus:border-blue-600 rounded-md outline-none font-bold text-slate-900 text-sm text-center py-2 px-1 cursor-pointer"
                          >
                            {ivaOptions.map((rate) => (
                              <option key={rate} value={rate}>
                                {rate}%
                              </option>
                            ))}
                          </select>
                        </td>
                      )}

                      {/* Subtotal ARS */}
                      <td className="py-3 px-3 text-right">
                        <div className="font-mono font-extrabold text-slate-900 text-sm">
                          ${subtotalArs.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </div>
                        {item.moneda === 'USD' && precioNum > 0 && (
                          <div className="font-mono text-xs text-slate-600">
                            U$D {(cantidadNum * precioNum).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                          </div>
                        )}
                      </td>

                      {/* Eliminar */}
                      <td className="py-3 px-2 text-center">
                        <button
                          type="button"
                          onClick={() => onRemoveItem(item.id)}
                          className="text-slate-500 hover:text-red-600 hover:bg-red-50 p-2 rounded-md transition-colors cursor-pointer"
                          title="Quitar artículo"
                        >
                          <Trash2 size={18} />
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
            <button
              type="button"
              onClick={onAddManualItem}
              className="text-sm font-bold text-slate-700 hover:text-blue-700 hover:bg-slate-100 px-3.5 py-2 rounded-md inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <Plus size={16} />
              Agregar otra línea
            </button>
            <p className="text-xs text-slate-600">
              Consejo: apretá <kbd className="px-1.5 py-0.5 bg-slate-100 border border-slate-300 rounded font-mono font-bold text-slate-800">Enter</kbd> en el precio para saltar al siguiente artículo
            </p>
          </div>
        </div>
      )}
    </section>
  );
};
