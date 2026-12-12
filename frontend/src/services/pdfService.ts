import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import QRCode from 'qrcode';
import { toast } from 'sonner';
import api from './api';
import { getLocalDateString, formatArgDateTime, formatCalendarDate } from '../utils/format';

// ─── TIPOS ───────────────────────────────────────────────────────────────────
interface EmisorConfig {
  razon_social: string;
  cuit_emisor: string;
  domicilio_fiscal: string;
  condicion_iva_emisor: string;
  inicio_actividades: string;
  punto_venta: number;
}

// Fetch del emisor desde la base de datos (configuración)
async function getEmisor(): Promise<EmisorConfig> {
  try {
    const res = await api.get('/config');
    return res.data;
  } catch {
    // Fallback si la API falla (no debería ocurrir)
    return {
      razon_social: 'EMISOR SIN CONFIGURAR',
      cuit_emisor: '00-00000000-0',
      domicilio_fiscal: 'Domicilio no configurado',
      condicion_iva_emisor: 'Responsable Inscripto',
      inicio_actividades: '',
      punto_venta: 1,
    };
  }
}

// ─── MAPA DE TIPOS DE COMPROBANTE ─────────────────────────────────────────────
const CBTE_TIPO_MAP: Record<string, { numero: number; letra: string; descripcion: string }> = {
  'Factura A':        { numero: 1,  letra: 'A', descripcion: 'FACTURA' },
  'Factura B':        { numero: 6,  letra: 'B', descripcion: 'FACTURA' },
  'Factura C':        { numero: 11, letra: 'C', descripcion: 'FACTURA' },
  'Nota de Crédito A':{ numero: 3,  letra: 'A', descripcion: 'NOTA DE CRÉDITO' },
  'Nota de Crédito B':{ numero: 8,  letra: 'B', descripcion: 'NOTA DE CRÉDITO' },
};

// ─── MAPA DE CONDICIÓN IVA → TEXTO LEGIBLE ───────────────────────────────────
const CONDICION_IVA_LABELS: Record<string, string> = {
  'RESPONSABLE_INSCRIPTO': 'Responsable Inscripto',
  'MONOTRIBUTO':           'Monotributo',
  'EXENTO':                'Exento',
  'CONSUMIDOR_FINAL':      'Consumidor Final',
  'NO_CATEGORIZADO':       'No Categorizado',
};

// ─── GENERADOR DE QR AFIP ─────────────────────────────────────────────────────
async function generateAfipQR(sale: any, emisor: EmisorConfig, cbteNumeroOverride?: number): Promise<string> {
  const cbte = CBTE_TIPO_MAP[sale.tipo_comprobante] || { numero: 6, letra: 'B' };
  const tipoCmp = cbteNumeroOverride ?? cbte.numero;
  const fecha = getLocalDateString(new Date(sale.fecha || sale.createdAt));
  const caeNum = sale.cae ? String(sale.cae).replace('NC:', '').trim() : '00000000000000';

  const cleanEmisorCuit = String(emisor.cuit_emisor || '0').replace(/[-\s.]/g, '');
  const cleanClientDoc = String(sale.client?.cuit || '').replace(/[-\s.]/g, '');
  const parsedDocNro = cleanClientDoc && /^\d+$/.test(cleanClientDoc) ? parseInt(cleanClientDoc, 10) : 0;

  let tipoDocRec = 80;
  let nroDocRec = parsedDocNro;
  if (sale.client?.condicion_iva === 'CONSUMIDOR_FINAL') {
    if (!cleanClientDoc || cleanClientDoc === '0' || parsedDocNro === 0) {
      tipoDocRec = 99;
      nroDocRec = 0;
    } else if (cleanClientDoc.length >= 7 && cleanClientDoc.length <= 8) {
      tipoDocRec = 96; // DNI
    } else {
      tipoDocRec = 80; // CUIT / CUIL
    }
  }

  const qrData = {
    ver: 1,
    fecha,
    cuit: parseInt(cleanEmisorCuit, 10) || 0,
    ptoVta: emisor.punto_venta,
    tipoCmp,
    nroCmp: parseInt(String(sale.nro_comprobante || '1').replace(/\D/g, '') || '1', 10),
    importe: parseFloat(Number(sale.monto_facturado_ars || sale.total_real_ars).toFixed(2)),
    moneda: 'PES',
    ctz: 1,
    tipoDocRec,
    nroDocRec,
    tipoCodAut: 'E',
    codAut: parseInt(caeNum, 10) || 0,
  };

  const base64 = btoa(JSON.stringify(qrData));
  const url = `https://www.afip.gob.ar/fe/qr/?p=${base64}`;
  return await QRCode.toDataURL(url, { width: 128, margin: 1 });
}

