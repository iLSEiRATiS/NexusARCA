import { parseArgNumber } from './format';
import type { CartItem } from '../components/sales/SaleCartTable';

export interface ParsedCsvResult {
  items: CartItem[];
  destino: string;
}

/**
 * Parsea el CSV exportado por el sistema de stock (separado por ';').
 * Columnas esperadas: [0, 1, destino, 3, producto_nombre, cantidad]
 */
export function parseDispatchCsv(text: string, defaultIvaTasa: number = 21): ParsedCsvResult | null {
  const lines = text
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .trim()
    .split('\n')
    .filter((line) => line.trim().length > 0);

  if (lines.length < 2) {
    return null;
  }

  const rows = lines.slice(1);
  const items: CartItem[] = [];
  let destino = '';

  rows.forEach((row, index) => {
    const columns = row.split(';').map((c) => c.trim());
    if (columns.length < 6) return;

    const [, , rawDestino, , productoNombre, rawCantidad] = columns;
    if (!destino && rawDestino) {
      destino = rawDestino;
    }

    const parsedQty = parseArgNumber(rawCantidad);
    const cantidad = parsedQty > 0 ? parsedQty : 1;
    const descripcion = productoNombre || `Artículo ${index + 1}`;

    items.push({
      id: `${Date.now().toString(36)}-${index}-${Math.random().toString(36).substring(2, 6)}`,
      descripcion,
      cantidad,
      precio: '',
      moneda: 'USD',
      iva_tasa: defaultIvaTasa,
      subtotal_usd: 0,
    });
  });

  if (items.length === 0) {
    return null;
  }

  return { items, destino };
}
