import { z } from 'zod';
import { CondicionIva } from '@prisma/client';

export const createClientSchema = z.object({
  body: z.object({
    razon_social: z.string({ required_error: 'La razón social es requerida' }).min(3, 'La razón social debe tener al menos 3 caracteres'),
    cuit: z.string({ required_error: 'El CUIT o documento es requerido' })
      .transform((val) => val.replace(/[-\s.]/g, ''))
      .refine((val) => /^\d{1,11}$/.test(val), 'El CUIT o documento debe contener solo números (hasta 11 dígitos)'),
    email: z.string().email('Email inválido').optional().or(z.literal('')).nullable(),
    direccion: z.string().optional().nullable(),
    condicion_iva: z.nativeEnum(CondicionIva).optional(),
    nro_iibb: z.string().optional().nullable(),
    telefono: z.string().optional().nullable(),
    porcentaje_facturacion: z.number().min(0).max(100).optional(),
    saldo_blanco: z.number().optional(),
    saldo_interno: z.number().optional(),
    saldo_a_favor: z.number().optional(),
    saldo_a_favor_blanco: z.number().optional(),
    saldo_a_favor_interno: z.number().optional(),
  })
});

export const updateClientSchema = z.object({
  body: z.object({
    razon_social: z.string().min(3, 'La razón social debe tener al menos 3 caracteres').optional(),
    cuit: z.string()
      .transform((val) => val.replace(/[-\s.]/g, ''))
      .refine((val) => /^\d{1,11}$/.test(val), 'El CUIT o documento debe contener solo números (hasta 11 dígitos)')
      .optional(),
    email: z.string().email('Email inválido').optional().or(z.literal('')).nullable(),
    direccion: z.string().optional().nullable(),
    condicion_iva: z.nativeEnum(CondicionIva).optional(),
    nro_iibb: z.string().optional().nullable(),
    telefono: z.string().optional().nullable(),
    porcentaje_facturacion: z.number().min(0).max(100).optional(),
    saldo_blanco: z.number().optional(),
    saldo_interno: z.number().optional(),
    saldo_deuda: z.number().optional(),
    saldo_a_favor: z.number().optional(),
    saldo_a_favor_blanco: z.number().optional(),
    saldo_a_favor_interno: z.number().optional(),
    tipo_saldo_a_favor: z.enum(['BLANCO', 'INTERNO']).optional(),
    motivo_saldo_a_favor: z.string().optional().nullable(),
    fecha_saldo_a_favor: z.string().optional().nullable(),
    metodo_saldo_a_favor: z.string().optional().nullable(),
    nro_factura: z.string().optional().nullable(),
    fecha_factura: z.string().optional().nullable(),
    nro_remito: z.string().optional().nullable(),
    fecha_remito: z.string().optional().nullable(),
  })
});

export const loadCreditSchema = z.object({
  body: z.object({
    monto: z.union([z.number(), z.string()]),
    tipo: z.enum(['BLANCO', 'INTERNO']).optional().default('BLANCO'),
    motivo: z.string().optional().nullable(),
    fecha: z.string().optional().nullable(),
    metodo: z.string().optional().nullable(),
    modo: z.enum(['add', 'direct']).optional().default('add'),
    imputar_a_deuda: z.boolean().optional(),
    deuda_referencia: z.string().optional().nullable(),
    deuda_id: z.union([z.string(), z.number()]).optional().nullable(),
    deuda_monto: z.union([z.number(), z.string()]).optional().nullable(),
  })
});
