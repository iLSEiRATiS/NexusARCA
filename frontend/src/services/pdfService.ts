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
async function generateAfipQR(sale: any, emisor: EmisorConfig): Promise<string> {
  const cbte = CBTE_TIPO_MAP[sale.tipo_comprobante] || { numero: 6, letra: 'B' };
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
    tipoCmp: cbte.numero,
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

  doc.setFontSize(7);
  doc.setFont('helvetica', 'italic');
  doc.setTextColor(130);
  doc.text(`Cotización USD de referencia: $${cotizacion.toFixed(2)}`, 10, totalsStartY + 6);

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

// ─── PDF DE FACTURA ELECTRÓNICA OFICIAL ──────────────────────────────────────
export const generateSalePDF = async (sale: any) => {
  try {
    if (!sale || !sale.client || !sale.items) {
      toast.error('Error: Datos de facturación incompletos.');
      return;
    }

    // Obtener datos del emisor desde la configuración del sistema
    const EMISOR = await getEmisor();

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pW = doc.internal.pageSize.width;   // 210mm
    const pH = doc.internal.pageSize.height;  // 297mm

    const cbte = CBTE_TIPO_MAP[sale.tipo_comprobante] || { numero: 6, letra: 'B', descripcion: 'COMPROBANTE' };
    const isFiscal = !!sale.cae && !sale.cae.startsWith('NC:') || (sale.cae && sale.tipo_comprobante?.includes('Nota'));
    const esCreditNote = sale.cae?.startsWith('NC:');
    const caeReal = esCreditNote ? sale.cae.replace('NC:', '') : (sale.cae || '');

    if (!isFiscal) {
      return generateProformaPDF(sale);
    }

    // ── ENCABEZADO: Tres columnas ────────────────────────────────────────────
    doc.setDrawColor(180);
    doc.setLineWidth(0.3);
    doc.rect(10, 10, pW - 20, 55);

    // Columna IZQUIERDA — Datos del emisor
    doc.setFillColor(255, 255, 255);
    doc.rect(10, 10, (pW - 20) * 0.42, 55, 'F');

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 30, 30);
    doc.text("Oscar C. Máscolo", 15, 20);
    
    doc.setFontSize(9);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(80, 80, 80);
    doc.text("Insumos Químicos", 15, 25);

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(80, 80, 80);
    
    let leftY = 30;
    const maxW = 70;
    const fields = [
      `Razón Social: ${EMISOR.razon_social}`,
      `Domicilio Comercial: ${EMISOR.domicilio_fiscal}`,
      `Condición frente al IVA: ${EMISOR.condicion_iva_emisor}`,
      `Inicio de Actividades: ${EMISOR.inicio_actividades}`
    ];

    fields.forEach(f => {
      const lines = doc.splitTextToSize(f, maxW);
      doc.text(lines, 15, leftY);
      leftY += (lines.length * 4.2);
    });

    // CUIT en grande
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 30, 30);
    // Agregamos un poco de margen extra para el CUIT al final
    doc.text(`CUIT: ${EMISOR.cuit_emisor}`, 15, leftY + 3);

    // Columna CENTRAL — Tipo de comprobante (recuadro con letra)
    const centerX = pW / 2;
    doc.setDrawColor(180);
    doc.setLineWidth(0.3);
    doc.line(centerX - 18, 10, centerX - 18, 65);
    doc.line(centerX + 18, 10, centerX + 18, 65);

    // Letra del comprobante
    doc.setFontSize(28);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(20, 20, 20);
    doc.text(cbte.letra, centerX, 36, { align: 'center' });

    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(80, 80, 80);
    doc.text('COD.', centerX, 43, { align: 'center' });

    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text(String(cbte.numero).padStart(2, '0'), centerX, 49, { align: 'center' });

    // Columna DERECHA — Datos del comprobante
    const rightX = centerX + 22;
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 30, 30);
    doc.text(cbte.descripcion, rightX, 20);

    const formattedNro = sale.nro_comprobante
      ? (/^\d+$/.test(String(sale.nro_comprobante).trim())
          ? String(sale.nro_comprobante).trim().padStart(8, '0')
          : String(sale.nro_comprobante).trim())
      : 'PENDIENTE';

    const nroDisplay = sale.nro_comprobante
      ? `${String(EMISOR.punto_venta).padStart(4, '0')}-${formattedNro}`
      : 'PENDIENTE';

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(60, 60, 60);
    doc.text(`N°: ${nroDisplay}`, rightX, 29);
    doc.text(`Fecha: ${new Date(sale.fecha || sale.createdAt).toLocaleDateString('es-AR')}`, rightX, 36);
    doc.text(`Punto de Venta: ${String(EMISOR.punto_venta).padStart(4, '0')}`, rightX, 43);

    if (isFiscal || esCreditNote) {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.setTextColor(0, 102, 0);
      doc.text(`CAE N°: ${caeReal}`, rightX, 51);
      if (sale.vto_cae) {
        doc.text(`Vto. CAE: ${formatCalendarDate(sale.vto_cae)}`, rightX, 57);
      }
    } else {
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(8);
      doc.setTextColor(180, 0, 0);
      doc.text('⚠ SIN CAE — NO VÁLIDA FISCALMENTE', rightX, 51);
    }

    // ── DATOS DEL RECEPTOR ─────────────────────────────────────────────────
    const rY = 72;
    doc.setDrawColor(200);
    doc.setLineWidth(0.2);
    doc.rect(10, rY, pW - 20, 22);

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 30, 30);
    doc.text('DATOS DEL RECEPTOR', 13, rY + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(60, 60, 60);
    doc.text(`Razón Social: ${sale.client.razon_social || 'S/D'}`, 13, rY + 12);
    doc.text(`CUIT: ${sale.client.cuit || 'S/D'}`, 13, rY + 17);
    doc.text(`Domicilio: ${sale.client.direccion || 'No especificado'}`, 75, rY + 12);
    // FIX: Mostrar condición IVA con texto legible (Responsable Inscripto, no RESPONSABLE_INSCRIPTO)
    const condIvaLabel = CONDICION_IVA_LABELS[sale.client.condicion_iva] || (sale.client.condicion_iva?.replace(/_/g, ' ') || 'S/D');
    doc.text(`Cond. IVA: ${condIvaLabel}`, 75, rY + 17);

    // ── TABLA DE ÍTEMS ─────────────────────────────────────────────────────
    const tableRows = sale.items.map((item: any) => {
      const cantKg = Number(item.cantidad);
      const precioUnitArs = Number(item.precio_unitario_ars || 0);
      const subtotalNeto = precioUnitArs * cantKg;
      const ivaRate = Number(item.iva_tasa ?? 21);
      const ivaImporte = subtotalNeto * (ivaRate / 100);
      return [
        item.descripcion || 'Ítem',
        `${cantKg.toFixed(2)} KG`,
        `${ivaRate % 1 === 0 ? ivaRate.toFixed(0) : ivaRate.toFixed(1)}%`,
        `$${precioUnitArs.toFixed(2)}`,
        `$${subtotalNeto.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`,
        `$${ivaImporte.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`,
      ];
    });

    autoTable(doc, {
      startY: rY + 27,
      head: [['DESCRIPCIÓN', 'CANT (KG)', 'IVA', 'P.UNIT', 'NETO', 'IVA $']],
      body: tableRows,
      headStyles: {
        fillColor: [25, 25, 25],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
        fontSize: 7,
        halign: 'center',
      },
      columnStyles: {
        0: { halign: 'left', cellWidth: 70 },
        1: { halign: 'center', cellWidth: 20 },
        2: { halign: 'center', cellWidth: 14 },
        3: { halign: 'right', cellWidth: 28 },
        4: { halign: 'right', cellWidth: 30 },
        5: { halign: 'right', cellWidth: 28 },
      },
      alternateRowStyles: { fillColor: [248, 248, 248] },
      margin: { left: 10, right: 10 },
      styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2.5 },
      bodyStyles: { textColor: [40, 40, 40] },
    });

    const finalY = (doc as any).lastAutoTable?.finalY || 140;
    const footerY = pH - 42;

    // ── TOTALES ───────────────────────────────────────────────────────────
    const subtotal = Number(sale.subtotal_ars || 0);
    const iva = Number(sale.iva_ars || 0);
    const percepciones = Number(sale.percepciones_iibb_ars || 0) + Number(sale.percepciones_iva_ars || 0);
    const total = Number(sale.monto_facturado_ars || sale.total_real_ars || 0);
    const cotizacion = Number(sale.cotizacion_dolar_usada || 1);

    const totalsX = pW - 10;
    let totalsStartY = finalY + 6;
    if (totalsStartY + 46 > footerY) {
      doc.addPage();
      totalsStartY = 20;
    }

    doc.setDrawColor(200);
    doc.setLineWidth(0.2);
    doc.rect(pW - 80, totalsStartY - 4, 70, 42);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(60, 60, 60);
    doc.text('SUBTOTAL NETO:', totalsX - 68, totalsStartY + 2);
    doc.text(`$${subtotal.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`, totalsX, totalsStartY + 2, { align: 'right' });

    doc.text('IVA:', totalsX - 68, totalsStartY + 9);
    doc.text(`$${iva.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`, totalsX, totalsStartY + 9, { align: 'right' });
    
    if (percepciones > 0) {
      doc.text('TRIBUTOS/PERC:', totalsX - 68, totalsStartY + 16);
      doc.text(`$${percepciones.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`, totalsX, totalsStartY + 16, { align: 'right' });
    }

    doc.setDrawColor(180);
    doc.line(pW - 80, totalsStartY + 20, pW - 10, totalsStartY + 20);

    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(20, 20, 20);
    doc.text('TOTAL:', totalsX - 68, totalsStartY + 28);
    doc.text(`$${total.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`, totalsX, totalsStartY + 28, { align: 'right' });

    // Leyenda de Vencimiento de Pago
    if (sale.fecha_vto_pago) {
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30);
      const vtoStr = formatCalendarDate(sale.fecha_vto_pago);
      doc.text(`Condición de Venta: Vence el ${vtoStr}`, 10, totalsStartY + 2);
    }

    // Leyenda Monotributista y Cotización
    doc.setFontSize(7);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(130);
    doc.text(`Cotización USD de referencia: $${cotizacion.toFixed(2)}`, 10, totalsStartY + 6);
    
    if (sale.tipo_comprobante === 'Factura A' && sale.client?.condicion_iva === 'MONOTRIBUTO') {
      doc.setFontSize(6.5);
      doc.setTextColor(100);
      doc.text('El crédito fiscal discriminado en el presente comprobante, sólo podrá ser', 10, totalsStartY + 12);
      doc.text('computado a efectos del Régimen de Sostenimiento e Inclusión Fiscal para', 10, totalsStartY + 15);
      doc.text('Pequeños Contribuyentes de la Ley Nº 27.618', 10, totalsStartY + 18);
    }

    // ── SECCIÓN FISCAL INFERIOR: QR + CAE ─────────────────────────────────
    doc.setDrawColor(180);
    doc.setLineWidth(0.3);
    doc.line(10, footerY, pW - 10, footerY);

    if (isFiscal || esCreditNote) {
      // QR Code
      try {
        const qrDataUrl = await generateAfipQR(sale, EMISOR);
        doc.addImage(qrDataUrl, 'PNG', 12, footerY + 4, 30, 30);
      } catch (e) {
        console.warn('No se pudo generar el QR:', e);
      }

      // Datos fiscales junto al QR
      doc.setFontSize(8);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(30, 30, 30);
      doc.text('COMPROBANTE AUTORIZADO POR AFIP / ARCA', 46, footerY + 10);

      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(50, 50, 50);
      doc.text(`CAE N°: ${caeReal}`, 46, footerY + 17);

      const vtoStr = formatCalendarDate(sale.vto_cae);
      doc.text(`Fecha de Vto. del CAE: ${vtoStr}`, 46, footerY + 23);
      doc.text(`Tipo de Comprobante: ${cbte.descripcion} ${cbte.letra}`, 46, footerY + 29);

      doc.setFontSize(6.5);
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(120);
      doc.text('Consulte la validez en www.afip.gob.ar/fe/qr', 46, footerY + 35);
    } else {
      // Comprobante sin CAE — advertencia
      doc.setFontSize(9);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(160, 0, 0);
      doc.text('⚠ COMPROBANTE INTERNO — NO VÁLIDO FISCALMENTE ANTE ARCA/AFIP', pW / 2, footerY + 14, { align: 'center' });
      doc.setFontSize(7.5);
      doc.setFont('helvetica', 'normal');
      doc.setTextColor(100);
      doc.text('Para emitir factura válida, procese el comprobante en el sistema antes de entregar este documento.', pW / 2, footerY + 20, { align: 'center' });
    }

    // ── BORDE GENERAL ─────────────────────────────────────────────────────
    doc.setDrawColor(160);
    doc.setLineWidth(0.5);
    doc.rect(5, 5, pW - 10, pH - 10);

    // Guardar
    const fileName = isFiscal || esCreditNote
      ? `Factura_${cbte.letra}_${nroDisplay?.replace(/-/g, '_') || sale.id}.pdf`
      : `Comprobante_Interno_${String(sale.id).padStart(6, '0')}.pdf`;

    doc.save(fileName);
  } catch (error) {
    console.error('Error generando PDF fiscal:', error);
    toast.error('Error al generar el PDF. Revise la consola.');
  }
};

