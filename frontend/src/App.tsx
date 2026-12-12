import { BrowserRouter, Routes, Route, Link, useLocation, Navigate } from 'react-router-dom';
import { QueryClient, QueryClientProvider, useQuery } from '@tanstack/react-query';
import { useState, lazy, Suspense } from 'react';
import { Toaster } from 'sonner';
import { currencyService } from './services/currencyService';

const Dashboard = lazy(() => import('./pages/Dashboard'));
const ClientsPage = lazy(() => import('./pages/ClientsPage'));
const NewSalePage = lazy(() => import('./pages/NewSalePage'));
const SalesPage = lazy(() => import('./pages/SalesPage'));
const QuotationsPage = lazy(() => import('./pages/QuotationsPage'));
const LoginPage = lazy(() => import('./pages/LoginPage'));
const SettingsPage = lazy(() => import('./pages/SettingsPage'));
import { 
  LayoutDashboard, 
  FileText, 
  Calculator, 
  Users, 
  Settings, 
  LogOut, 
  Menu, 
  X, 
  RefreshCw,
  Lock,
  PlusCircle
} from 'lucide-react';
import { PrivacyProvider, usePrivacy } from './context/PrivacyContext';
import { PinAuthModal } from './components/PinAuthModal';

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
    },
  },
});

const ProtectedRoute = ({ children }: { children: React.ReactNode }) => {
  const auth = localStorage.getItem('mascolo_facturador_auth');
  if (!auth) return <Navigate to="/login" replace />;
  return <>{children}</>;
};

interface NavLinkProps {
  to: string;
  icon: React.ReactNode;
  children: React.ReactNode;
  onClick?: () => void;
}

const NavLink = ({ to, icon, children, onClick }: NavLinkProps) => {
  const location = useLocation();
  const isActive =
    to === '/'
      ? location.pathname === '/'
      : to === '/facturacion'
        ? location.pathname === '/facturacion'
        : location.pathname === to || location.pathname.startsWith(to);
  
  return (
    <Link 
      to={to} 
      onClick={onClick}
      className={`font-bold px-3 py-2 rounded-md text-sm whitespace-nowrap transition-all flex items-center gap-1.5 ${
        isActive 
          ? 'bg-slate-900 text-white shadow-sm' 
          : 'text-slate-700 hover:text-slate-900 hover:bg-slate-100'
      }`}
    >
      <span className={isActive ? 'text-blue-400' : 'text-slate-500'}>{icon}</span>
      {children}
    </Link>
  );
};

// Indicador compacto del dólar BNA para el Navbar
const HeaderDolarIndicator = () => {
  const { data: dolar, isLoading, isError, refetch, isFetching } = useQuery({
    queryKey: ['dolar-bna'],
    queryFn: currencyService.getDolarOficial,
    refetchInterval: 1000 * 60 * 30, // cada 30 min
  });

  return (
    <button 
      type="button"
      onClick={() => refetch()} 
      disabled={isFetching}
      className="hidden 2xl:flex items-center gap-2 bg-slate-50 hover:bg-slate-100 border border-slate-200 px-3 py-1.5 rounded-md transition-all cursor-pointer text-left shrink-0 whitespace-nowrap"
      title="Cotización oficial BNA (Clic para sincronizar)"
    >
      <span className="w-2 h-2 rounded-full bg-emerald-500 shrink-0"></span>
      <span className="text-[10px] font-black text-slate-400 uppercase tracking-wider">USD BNA:</span>
      <span className="text-xs font-black text-slate-900">
        {isLoading ? '...' : isError ? 'S/D' : `$${Number(dolar).toLocaleString('es-AR', { minimumFractionDigits: 2 })}`}
      </span>
      <RefreshCw size={11} className={`text-slate-400 ${isFetching ? 'animate-spin' : ''}`} />
    </button>
  );
};

// Indicador discreto del modo de privacidad para el Navbar (sólo visible cuando la gestión está activa)
const PrivacyNavbarBadge = () => {
  const { isManagementUnlocked, lockManagement } = usePrivacy();

  if (!isManagementUnlocked) {
    return null; // En Modo Fiscal Oficial no se muestra ningún botón (100% invisible)
  }

  return (
    <button
      type="button"
      onClick={lockManagement}
      className="flex items-center gap-1.5 bg-emerald-50 hover:bg-red-50 text-emerald-800 hover:text-red-700 border border-emerald-300 hover:border-red-300 px-2.5 py-1 text-[11px] font-black uppercase tracking-wider transition-all cursor-pointer animate-fade-in shadow-2xs group"
      title="Gestión comercial activa. Clic (o 2 clics en el logo, o Esc) para volver al Modo Fiscal"
    >
      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 group-hover:bg-red-500 animate-pulse"></span>
      <span>Gestión</span>
      <Lock size={11} className="text-slate-400 group-hover:text-red-600 transition-colors" />
    </button>
  );
};