// ─── PDF DE PROFORMA (VENTAS NO FISCALES) ───────────────────────────────────
const generateProformaPDF = (sale: any) => {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pW = doc.internal.pageSize.width;
  const pH = doc.internal.pageSize.height;

  // Borde exterior
  doc.setDrawColor(160);
  doc.setLineWidth(0.5);
  doc.rect(5, 5, pW - 10, pH - 10);

  // Header verde Mascolo
  doc.setFillColor(44, 85, 23);
  doc.rect(10, 10, pW - 20, 30, 'F');

  doc.setFontSize(16);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(255, 255, 255);
  doc.text('Máscolo Químicos', 15, 23);

  doc.setFontSize(8.5);
  doc.setFont('helvetica', 'normal');
  doc.text('REMITO DE ENTREGA', 15, 31);

  const nroRemito = sale.nro_comprobante ? String(sale.nro_comprobante) : `REM-${String(sale.id).padStart(5, '0')}`;
  doc.setFontSize(9);
  doc.setFont('helvetica', 'bold');
  doc.text(`N° Remito: ${nroRemito}`, pW - 15, 22, { align: 'right' });
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text(`Fecha: ${new Date(sale.fecha || sale.createdAt).toLocaleDateString('es-AR')}`, pW - 15, 28, { align: 'right' });


  // Client Box
  const rY = 47;
  doc.setDrawColor(200);
  doc.setLineWidth(0.2);
  doc.rect(10, rY, pW - 20, 22);

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 30, 30);
  doc.text('DATOS DEL RECEPTOR', 13, rY + 6);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(60, 60, 60);

  const razonSocial = sale.client?.razon_social === 'CONSUMIDOR (CREADO AUT.)' 
    ? 'Consumidor Final' 
    : (sale.client?.razon_social || 'S/D');

  doc.text(`Cliente: ${razonSocial}`, 13, rY + 12);
  doc.text(`CUIT/DNI: ${sale.client?.cuit || 'S/D'}`, 13, rY + 17);
  doc.text(`Domicilio: ${sale.client?.direccion || 'No especificado'}`, 75, rY + 12);

  // Items Table
  const tableRows = sale.items.map((item: any) => {
    const cantKg = Number(item.cantidad);
    const precioUnitArs = Number(item.precio_unitario_ars || 0);
    const ivaRate = Number(item.iva_tasa || 0);
    
    // Para presupuestos/interno, el precio unitario incluye el recargo del IVA internamente
    // para que el total final coincida, pero sin mencionarlo.
    const precioUnitFinal = precioUnitArs * (1 + (ivaRate / 100));
    const subtotalFinal = precioUnitFinal * cantKg;

    return [
      item.descripcion || 'Ítem',
      `${cantKg.toFixed(2)} KG`,
      `$${precioUnitFinal.toFixed(2)}`,
      `$${subtotalFinal.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`,
    ];
  });

  autoTable(doc, {
    startY: rY + 28,
    head: [['DESCRIPCIÓN', 'CANT (KG)', 'P.UNIT', 'SUBTOTAL']],
    body: tableRows,
    headStyles: { fillColor: [44, 85, 23], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7, halign: 'center' },
    columnStyles: {
      0: { halign: 'left', cellWidth: 90 },
      1: { halign: 'center', cellWidth: 25 },
      2: { halign: 'right', cellWidth: 35 },
      3: { halign: 'right', cellWidth: 40 },
    },
    alternateRowStyles: { fillColor: [248, 248, 248] },
    margin: { left: 10, right: 10 },
    styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2.5 },
  });

  const finalY = (doc as any).lastAutoTable?.finalY || 140;

  // Totals
  const percepciones = Number(sale.percepciones_iibb_ars || 0) + Number(sale.percepciones_iva_ars || 0);
  const total = Number(sale.total_real_ars || 0);
  const cotizacion = Number(sale.cotizacion_dolar_usada || 1);

  const totalsX = pW - 10;
  const totalsStartY = finalY + 6;

  doc.setDrawColor(200);
  doc.setLineWidth(0.2);
  doc.rect(pW - 80, totalsStartY - 4, 70, percepciones > 0 ? 30 : 22);

  doc.setFontSize(8);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(60, 60, 60);
  
  let currentY = totalsStartY + 4;

  if (percepciones > 0) {
    doc.text('TRIBUTOS/PERC:', totalsX - 68, currentY);
    doc.text(`$${percepciones.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`, totalsX, currentY, { align: 'right' });
    currentY += 8;
  }

  doc.setDrawColor(180);
  doc.line(pW - 80, currentY, pW - 10, currentY);

  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(20, 20, 20);
  doc.text('TOTAL:', totalsX - 68, currentY + 8);
  doc.text(`$${total.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`, totalsX, currentY + 8, { align: 'right' });

  const mostrarMontoUsd = sale.mostrar_monto_usd !== false;
  if (mostrarMontoUsd) {
    const montoUsdRemito = cotizacion > 0 ? total / cotizacion : 0;
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(60);
    doc.text(
      `Monto total en USD: $${montoUsdRemito.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      10,
      totalsStartY + 2
    );

    doc.setFontSize(7);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(130);
    doc.text(
      `Cotización USD de referencia: $${cotizacion.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      10,
      totalsStartY + 7
    );
  }

  // Footer
  const footerY = pH - 22;
  doc.setLineWidth(0.2);
  doc.setDrawColor(180);
  doc.line(10, footerY, pW - 10, footerY);
  doc.setFontSize(8);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(160, 0, 0);
  doc.text('DOCUMENTO NO VÁLIDO COMO FACTURA', pW / 2, footerY + 8, { align: 'center' });
  
  doc.save(`Remito_${nroRemito.replace(/[^a-zA-Z0-9_-]/g, '_')}.pdf`);
};

