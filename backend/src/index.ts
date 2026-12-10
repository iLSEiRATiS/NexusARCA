import 'dotenv/config';
import express, { Express } from 'express';
import cors from 'cors';
import morgan from 'morgan';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import healthRoutes from './routes/health.routes';
import userRoutes from './routes/user.routes';
import currencyRoutes from './routes/currency.routes';
import clientRoutes from './routes/client.routes';
import saleRoutes from './routes/sale.routes';
import quotationRoutes from './routes/quotation.routes';
import configRoutes from './routes/config.routes';
import { errorHandler } from './middlewares/error.middleware';
import { protect } from './middlewares/auth.middleware';
import { UserService } from './services/user.service';
import { CurrencyService } from './services/currency.service';

const app: Express = express();
const PORT = process.env.PORT || 3000;

// Confiar en reverse proxy (Nginx / VPS) para identificar IPs reales en rate-limit
app.set('trust proxy', 1);

// Security Middlewares
app.use(helmet());
app.use(cors());
app.use(morgan('dev'));
app.use(express.json({ limit: '2mb' }));

// Rate Limiting estricto solo para intentos de Login (fuerza bruta)
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 25,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: 'error', message: 'Demasiados intentos de inicio de sesión. Intente nuevamente en unos minutos.' }
});

// Rate Limiting amplio para operación normal del facturador
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutos
  max: 1500,
  standardHeaders: true,
  legacyHeaders: false,
  message: { status: 'error', message: 'Demasiadas peticiones desde esta IP, intente de nuevo más tarde.' }
});

app.use('/api/auth/login', authLimiter);
app.use('/api/', apiLimiter);

// Rutas Públicas
app.use('/api', healthRoutes);
app.use('/api/auth', userRoutes);

// Rutas Protegidas (Requieren Login)
app.use('/api/currency', protect, currencyRoutes);
app.use('/api/clients', protect, clientRoutes);
app.use('/api/sales', protect, saleRoutes);
app.use('/api/quotations', protect, quotationRoutes);
app.use('/api/config', protect, configRoutes);

// Manejo global de errores
app.use(errorHandler);

// Servidor e inicialización de seguridad
app.listen(PORT, async (err?: Error) => {
  if (err) {
    console.error(`❌ No se pudo iniciar el servidor en el puerto ${PORT}:`, err.message);
    process.exit(1);
  }
  console.log(`🚀 Máscolo Facturador Backend ejecutándose en puerto ${PORT}`);
  // Crear admin inicial si no existe
  await UserService.createInitialAdmin();
  
  // Sincronizar dolar BNA al iniciar
  try {
    const dolar = await CurrencyService.getDolarOficial();
    console.log(`💵 Dólar BNA sincronizado al inicio: $${dolar}`);
  } catch (error) {
    console.error('❌ Error al sincronizar dólar BNA al inicio:', error);
  }
});