const Layout = ({ children }: { children: React.ReactNode }) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const { handleSecretClick, isManagementUnlocked } = usePrivacy();
  const location = useLocation();
  const isLogin = location.pathname === '/login';

  if (isLogin) return <>{children}</>;

  const handleLogout = () => {
    localStorage.removeItem('mascolo_facturador_auth');
    window.location.href = '/login';
  };

  let auth: any = {};
  try {
    const authData = localStorage.getItem('mascolo_facturador_auth');
    auth = authData ? JSON.parse(authData) : {};
  } catch (e) {
    console.error('Error parsing auth data', e);
  }

  const userInitial = auth?.user?.nombre ? auth.user.nombre.charAt(0).toUpperCase() : 'U';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900">
      {/* Top Navbar */}
      <nav className="border-b border-slate-200 px-4 lg:px-6 py-3 flex justify-between items-center gap-3 sticky top-0 z-50 bg-white shadow-xs">
        {/* Logo / Brand con trigger secreto (3 clics: activar con clave 1991 / 2 clics: volver a fiscal) */}
        <div className="flex items-center gap-2.5 shrink-0">
          <div
            onClick={handleSecretClick}
            className="w-8 h-8 bg-slate-900 text-white flex items-center justify-center font-black text-base tracking-tighter select-none cursor-pointer hover:bg-slate-800 transition-colors shrink-0 rounded-sm"
            title=""
          >
            M
          </div>
          <Link to="/" className="flex flex-col group whitespace-nowrap">
            <span className="text-base xl:text-lg font-black tracking-tight uppercase text-slate-900 leading-none group-hover:text-blue-600 transition-colors">
              Máscolo <span className="text-blue-600 font-bold group-hover:text-blue-700">Facturador</span>
            </span>
            <span className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-none mt-1">
              ARCA &bull; Fiscal
            </span>
          </Link>
        </div>

        {/* Desktop Nav Links */}
        <div className="hidden lg:flex items-center gap-1">
          <NavLink to="/" icon={<LayoutDashboard size={15} />}>Inicio</NavLink>
          <NavLink to="/facturacion" icon={<FileText size={15} />}>Facturas ARCA</NavLink>
          {isManagementUnlocked && (
            <NavLink to="/cotizaciones" icon={<Calculator size={15} />}>Presupuestos</NavLink>
          )}
          <NavLink to="/clientes" icon={<Users size={15} />}>Clientes</NavLink>
          <NavLink to="/configuracion" icon={<Settings size={15} />}>Config</NavLink>

          <Link
            to="/facturacion/nueva"
            className={`ml-1.5 font-extrabold px-3.5 py-2 rounded-md text-sm whitespace-nowrap transition-all flex items-center gap-1.5 shadow-sm shrink-0 ${
              location.pathname === '/facturacion/nueva'
                ? 'bg-blue-700 text-white ring-2 ring-blue-300'
                : 'bg-blue-600 hover:bg-blue-700 text-white'
            }`}
          >
            <PlusCircle size={16} />
            Nueva Factura
          </Link>
        </div>

        {/* Desktop Right Section: Privacy + Dolar + User */}
        <div className="hidden lg:flex items-center gap-2.5 shrink-0">
          <PrivacyNavbarBadge />
          <HeaderDolarIndicator />

          <div className="h-5 w-px bg-slate-200 hidden xl:block"></div>

          <div className="hidden xl:flex items-center gap-2">
            <div className="w-7 h-7 rounded-full bg-slate-100 border border-slate-200 text-slate-700 flex items-center justify-center text-xs font-black">
              {userInitial}
            </div>
            <span className="text-xs font-bold uppercase text-slate-700 tracking-wider whitespace-nowrap">
              {auth?.user?.nombre || 'Usuario'}
            </span>
          </div>

          <button 
            type="button"
            onClick={handleLogout}
            className="text-xs font-bold uppercase border border-slate-300 text-slate-700 px-3 py-1.5 rounded-md hover:bg-slate-900 hover:text-white hover:border-slate-900 transition-all tracking-wider flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
            title="Cerrar Sesión"
          >
            <LogOut size={14} />
            Salir
          </button>
        </div>

        {/* Mobile / Tablet Quick Action + Menu Button */}
        <div className="flex lg:hidden items-center gap-2 shrink-0">
          <PrivacyNavbarBadge />
          <Link
            to="/facturacion/nueva"
            className="bg-blue-600 hover:bg-blue-700 text-white font-extrabold px-3 py-2 rounded-md text-xs sm:text-sm whitespace-nowrap flex items-center gap-1.5 shadow-sm"
          >
            <PlusCircle size={15} />
            Nueva Factura
          </Link>
          <button 
            type="button"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            className="p-2 text-slate-900 border border-slate-300 rounded-md cursor-pointer"
            aria-label="Abrir menú"
          >
            {isMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>
        </div>
      </nav>

      {/* Mobile / Tablet Menu */}
      {isMenuOpen && (
        <div className="lg:hidden border-b border-slate-200 bg-white p-5 flex flex-col gap-2 animate-fade-in shadow-lg">
          <div className="flex justify-between items-center pb-3 border-b border-slate-100 mb-1">
            <PrivacyNavbarBadge />
            <HeaderDolarIndicator />
          </div>
          <Link
            to="/facturacion/nueva"
            onClick={() => setIsMenuOpen(false)}
            className="w-full bg-blue-600 hover:bg-blue-700 text-white font-extrabold px-4 py-3 rounded-md text-sm flex items-center justify-center gap-2 shadow-sm mb-1"
          >
            <PlusCircle size={18} />
            Nueva Factura
          </Link>
          <NavLink to="/" icon={<LayoutDashboard size={16} />} onClick={() => setIsMenuOpen(false)}>Inicio</NavLink>
          <NavLink to="/facturacion" icon={<FileText size={16} />} onClick={() => setIsMenuOpen(false)}>Facturas ARCA</NavLink>
          {isManagementUnlocked && (
            <NavLink to="/cotizaciones" icon={<Calculator size={16} />} onClick={() => setIsMenuOpen(false)}>Presupuestos</NavLink>
          )}
          <NavLink to="/clientes" icon={<Users size={16} />} onClick={() => setIsMenuOpen(false)}>Clientes</NavLink>
          <NavLink to="/configuracion" icon={<Settings size={16} />} onClick={() => setIsMenuOpen(false)}>Configuración</NavLink>
          <div className="pt-2 border-t border-slate-100 flex justify-between items-center mt-2">
            <span className="text-xs font-bold uppercase text-slate-500 tracking-wider">
              {auth?.user?.nombre || 'Usuario'}
            </span>
            <button 
              type="button"
              onClick={handleLogout}
              className="font-bold text-red-600 text-xs uppercase tracking-wider flex items-center gap-1.5"
            >
              <LogOut size={13} />
              Cerrar Sesión
            </button>
          </div>
        </div>
      )}

      {/* Main Container */}
      <main className="flex-1 w-full max-w-7xl mx-auto p-4 sm:p-6 md:p-10">
        <div className="bg-white border border-slate-200 p-6 md:p-10 shadow-xs min-h-[70vh]">
          {children}
        </div>
      </main>

      {/* Footer */}
      <footer className="py-8 text-center border-t border-slate-200 bg-white">
        <div className="flex flex-col sm:flex-row justify-center items-center gap-2 text-slate-400 text-xs font-bold uppercase tracking-widest">
          <span>Máscolo Químicos</span>
          <span className="hidden sm:inline">&bull;</span>
          <span>Sistema Facturador Fiscal ARCA 2026</span>
        </div>
      </footer>
    </div>
  );
};