// ─── HELPERS DE FORMATO ESTILO OFICIAL ARCA (COMPROBANTES EN LÍNEA) ──────────
const fmtArs = (val: number): string =>
  Number(val || 0).toLocaleString('es-AR', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const formatCuitDashes = (raw: string): string => {
  const digits = String(raw || '').replace(/\D/g, '');
  if (digits.length === 11) {
    return `${digits.slice(0, 2)}-${digits.slice(2, 10)}-${digits.slice(10)}`;
  }
  return raw || 'S/D';
};

const formatCondicionIvaArca = (raw: string): string => {
  const key = String(raw || '').trim().toUpperCase().replace(/\s+/g, '_');
  if (key.includes('RESPONSABLE_INSCRIPTO')) return 'IVA Responsable Inscripto';
  if (key.includes('MONOTRIBUTO')) return 'Responsable Monotributo';
  if (key.includes('EXENTO')) return 'IVA Sujeto Exento';
  if (key.includes('CONSUMIDOR_FINAL')) return 'Consumidor Final';
  return CONDICION_IVA_LABELS[raw] || raw?.replace(/_/g, ' ') || 'Consumidor Final';
};

interface RenderArcaOptions {
  sale: any;
  emisor: EmisorConfig;
  cbte: { numero: number; letra: string; descripcion: string };
  cae: string;
  vtoCae?: string | Date | null;
  nroComprobanteRaw?: string | number | null;
  fechaEmision?: string | Date | null;
  comprobanteAsociadoLabel?: string | null;
  fileName: string;
}

async function renderArcaOfficialPDF(opts: RenderArcaOptions) {
  const {
    sale,
    emisor,
    cbte,
    cae,
    vtoCae,
    nroComprobanteRaw,
    fechaEmision,
    comprobanteAsociadoLabel,
    fileName,
  } = opts;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pW = doc.internal.pageSize.width; // 210mm
  const centerX = pW / 2; // 105mm

  const isTypeA = cbte.letra === 'A';
  const pvStr = String(emisor.punto_venta || 1).padStart(5, '0');
  const cleanCompDigits = nroComprobanteRaw
    ? String(nroComprobanteRaw).trim().replace(/^0+/, '') || '0'
    : '';
  const compNroStr = nroComprobanteRaw
    ? /^\d+$/.test(String(nroComprobanteRaw).trim())
      ? String(nroComprobanteRaw).trim().padStart(8, '0')
      : String(nroComprobanteRaw).trim().includes('-')
        ? String(nroComprobanteRaw).trim().split('-').pop()!.padStart(8, '0')
        : String(cleanCompDigits).padStart(8, '0')
    : '00000001';

  const fechaEmisionStr = fechaEmision
    ? formatCalendarDate(fechaEmision) || new Date(fechaEmision).toLocaleDateString('es-AR')
    : new Date().toLocaleDateString('es-AR');

  const emisorNombre =
    emisor.razon_social && emisor.razon_social !== 'EMISOR SIN CONFIGURAR'
      ? emisor.razon_social
      : 'MASCOLO OSCAR CARMELO';
  const emisorCuitDigits = String(emisor.cuit_emisor || '').replace(/\D/g, '') || '00000000000';
  const emisorIibb = formatCuitDashes(emisorCuitDigits);
  const emisorCondIva = formatCondicionIvaArca(emisor.condicion_iva_emisor || 'Responsable Inscripto');

  const clientCuitDigits = String(sale.client?.cuit || '').replace(/\D/g, '');
  const clientRazonSocial =
    sale.client?.razon_social === 'CONSUMIDOR (CREADO AUT.)'
      ? 'Consumidor Final'
      : sale.client?.razon_social || 'Consumidor Final';
  const clientCondIva = formatCondicionIvaArca(sale.client?.condicion_iva || 'CONSUMIDOR_FINAL');
  const clientDomicilio = sale.client?.direccion || '—';
  const condicionVenta = sale.fecha_vto_pago
    ? `Cuenta Corriente (Vto: ${formatCalendarDate(sale.fecha_vto_pago)})`
    : 'Contado';

  // Función que dibuja el encabezado oficial ARCA en una página dada
  const drawHeader = () => {
    doc.setDrawColor(35, 35, 35);
    doc.setLineWidth(0.35);

    // 1. Franja superior: ORIGINAL
    doc.rect(10, 10, pW - 20, 8);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(20, 20, 20);
    doc.text('ORIGINAL', centerX, 15.4, { align: 'center' });

    // 2. Caja principal dividida: Emisor (izq) | Letra/COD | Comprobante (der)
    doc.rect(10, 18, pW - 20, 46);

    // Recuadro central de la letra (A / B / C + COD. XX)
    const boxW = 16;
    const boxH = 14.5;
    doc.setFillColor(255, 255, 255);
    doc.rect(centerX - boxW / 2, 18, boxW, boxH, 'FD');
    // Línea divisoria vertical debajo del recuadro de la letra
    doc.line(centerX, 18 + boxH, centerX, 64);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(21);
    doc.setTextColor(20, 20, 20);
    doc.text(cbte.letra, centerX, 26.8, { align: 'center' });

    doc.setFontSize(6.5);
    doc.text(`COD. ${String(cbte.numero).padStart(2, '0')}`, centerX, 31, { align: 'center' });

    // Mitad IZQUIERDA — Emisor
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10.5);
    doc.setTextColor(20, 20, 20);
    const titleLines = doc.splitTextToSize(emisorNombre.toUpperCase(), 80);
    doc.text(titleLines[0] || emisorNombre, 53, 27, { align: 'center' });

    doc.setFontSize(7.8);
    // Razón Social
    doc.setFont('helvetica', 'bold');
    doc.text('Razón Social:', 13, 38.5);
    doc.setFont('helvetica', 'normal');
    const rsLines = doc.splitTextToSize(emisorNombre, 62);
    doc.text(rsLines[0] || '', 34, 38.5);

    // Domicilio Comercial
    doc.setFont('helvetica', 'bold');
    doc.text('Domicilio Comercial:', 13, 45.5);
    doc.setFont('helvetica', 'normal');
    const domLines = doc.splitTextToSize(emisor.domicilio_fiscal || '—', 52);
    doc.text(domLines.slice(0, 2), 43, 45.5);

    // Condición frente al IVA
    doc.setFont('helvetica', 'bold');
    doc.text('Condición frente al IVA:', 13, 59.5);
    doc.text(emisorCondIva, 47.5, 59.5);

    // Mitad DERECHA — Datos del Comprobante
    const rX = centerX + 9; // 114mm
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15);
    doc.setTextColor(20, 20, 20);
    doc.text(cbte.descripcion, rX, 28);

    doc.setFontSize(8.2);
    doc.setFont('helvetica', 'bold');
    doc.text('Punto de Venta:', rX, 36);
    doc.text(pvStr, rX + 25, 36);
    doc.text('Comp. Nro:', rX + 41, 36);
    doc.text(compNroStr, rX + 59, 36);

    doc.text('Fecha de Emisión:', rX, 41.5);
    doc.text(fechaEmisionStr, rX + 29, 41.5);

    doc.setFontSize(7.8);
    doc.text('CUIT:', rX, 50);
    doc.setFont('helvetica', 'normal');
    doc.text(emisorCuitDigits, rX + 10, 50);

    doc.setFont('helvetica', 'bold');
    doc.text('Ingresos Brutos:', rX, 54.8);
    doc.setFont('helvetica', 'normal');
    doc.text(emisorIibb, rX + 25, 54.8);

    doc.setFont('helvetica', 'bold');
    doc.text('Fecha de Inicio de Actividades:', rX, 59.6);
    doc.setFont('helvetica', 'normal');
    doc.text(emisor.inicio_actividades || '—', rX + 45, 59.6);

    // 3. Caja del Receptor
    const recY = 65.5;
    doc.rect(10, recY, pW - 20, 21);

    doc.setFontSize(7.8);
    // Fila 1
    doc.setFont('helvetica', 'bold');
    doc.text('CUIT:', 13, recY + 5.5);
    doc.setFont('helvetica', 'normal');
    doc.text(clientCuitDigits || '—', 23, recY + 5.5);

    doc.setFont('helvetica', 'bold');
    doc.text('Apellido y Nombre / Razón Social:', 72, recY + 5.5);
    doc.setFont('helvetica', 'normal');
    const cliNameLines = doc.splitTextToSize(clientRazonSocial, 75);
    doc.text(cliNameLines[0] || '', 122, recY + 5.5);

    // Fila 2
    doc.setFont('helvetica', 'bold');
    doc.text('Condición frente al IVA:', 13, recY + 12);
    doc.setFont('helvetica', 'normal');
    doc.text(clientCondIva, 48, recY + 12);

    doc.setFont('helvetica', 'bold');
    doc.text('Domicilio Comercial:', 90, recY + 12);
    doc.setFont('helvetica', 'normal');
    const cliDomLines = doc.splitTextToSize(clientDomicilio, 75);
    doc.text(cliDomLines[0] || '', 121, recY + 12);

    // Fila 3
    doc.setFont('helvetica', 'bold');
    doc.text('Condición de venta:', 13, recY + 18.2);
    doc.setFont('helvetica', 'normal');
    doc.text(condicionVenta, 43, recY + 18.2);

    if (comprobanteAsociadoLabel) {
      doc.setFont('helvetica', 'bold');
      doc.text('Comp. Asociado:', 90, recY + 18.2);
      doc.setFont('helvetica', 'normal');
      doc.text(comprobanteAsociadoLabel, 116, recY + 18.2);
    }
  };

  drawHeader();

  // ── 4. TABLA DE ARTÍCULOS ESTILO ARCA ────────────────────────────────────
  const ivaBuckets: Record<string, number> = {
    '27': 0,
    '21': 0,
    '10.5': 0,
    '5': 0,
    '2.5': 0,
    '0': 0,
  };

  let computedSubtotalNeto = 0;

  const tableRows = (sale.items || []).map((item: any) => {
    const cantKg = Number(item.cantidad || 0);
    const precioUnitNetoArs = Number(item.precio_unitario_ars || 0);
    const subtotalNeto = precioUnitNetoArs * cantKg;
    const ivaRate = Number(item.iva_tasa ?? 21);
    const ivaImporte =
      Number(item.iva_importe_ars) > 0
        ? Number(item.iva_importe_ars)
        : subtotalNeto * (ivaRate / 100);
    const subtotalConIva = subtotalNeto + ivaImporte;

    computedSubtotalNeto += subtotalNeto;

    const rateKey =
      Math.abs(ivaRate - 27) < 0.01
        ? '27'
        : Math.abs(ivaRate - 21) < 0.01
          ? '21'
          : Math.abs(ivaRate - 10.5) < 0.01
            ? '10.5'
            : Math.abs(ivaRate - 5) < 0.01
              ? '5'
              : Math.abs(ivaRate - 2.5) < 0.01
                ? '2.5'
                : '0';
    ivaBuckets[rateKey] += ivaImporte;

    const ivaLabel = `${ivaRate % 1 === 0 ? ivaRate.toFixed(0) : ivaRate.toFixed(1)}%`;

    if (isTypeA) {
      return [
        '',
        item.descripcion || 'Ítem',
        fmtArs(cantKg),
        'kg',
        fmtArs(precioUnitNetoArs),
        '0,00',
        fmtArs(subtotalNeto),
        ivaLabel,
        fmtArs(subtotalConIva),
      ];
    }

    // Factura B / NC B: precios finales con IVA incluido (RG 1415)
    const precioUnitFinalB = cantKg > 0 ? subtotalConIva / cantKg : precioUnitNetoArs * (1 + ivaRate / 100);
    return [
      '',
      item.descripcion || 'Ítem',
      fmtArs(cantKg),
      'kg',
      fmtArs(precioUnitFinalB),
      '0,00',
      '0,00',
      fmtArs(subtotalConIva),
    ];
  });

  if (isTypeA) {
    autoTable(doc, {
      theme: 'plain',
      startY: 89,
      head: [
        [
          'Código',
          'Producto / Servicio',
          'Cantidad',
          'U. medida',
          'Precio Unit.',
          '% Bonif',
          'Subtotal',
          'Alicuota\nIVA',
          'Subtotal c/IVA',
        ],
      ],
      body: tableRows,
      headStyles: {
        fillColor: [204, 204, 204],
        textColor: [20, 20, 20],
        fontStyle: 'bold',
        fontSize: 6.8,
        halign: 'center',
        valign: 'middle',
        lineColor: [35, 35, 35],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 13 },
        1: { halign: 'left', cellWidth: 55 },
        2: { halign: 'right', cellWidth: 18 },
        3: { halign: 'center', cellWidth: 15 },
        4: { halign: 'right', cellWidth: 21 },
        5: { halign: 'right', cellWidth: 13 },
        6: { halign: 'right', cellWidth: 21 },
        7: { halign: 'center', cellWidth: 13 },
        8: { halign: 'right', cellWidth: 21 },
      },
      margin: { left: 10, right: 10, bottom: 45 },
      styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2, textColor: [25, 25, 25] },
      didDrawPage: (data) => {
        if (data.pageNumber > 1) {
          drawHeader();
        }
      },
    });
  } else {
    autoTable(doc, {
      theme: 'plain',
      startY: 89,
      head: [
        [
          'Código',
          'Producto / Servicio',
          'Cantidad',
          'U. medida',
          'Precio Unit.',
          '% Bonif',
          'Imp. Bonif.',
          'Subtotal',
        ],
      ],
      body: tableRows,
      headStyles: {
        fillColor: [204, 204, 204],
        textColor: [20, 20, 20],
        fontStyle: 'bold',
        fontSize: 7,
        halign: 'center',
        valign: 'middle',
        lineColor: [35, 35, 35],
        lineWidth: 0.25,
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 14 },
        1: { halign: 'left', cellWidth: 68 },
        2: { halign: 'right', cellWidth: 19 },
        3: { halign: 'center', cellWidth: 16 },
        4: { halign: 'right', cellWidth: 23 },
        5: { halign: 'right', cellWidth: 13 },
        6: { halign: 'right', cellWidth: 14 },
        7: { halign: 'right', cellWidth: 23 },
      },
      margin: { left: 10, right: 10, bottom: 45 },
      styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2, textColor: [25, 25, 25] },
      didDrawPage: (data) => {
        if (data.pageNumber > 1) {
          drawHeader();
        }
      },
    });
  }

  // ── 5. CAJA INFERIOR DE DESGLOSE DE IVA Y TOTALES ────────────────────────
  const subtotal = Number(sale.subtotal_ars || computedSubtotalNeto || 0);
  const ivaTotal = Number(sale.iva_ars || 0);
  const percepciones =
    Number(sale.percepciones_iibb_ars || 0) + Number(sale.percepciones_iva_ars || 0);
  const total = Number(sale.monto_facturado_ars || sale.total_real_ars || 0);
  const cotizacion = Number(sale.cotizacion_dolar_usada || 1);

  // Ajustar diferencia de centavos de redondeo en la alícuota activa principal si corresponde
  const sumBuckets = Object.values(ivaBuckets).reduce((a, b) => a + b, 0);
  if (Math.abs(ivaTotal - sumBuckets) >= 0.01 && ivaTotal > 0) {
    const activeKey =
      (['21', '10.5', '27', '5', '2.5'] as const).find((k) => ivaBuckets[k] > 0) || '21';
    ivaBuckets[activeKey] = Math.max(0, ivaBuckets[activeKey] + (ivaTotal - sumBuckets));
  }

  const footerY = 256;
  const boxH = isTypeA ? 58 : 36;
  const targetBoxY = footerY - 3 - boxH;
  const finalY = (doc as any).lastAutoTable?.finalY || 120;

  if (finalY + 5 > targetBoxY) {
    doc.addPage();
    drawHeader();
  }

  const boxY = targetBoxY;
  doc.setDrawColor(35, 35, 35);
  doc.setLineWidth(0.35);
  doc.rect(10, boxY, pW - 20, boxH);

  if (isTypeA) {
    // Línea superior central "Importe Otros Tributos: $" igual a la factura modelo
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.8);
    doc.setTextColor(25, 25, 25);
    doc.text('Importe Otros Tributos: $', 92, boxY + 8, { align: 'right' });
    doc.text(fmtArs(percepciones), 114, boxY + 8, { align: 'right' });

    // Columna derecha con el desglose completo de alícuotas de IVA
    const labelX = 162;
    const valX = 197;
    let rowY = boxY + 15;
    const stepY = 4.6;

    const breakdownRows: { label: string; value: string; isTotal?: boolean }[] = [
      { label: 'Importe Neto Gravado: $', value: fmtArs(subtotal) },
      { label: 'IVA 27%: $', value: fmtArs(ivaBuckets['27']) },
      { label: 'IVA 21%: $', value: fmtArs(ivaBuckets['21']) },
      { label: 'IVA 10.5%: $', value: fmtArs(ivaBuckets['10.5']) },
      { label: 'IVA 5%: $', value: fmtArs(ivaBuckets['5']) },
      { label: 'IVA 2.5%: $', value: fmtArs(ivaBuckets['2.5']) },
      { label: 'IVA 0%: $', value: fmtArs(ivaBuckets['0']) },
      { label: 'Importe Otros Tributos: $', value: fmtArs(percepciones) },
      { label: 'Importe Total: $', value: fmtArs(total), isTotal: true },
    ];

    breakdownRows.forEach((r) => {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(r.isTotal ? 9.5 : 8);
      doc.setTextColor(20, 20, 20);
      doc.text(r.label, labelX, rowY, { align: 'right' });
      doc.text(r.value, valX, rowY, { align: 'right' });
      rowY += r.isTotal ? 0 : stepY;
    });
  } else {
    // Comprobante B: Transparencia Fiscal (Ley 27.743) a la izquierda + Subtotal / Otros Tributos / Total a la derecha
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(7.2);
    doc.setTextColor(60, 60, 60);
    doc.text('Régimen de Transparencia Fiscal al Consumidor (Ley 27.743)', 14, boxY + 8);
    doc.setFont('helvetica', 'bold');
    doc.text(`IVA Contenido: $ ${fmtArs(ivaTotal)}`, 14, boxY + 13);

    const labelX = 162;
    const valX = 197;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.2);
    doc.setTextColor(20, 20, 20);
    doc.text('Subtotal: $', labelX, boxY + 14, { align: 'right' });
    doc.text(fmtArs(subtotal + ivaTotal), valX, boxY + 14, { align: 'right' });

    doc.text('Importe Otros Tributos: $', labelX, boxY + 20, { align: 'right' });
    doc.text(fmtArs(percepciones), valX, boxY + 20, { align: 'right' });

    doc.setFontSize(9.8);
    doc.text('Importe Total: $', labelX, boxY + 28, { align: 'right' });
    doc.text(fmtArs(total), valX, boxY + 28, { align: 'right' });
  }

  // Leyendas informativas en el margen inferior izquierdo de la caja (USD opcional, cotización y Monotributo)
  const mostrarMontoUsd = sale.mostrar_monto_usd !== false;
  const montoUsdFactura = cotizacion > 0 ? total / cotizacion : 0;

  let leftInfoY = boxY + boxH - 5;
  doc.setFontSize(7);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(110, 110, 110);
  doc.text(`Cotización USD de referencia: $${fmtArs(cotizacion)}`, 14, leftInfoY);
  leftInfoY -= 4.2;

  if (mostrarMontoUsd) {
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(50, 50, 50);
    doc.text(`Monto en USD de factura: $${fmtArs(montoUsdFactura)}`, 14, leftInfoY);
    leftInfoY -= 4.8;
  }

  if (isTypeA && sale.client?.condicion_iva === 'MONOTRIBUTO') {
    doc.setFontSize(6.3);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(90, 90, 90);
    doc.text(
      'Pequeños Contribuyentes de la Ley Nº 27.618',
      14,
      leftInfoY
    );
    doc.text(
      'computado a efectos del Régimen de Sostenimiento e Inclusión Fiscal para',
      14,
      leftInfoY - 3
    );
    doc.text(
      'El crédito fiscal discriminado en el presente comprobante, sólo podrá ser',
      14,
      leftInfoY - 6
    );
  }

  // ── 6. PIE OFICIAL ARCA (QR + ARCA + Pág. X/Y + CAE + Vto. CAE) ──────────
  let qrDataUrl: string | null = null;
  try {
    qrDataUrl = await generateAfipQR(
      { ...sale, cae, nro_comprobante: compNroStr, fecha: fechaEmision || sale.fecha },
      emisor,
      cbte.numero
    );
  } catch (e) {
    console.warn('No se pudo generar el QR AFIP:', e);
  }

  const totalPages = doc.getNumberOfPages();
  const vtoCaeStr = vtoCae ? formatCalendarDate(vtoCae) : '—';

  for (let pageIdx = 1; pageIdx <= totalPages; pageIdx++) {
    doc.setPage(pageIdx);

    if (qrDataUrl) {
      doc.addImage(qrDataUrl, 'PNG', 10, footerY, 28, 28);
    }

    // Marca oficial ARCA a la derecha del QR
    const arcaX = 41;
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(15.5);
    doc.setTextColor(35, 35, 35);
    doc.text('ARCA', arcaX, footerY + 7.5);

    doc.setFontSize(4.6);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(95, 95, 95);
    doc.text('AGENCIA DE RECAUDACIÓN', arcaX, footerY + 10.3);
    doc.text('Y CONTROL ADUANERO', arcaX, footerY + 12.4);

    doc.setFont('helvetica', 'bolditalic');
    doc.setFontSize(8.5);
    doc.setTextColor(25, 25, 25);
    doc.text('Comprobante Autorizado', arcaX, footerY + 18.5);

    doc.setFont('helvetica', 'bolditalic');
    doc.setFontSize(6.2);
    doc.setTextColor(40, 40, 40);
    doc.text(
      'Esta Agencia no se responsabiliza por los datos ingresados en el detalle de la operación',
      arcaX,
      footerY + 24.5
    );

    // Numeración central de páginas
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8.5);
    doc.setTextColor(25, 25, 25);
    doc.text(`Pág. ${pageIdx}/${totalPages}`, centerX, footerY + 4.5, { align: 'center' });

    // CAE y Fecha de Vencimiento a la derecha
    doc.setFontSize(8.8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(20, 20, 20);
    doc.text(cae || '—', pW - 10, footerY + 6, { align: 'right' });
    const caeValWidth = doc.getTextWidth(cae || '—');
    doc.setFont('helvetica', 'bold');
    doc.text('CAE N°: ', pW - 10 - caeValWidth, footerY + 6, { align: 'right' });

    doc.setFont('helvetica', 'normal');
    doc.text(vtoCaeStr, pW - 10, footerY + 11.5, { align: 'right' });
    const vtoValWidth = doc.getTextWidth(vtoCaeStr);
    doc.setFont('helvetica', 'bold');
    doc.text('Fecha de Vto. de CAE: ', pW - 10 - vtoValWidth, footerY + 11.5, { align: 'right' });
  }

  doc.save(fileName);
}

