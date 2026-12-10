import jwt from 'jsonwebtoken';
import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';

let warnedFallbackSecret = false;
export const getJwtSecret = (): string => {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.trim() !== '') {
    return process.env.JWT_SECRET;
  }
  if (!warnedFallbackSecret) {
    console.warn('[Auth] ADVERTENCIA: JWT_SECRET no definido en .env, usando clave de respaldo local.');
    warnedFallbackSecret = true;
  }
  return 'engroncho_master_key_2026';
};

export const protect = (req: any, res: Response, next: NextFunction) => {
  let token;

  if (req.headers.authorization && req.headers.authorization.startsWith('Bearer')) {
    token = req.headers.authorization.split(' ')[1];
  }

  if (!token) {
    return next(new AppError('No autorizado para acceder a este recurso', 401));
  }

  try {
    const decoded: any = jwt.verify(token, getJwtSecret());
    req.user = decoded;
    next();
  } catch (error) {
    return next(new AppError('Token inválido o expirado', 401));
  }
};