function App() {
  return (
    <QueryClientProvider client={queryClient}>
      <PrivacyProvider>
        <Toaster position="top-right" richColors closeButton />
        <PinAuthModal />
        <BrowserRouter>
          <Layout>
            <Suspense
              fallback={
                <div className="py-20 text-center">
                  <div className="w-8 h-8 border-3 border-blue-600 border-t-transparent rounded-full animate-spin mx-auto"></div>
                </div>
              }
            >
              <Routes>
                <Route path="/login" element={<LoginPage />} />
                <Route path="/" element={<ProtectedRoute><Dashboard /></ProtectedRoute>} />
                <Route path="/clientes" element={<ProtectedRoute><ClientsPage /></ProtectedRoute>} />
                <Route path="/facturacion" element={<ProtectedRoute><SalesPage /></ProtectedRoute>} />
                <Route path="/facturacion/nueva" element={<ProtectedRoute><NewSalePage /></ProtectedRoute>} />
                <Route path="/cotizaciones" element={<ProtectedRoute><QuotationsPage /></ProtectedRoute>} />
                <Route path="/cotizaciones/nueva" element={<Navigate to="/facturacion/nueva" replace />} />
                <Route path="/configuracion" element={<ProtectedRoute><SettingsPage /></ProtectedRoute>} />
                <Route path="*" element={<Navigate to="/" replace />} />
              </Routes>
            </Suspense>
          </Layout>
        </BrowserRouter>
      </PrivacyProvider>
    </QueryClientProvider>
  );
}

export default App;