// ─── PDF DE FACTURA ELECTRÓNICA OFICIAL ──────────────────────────────────────
export const generateSalePDF = async (sale: any) => {
  try {
    if (!sale || !sale.client || !sale.items) {
      toast.error('Error: Datos de facturación incompletos.');
      return;
    }

    const isFiscal =
      (Boolean(sale.cae) && !String(sale.cae).startsWith('NC:')) ||
      (Boolean(sale.cae) && sale.tipo_comprobante?.includes('Nota'));

    if (!isFiscal) {
      return generateProformaPDF(sale);
    }

    const EMISOR = await getEmisor();
    const cbte = CBTE_TIPO_MAP[sale.tipo_comprobante] || {
      numero: 6,
      letra: 'B',
      descripcion: 'FACTURA',
    };
    const esCreditNote = String(sale.cae || '').startsWith('NC:');
    const caeReal = esCreditNote ? String(sale.cae).replace('NC:', '') : String(sale.cae || '');

    const formattedNro = sale.nro_comprobante
      ? /^\d+$/.test(String(sale.nro_comprobante).trim())
        ? String(sale.nro_comprobante).trim().padStart(8, '0')
        : String(sale.nro_comprobante).trim()
      : String(sale.id).padStart(8, '0');

    const nroDisplay = `${String(EMISOR.punto_venta).padStart(5, '0')}_${formattedNro.replace(/-/g, '_')}`;

    await renderArcaOfficialPDF({
      sale,
      emisor: EMISOR,
      cbte,
      cae: caeReal,
      vtoCae: sale.vto_cae,
      nroComprobanteRaw: sale.nro_comprobante,
      fechaEmision: sale.fecha || sale.createdAt,
      fileName: `Factura_${cbte.letra}_${nroDisplay}.pdf`,
    });
  } catch (error) {
    console.error('Error generando PDF fiscal:', error);
    toast.error('Error al generar el PDF. Revise la consola.');
  }
};

