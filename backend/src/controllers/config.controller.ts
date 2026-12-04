import { Request, Response } from 'express';
import { ConfigService } from '../services/config.service';
import { asyncHandler } from '../utils/asyncHandler';

export class ConfigController {
  static get = asyncHandler(async (_req: Request, res: Response) => {
    const config = await ConfigService.get();
    res.json(config);
  });

  static update = asyncHandler(async (req: Request, res: Response) => {
    const {
      razon_social,
      cuit_emisor,
      domicilio_fiscal,
      condicion_iva_emisor,
      inicio_actividades,
      punto_venta,
      modo_produccion,
    } = req.body;

    const updated = await ConfigService.update({
      razon_social,
      cuit_emisor,
      domicilio_fiscal,
      condicion_iva_emisor,
      inicio_actividades,
      punto_venta: punto_venta !== undefined ? Number(punto_venta) : undefined,
      modo_produccion,
    });

    res.json(updated);
  });

  static uploadCertificates = asyncHandler(async (req: Request, res: Response) => {
    const { cert, key, isTest } = req.body;
    
    if (!cert || !key) {
      res.status(400).json({ message: 'Faltan los archivos de certificado y/o llave.' });
      return;
    }

    const result = await ConfigService.saveCertificates(cert, key, isTest === true);
    res.json(result);
  });

  static downloadCertificates = asyncHandler(async (req: any, res: Response) => {
    if (req.user?.role !== 'ADMIN') {
      res.status(403).json({ message: 'Solo los administradores pueden descargar credenciales.' });
      return;
    }

    const isTest = req.query.isTest === 'true';
    const result = await ConfigService.getCertificates(isTest);
    res.json(result);
  });
}