// ─── PDF DE NOTA DE CRÉDITO ───────────────────────────────────────────────────
/**
 * Genera el PDF de la Nota de Crédito para una venta anulada.
 * Usa cae_nota_credito y nro_comprobante_nc guardados en la venta.
 */
export const generateCreditNotePDF = async (sale: any) => {
  try {
    if (!sale || !sale.client || !sale.cae_nota_credito) {
      toast.error('Error: No se encontró el CAE de la Nota de Crédito.');
      return;
    }

    const EMISOR = await getEmisor();

    // Construir un objeto sale-like que represente la NC con su propia fecha real de emisión
    const creditNoteTipo = sale.tipo_comprobante === 'Factura A' ? 'Nota de Crédito A' : 'Nota de Crédito B';
    const saleNC = {
      ...sale,
      tipo_comprobante: creditNoteTipo,
      cae: sale.cae_nota_credito,
      nro_comprobante: sale.nro_comprobante_nc,
      fecha: sale.fecha_nota_credito || sale.fecha,
    };

    const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
    const pW = doc.internal.pageSize.width;
    const pH = doc.internal.pageSize.height;

    const cbte = CBTE_TIPO_MAP[creditNoteTipo] || { numero: 3, letra: 'A', descripcion: 'NOTA DE CRÉDITO' };

    // ── ENCABEZADO ──────────────────────────────────────────────────────────
    doc.setDrawColor(180);
    doc.setLineWidth(0.3);
    doc.rect(10, 10, pW - 20, 55);

    // Columna IZQUIERDA — Datos del emisor
    doc.setFillColor(255, 255, 255);
    doc.rect(10, 10, (pW - 20) * 0.42, 55, 'F');

    doc.setFontSize(14);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 30, 30);
    doc.text("Oscar C. Máscolo", 15, 20);
    
    doc.setFontSize(9);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(80, 80, 80);
    doc.text("Insumos Químicos", 15, 25);

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(80, 80, 80);
    
    let leftY = 30;
    const maxW = 70;
    const fields = [
      `Razón Social: ${EMISOR.razon_social}`,
      `Domicilio Comercial: ${EMISOR.domicilio_fiscal}`,
      `Condición frente al IVA: ${EMISOR.condicion_iva_emisor}`,
      `Inicio de Actividades: ${EMISOR.inicio_actividades}`
    ];

    fields.forEach(f => {
      const lines = doc.splitTextToSize(f, maxW);
      doc.text(lines, 15, leftY);
      leftY += (lines.length * 4.2);
    });

    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 30, 30);
    doc.text(`CUIT: ${EMISOR.cuit_emisor}`, 15, leftY + 3);

    // Columna CENTRAL — Tipo (NC)
    const centerX = pW / 2;
    doc.setDrawColor(180);
    doc.setLineWidth(0.3);
    doc.line(centerX - 18, 10, centerX - 18, 65);
    doc.line(centerX + 18, 10, centerX + 18, 65);

    doc.setFontSize(28);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(180, 0, 0);
    doc.text(cbte.letra, centerX, 36, { align: 'center' });

    doc.setFontSize(7);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(80, 80, 80);
    doc.text('COD.', centerX, 43, { align: 'center' });

    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.text(String(cbte.numero).padStart(2, '0'), centerX, 49, { align: 'center' });

    // Columna DERECHA — Datos del comprobante
    const rightX = centerX + 22;
    doc.setFontSize(11);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(180, 0, 0);
    doc.text(cbte.descripcion, rightX, 20);

    const formattedNC = sale.nro_comprobante_nc
      ? (/^\d+$/.test(String(sale.nro_comprobante_nc).trim())
          ? String(sale.nro_comprobante_nc).trim().padStart(8, '0')
          : String(sale.nro_comprobante_nc).trim())
      : 'PENDIENTE';

    const nroNC = sale.nro_comprobante_nc
      ? `${String(EMISOR.punto_venta).padStart(4, '0')}-${formattedNC}`
      : 'PENDIENTE';

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(60, 60, 60);
    doc.text(`N°: ${nroNC}`, rightX, 29);
    doc.text(`Fecha: ${new Date(sale.fecha_nota_credito || new Date()).toLocaleDateString('es-AR')}`, rightX, 36);
    doc.text(`Punto de Venta: ${String(EMISOR.punto_venta).padStart(4, '0')}`, rightX, 43);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(7.5);
    doc.setTextColor(0, 102, 0);
    doc.text(`CAE N°: ${sale.cae_nota_credito}`, rightX, 51);

    const formattedOriginal = sale.nro_comprobante
      ? (/^\d+$/.test(String(sale.nro_comprobante).trim())
          ? String(sale.nro_comprobante).trim().padStart(8, '0')
          : String(sale.nro_comprobante).trim())
      : 'N/A';
    doc.text(`Comprobante Original: ${String(EMISOR.punto_venta).padStart(4,'0')}-${formattedOriginal}`, rightX, 57);

    // ── DATOS DEL RECEPTOR ───────────────────────────────────────────────
    const rY = 72;
    doc.setDrawColor(200);
    doc.setLineWidth(0.2);
    doc.rect(10, rY, pW - 20, 22);

    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(30, 30, 30);
    doc.text('DATOS DEL RECEPTOR', 13, rY + 6);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(60, 60, 60);
    doc.text(`Razón Social: ${sale.client.razon_social || 'S/D'}`, 13, rY + 12);
    doc.text(`CUIT: ${sale.client.cuit || 'S/D'}`, 13, rY + 17);
    doc.text(`Domicilio: ${sale.client.direccion || 'No especificado'}`, 75, rY + 12);
    const condIvaLabelNC = CONDICION_IVA_LABELS[sale.client.condicion_iva] || (sale.client.condicion_iva?.replace(/_/g, ' ') || 'S/D');
    doc.text(`Cond. IVA: ${condIvaLabelNC}`, 75, rY + 17);

    // ── TABLA DE ÍTEMS ─────────────────────────────────────────────────
    const tableRows = sale.items.map((item: any) => {
      const cantKg = Number(item.cantidad);
      const precioUnitArs = Number(item.precio_unitario_ars || 0);
      const subtotalNeto = precioUnitArs * cantKg;
      const ivaRate = Number(item.iva_tasa ?? 21);
      const ivaImporte = subtotalNeto * (ivaRate / 100);
      return [
        item.descripcion || 'Ítem',
        `${cantKg.toFixed(2)} KG`,
        `${ivaRate % 1 === 0 ? ivaRate.toFixed(0) : ivaRate.toFixed(1)}%`,
        `$${precioUnitArs.toFixed(2)}`,
        `$${subtotalNeto.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`,
        `$${ivaImporte.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`,
      ];
    });

    autoTable(doc, {
      startY: rY + 27,
      head: [['DESCRIPCIÓN', 'CANT (KG)', 'IVA', 'P.UNIT', 'NETO', 'IVA $']],
      body: tableRows,
      headStyles: { fillColor: [160, 0, 0], textColor: [255, 255, 255], fontStyle: 'bold', fontSize: 7, halign: 'center' },
      columnStyles: {
        0: { halign: 'left', cellWidth: 70 },
        1: { halign: 'center', cellWidth: 20 },
        2: { halign: 'center', cellWidth: 14 },
        3: { halign: 'right', cellWidth: 28 },
        4: { halign: 'right', cellWidth: 30 },
        5: { halign: 'right', cellWidth: 28 },
      },
      alternateRowStyles: { fillColor: [253, 245, 245] },
      margin: { left: 10, right: 10 },
      styles: { font: 'helvetica', fontSize: 7.5, cellPadding: 2.5 },
      bodyStyles: { textColor: [40, 40, 40] },
    });

    const finalY = (doc as any).lastAutoTable?.finalY || 140;
    const footerY = pH - 42;

    // ── TOTALES ─────────────────────────────────────────────────────────
    const subtotal = Number(sale.subtotal_ars || 0);
    const iva = Number(sale.iva_ars || 0);
    const percepciones = Number(sale.percepciones_iibb_ars || 0) + Number(sale.percepciones_iva_ars || 0);
    const total = Number(sale.monto_facturado_ars || sale.total_real_ars || 0);

    const totalsX = pW - 10;
    let totalsStartY = finalY + 6;
    if (totalsStartY + 46 > footerY) {
      doc.addPage();
      totalsStartY = 20;
    }

    doc.setDrawColor(200);
    doc.setLineWidth(0.2);
    doc.rect(pW - 80, totalsStartY - 4, 70, 42);

    doc.setFontSize(8);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(60, 60, 60);
    doc.text('SUBTOTAL NETO:', totalsX - 68, totalsStartY + 2);
    doc.text(`$${subtotal.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`, totalsX, totalsStartY + 2, { align: 'right' });
    doc.text('IVA:', totalsX - 68, totalsStartY + 9);
    doc.text(`$${iva.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`, totalsX, totalsStartY + 9, { align: 'right' });
    if (percepciones > 0) {
      doc.text('TRIBUTOS/PERC:', totalsX - 68, totalsStartY + 16);
      doc.text(`$${percepciones.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`, totalsX, totalsStartY + 16, { align: 'right' });
    }
    doc.setDrawColor(180);
    doc.line(pW - 80, totalsStartY + 20, pW - 10, totalsStartY + 20);
    doc.setFontSize(10);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(20, 20, 20);
    doc.text('TOTAL:', totalsX - 68, totalsStartY + 28);
    doc.text(`$${total.toLocaleString('es-AR', { minimumFractionDigits: 2 })}`, totalsX, totalsStartY + 28, { align: 'right' });

    // ── SECCIÓN FISCAL: QR + CAE NC ─────────────────────────────────────
    doc.setDrawColor(180);
    doc.setLineWidth(0.3);
    doc.line(10, footerY, pW - 10, footerY);

    try {
      const qrDataUrl = await generateAfipQR(saleNC, EMISOR);
      doc.addImage(qrDataUrl, 'PNG', 12, footerY + 4, 30, 30);
    } catch (e) {
      console.warn('No se pudo generar el QR para la NC:', e);
    }

    doc.setFontSize(8);
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(180, 0, 0);
    doc.text('NOTA DE CRÉDITO AUTORIZADA POR AFIP / ARCA', 46, footerY + 9);
    doc.setFontSize(7.5);
    doc.setFont('helvetica', 'normal');
    doc.setTextColor(50, 50, 50);
    const vtoNcLabel = sale.vto_cae_nota_credito ? `  |  Vto. CAE: ${formatCalendarDate(sale.vto_cae_nota_credito)}` : '';
    doc.text(`CAE N°: ${sale.cae_nota_credito}${vtoNcLabel}`, 46, footerY + 16);
    doc.text(`Anula Comprobante: ${String(EMISOR.punto_venta).padStart(4,'0')}-${sale.nro_comprobante || 'N/A'}`, 46, footerY + 22);
    doc.text(`Tipo NC: ${cbte.descripcion} ${cbte.letra}`, 46, footerY + 28);
    doc.setFontSize(6.5);
    doc.setFont('helvetica', 'italic');
    doc.setTextColor(120);
    doc.text('Consulte la validez en www.afip.gob.ar/fe/qr', 46, footerY + 34);

    // Borde general
    doc.setDrawColor(160);
    doc.setLineWidth(0.5);
    doc.rect(5, 5, pW - 10, pH - 10);

    const nroNCFile = sale.nro_comprobante_nc || sale.id;
    doc.save(`NotaCredito_${cbte.letra}_${String(EMISOR.punto_venta).padStart(4,'0')}_${nroNCFile}.pdf`);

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

    // Items Table — Precio final con recargo interno incluido para cuadrar con Total sin exponer IVA
    const cotizacion = Number(quotation.cotizacion_dolar_usada || 1);
    const tableRows = quotation.items.map((item: any) => {
      const cantKg = Number(item.cantidad);
      const ivaFactor = 1 + Number(item.iva_tasa ?? 21) / 100;
      const precioUsdFinal = Number(item.precio_unitario_usd || 0) * ivaFactor;
      const subtotalUsdFinal = cantKg * precioUsdFinal;
      const subtotalArsFinal = subtotalUsdFinal * cotizacion;
      return [
        item.descripcion || 'Ítem',
        `${cantKg.toFixed(2)} KG`,
        `USD ${precioUsdFinal.toFixed(2)}`,
        `USD ${subtotalUsdFinal.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
        `$${subtotalArsFinal.toLocaleString('es-AR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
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
    const totalArs = Number(quotation.total_real_ars || 0);
    const totalUsd = totalArs / cotizacion;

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