// ─── PDF DE NOTA DE CRÉDITO OFICIAL ARCA ──────────────────────────────────────
export const generateCreditNotePDF = async (sale: any) => {
  try {
    if (!sale || !sale.client || !sale.cae_nota_credito) {
      toast.error('Error: No se encontró el CAE de la Nota de Crédito.');
      return;
    }

    const EMISOR = await getEmisor();
    const creditNoteTipo =
      sale.tipo_comprobante === 'Factura A' ? 'Nota de Crédito A' : 'Nota de Crédito B';
    const cbte = CBTE_TIPO_MAP[creditNoteTipo] || {
      numero: 3,
      letra: 'A',
      descripcion: 'NOTA DE CRÉDITO',
    };

    const formattedOriginal = sale.nro_comprobante
      ? /^\d+$/.test(String(sale.nro_comprobante).trim())
        ? String(sale.nro_comprobante).trim().padStart(8, '0')
        : String(sale.nro_comprobante).trim()
      : String(sale.id).padStart(8, '0');

    const pvStr = String(EMISOR.punto_venta).padStart(5, '0');
    const nroNCFile = sale.nro_comprobante_nc
      ? String(sale.nro_comprobante_nc).trim().padStart(8, '0')
      : String(sale.id).padStart(8, '0');

    await renderArcaOfficialPDF({
      sale,
      emisor: EMISOR,
      cbte,
      cae: String(sale.cae_nota_credito),
      vtoCae: sale.vto_cae_nota_credito || sale.vto_cae,
      nroComprobanteRaw: sale.nro_comprobante_nc,
      fechaEmision: sale.fecha_nota_credito || sale.fecha,
      comprobanteAsociadoLabel: `Factura ${cbte.letra} ${pvStr}-${formattedOriginal}`,
      fileName: `NotaCredito_${cbte.letra}_${pvStr}_${nroNCFile}.pdf`,
    });
  } catch (error) {
    console.error('Error generando PDF de Nota de Crédito:', error);
    toast.error('Error al generar el PDF de la NC. Revise la consola.');
  }
};

// ─── PDF DE PRESUPUESTO / COTIZACIÓN ─────────────────────────────────────────
export const generateQuotationPDF = (quotation: any) => {
  try {
    if (!quotation || !quotation.client || !quotation.items) {
      toast.error('Error: Datos de cotización incompletos.');
      return;
    }

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pW = doc.internal.pageSize.width;
    const pH = doc.internal.pageSize.height;

    // Borde exterior
    doc.setDrawColor(160);
    doc.setLineWidth(0.5);
    doc.rect(5, 5, pW - 10, pH - 10);

    // Header verde Mascolo
    doc.setFillColor(44, 85, 23);
    doc.rect(10, 10, pW - 20, 30, 'F');

    doc.setFontSize(16);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(255, 255, 255);
    doc.text('Máscolo Químicos', 15, 23);

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    doc.text('PRESUPUESTO / COTIZACIÓN', 15, 31);

    doc.setFontSize(9);
    doc.setFont('helvetica', 'bold');
    doc.text(`N°: ${String(quotation.id).padStart(6, '0')}`, pW - 15, 22, { align: 'right' });
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.text(`Fecha: ${new Date(quotation.fecha).toLocaleDateString('es-AR')}`, pW - 15, 28, { align: 'right' });

    // Client Box
    const rY = 47;
    doc.setDrawColor(200);
    doc.setLineWidth(0.2);
    doc.rect(10, rY, pW - 20, 22);

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 30, 30);
    doc.text('DESTINATARIO', 13, rY + 6);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(60, 60, 60);
    doc.text(`Razón Social: ${quotation.client.razon_social || 'S/D'}`, 13, rY + 12);
    doc.text(`CUIT: ${quotation.client.cuit || 'S/D'}`, 13, rY + 17);
    doc.text(`Domicilio: ${quotation.client.direccion || 'No especificado'}`, 75, rY + 12);

    // Items Table — Precio real neto sin IVA (igual que REM, por fuera de ARCA)
    const cotizacion = Number(quotation.cotizacion_dolar_usada || 1);
    let computedTotalUsd = 0;
    let computedTotalArs = 0;

    const tableRows = quotation.items.map((item: any) => {
      const cantKg = Number(item.cantidad || 0);
      const precioUsdReal = Number(item.precio_unitario_usd || 0);
      const precioArsReal =
        Number(item.precio_unitario_ars || 0) > 0
          ? Number(item.precio_unitario_ars)
          : precioUsdReal * cotizacion;
      const subtotalUsdReal = cantKg * precioUsdReal;
      const subtotalArsReal = cantKg * precioArsReal;

      computedTotalUsd += subtotalUsdReal;
      computedTotalArs += subtotalArsReal;

      return [
        item.descripcion || 'Ítem',
        `${cantKg.toFixed(2)} KG`,
        `USD ${precioUsdReal.toFixed(2)}`,
        `USD ${subtotalUsdReal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        `$${subtotalArsReal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      ];
    });

    autoTable(doc, {
      startY: rY + 28,
      head: [['DESCRIPCIÓN', 'CANT (KG)', 'P.UNIT (USD)', 'SUBTOTAL USD', 'SUBTOTAL ARS']],
      body: tableRows,
      headStyles: { fillColor: [44, 85, 23], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7 },
      columnStyles: {
        0: { halign: 'left', cellWidth: 70 },
        1: { halign: 'center', cellWidth: 20 },
        2: { halign: 'right', cellWidth: 32 },
        3: { halign: 'right', cellWidth: 32 },
        4: { halign: 'right', cellWidth: 36 },
      },
      alternateRowStyles: { fillColor: [248, 248, 248] },
      margin: { left: 10, right: 10 },
      styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2.5 },
    });

    const finalY = (doc as any).lastAutoTable?.finalY || 150;
    const footerY = pH - 22;
    const totalArs = computedTotalArs;
    const totalUsd = cotizacion > 0 ? computedTotalUsd || totalArs / cotizacion : computedTotalUsd;

    const totalsX = pW - 10;
    let tY = finalY + 6;
    if (tY + 32 > footerY) {
      doc.addPage();
      tY = 20;
    }

    doc.setDrawColor(200);
    doc.rect(pW - 80, tY - 4, 70, 28);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(60, 60, 60);
    doc.text('TOTAL USD estimado:', totalsX - 68, tY + 3);
    doc.text(`USD ${totalUsd.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, totalsX, tY + 3, { align: 'right' });
    doc.text(`Cotización: $${cotizacion.toFixed(2)}`, totalsX - 68, tY + 10);

    doc.line(pW - 80, tY + 13, pW - 10, tY + 13);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(20, 20, 20);
    doc.text('TOTAL ARS:', totalsX - 68, tY + 20);
    doc.text(`$${totalArs.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, totalsX, tY + 20, { align: 'right' });

    // Footer
    doc.setLineWidth(0.2);
    doc.setDrawColor(180);
    doc.line(10, footerY, pW - 10, footerY);

    doc.setFontSize(7);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(120);
    doc.text('Este presupuesto tiene carácter informativo y está sujeto a disponibilidad de stock.', pW / 2, footerY + 6, { align: 'center' });
    doc.text('El precio en ARS puede variar según la cotización del dólar al momento de facturación.', pW / 2, footerY + 11, { align: 'center' });

    doc.save(`Presupuesto_${String(quotation.id).padStart(6, '0')}.pdf`);
  } catch (error) {
    console.error('Error generando PDF de cotización:', error);
    toast.error('Error al generar el PDF.');
  }
};

// ─── ESTADO DE CUENTA ─────────────────────────────────────────────────────────
export const generateAccountStatementPDF = (
  client: any,
  transactions: any[],
  options?: { showInternal?: boolean }
) => {
  const showInternal = options?.showInternal === true;
  const doc = new jsPDF();
  const pageWidth = doc.internal.pageSize.width;

  doc.setFillColor(44, 85, 23);
  doc.rect(0, 0, pageWidth, 40, 'F');

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(22);
  doc.setFont('helvetica', 'bold');
  doc.text('ESTADO DE CUENTA', 15, 25);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text('Máscolo Químicos - Facturador Fiscal', 15, 32);

  doc.setTextColor(44, 85, 23);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text(client.razon_social.toUpperCase(), 15, 55);

  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(60, 60, 60);
  doc.text(`CUIT: ${client.cuit}`, 15, 62);
  doc.text(`Fecha y Hora de Emisión: ${formatArgDateTime(new Date())}`, 15, 67);

  doc.setDrawColor(200);
  doc.line(pageWidth - 85, 50, pageWidth - 15, 50);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 30, 30);
  doc.text('RESUMEN DE SALDOS', pageWidth - 85, 58);

  doc.setFont('helvetica', 'normal');
  doc.setTextColor(60, 60, 60);
  let summaryY = 65;
  doc.text('Saldo Fiscal (ARCA):', pageWidth - 85, summaryY);
  doc.text(`$${Number(client.saldo_blanco || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, pageWidth - 15, summaryY, { align: 'right' });
  summaryY += 6;

  if (showInternal) {
    doc.text('Saldo Interno (Remitos):', pageWidth - 85, summaryY);
    doc.text(`$${Number(client.saldo_interno || 0).toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, pageWidth - 15, summaryY, { align: 'right' });
    summaryY += 6;
  }

  const favorAmt = showInternal
    ? Number(client.saldo_a_favor || 0)
    : Number(client.saldo_a_favor_blanco ?? client.saldo_a_favor ?? 0);
  if (favorAmt > 0) {
    doc.text('Saldo a Favor:', pageWidth - 85, summaryY);
    doc.text(`$${favorAmt.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`, pageWidth - 15, summaryY, { align: 'right' });
  }

  const tableData = transactions.map(t => {
    const isAFavor = t.tipo_original === 'A_FAVOR' || t.tipo === 'A_FAVOR';
    const isAnulada = t.estado_factura === 'ANULADA';
    const isDebt = !isAFavor && (t.tipo === 'FACTURACIÓN' || (t.tipo === 'COBRO' && Number(t.monto_ars) < 0));
    const concept = t.tipo === 'FACTURACIÓN'
      ? `${t.tipo_comprobante || 'FACTURA'} ${t.nro_comprobante ? `N° ${t.nro_comprobante}` : `#${String(t.id).padStart(5, '0')}`}${isAnulada ? ' (ANULADA)' : ''}`
      : (t.referencia && t.referencia.trim() !== '' ? t.referencia : (isAFavor ? 'SALDO A FAVOR' : isDebt ? 'CARGA DE DEUDA' : 'COBRO REGISTRADO'));
    const detail = t.tipo_comprobante || (isAFavor ? 'CRÉDITO EN CUENTA' : t.tipo === 'COBRO' ? (['SALDO_PREVIO', 'AJUSTE_SALDO'].includes(t.metodo_pago) ? 'AJUSTE SALDO' : t.metodo_pago) : '—');
    const debe = isAnulada
      ? '$0,00 (NC)'
      : isDebt
        ? `$${Math.abs(Number(t.total_real_ars || t.monto_ars)).toLocaleString('es-AR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`
        : '—';
    const haber = (!isDebt && !isAFavor && t.tipo === 'COBRO')
      ? `$${Number(t.monto_ars).toLocaleString('es-AR', {minimumFractionDigits: 2, maximumFractionDigits: 2})}`
      : isAFavor
        ? `${Number(t.monto_ars) < 0 ? '-' : '+'}$${Math.abs(Number(t.monto_ars)).toLocaleString('es-AR', {minimumFractionDigits: 2, maximumFractionDigits: 2})} (A Favor)`
        : '—';
    
    return [
      formatArgDateTime(t.fecha, t.createdAt),
      concept,
      detail,
      debe,
      haber,
    ];
  });

  autoTable(doc, {
    startY: 90,
    head: [['FECHA Y HORA', 'CONCEPTO', 'DETALLE', 'DEBE (+)', 'HABER (-)']],
    body: tableData,
    headStyles: { fillColor: [44, 85, 23], textColor: [255, 255, 255], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 245, 245] },
    margin: { left: 15, right: 15 },
    styles: { fontSize: 9 },
  });

  doc.save(`Estado_Cuenta_${client.razon_social.replace(/\s+/g, '_')}.pdf`);
};
