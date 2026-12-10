import axios from 'axios';

const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || `http://${window.location.hostname}:3000/api`,
});

// Interceptor para inyectar Token
api.interceptors.request.use((config) => {
  const auth = localStorage.getItem('mascolo_facturador_auth');
  if (auth) {
    try {
      const parsed = JSON.parse(auth);
      if (parsed?.token) {
        config.headers.Authorization = `Bearer ${parsed.token}`;
      }
    } catch {
      localStorage.removeItem('mascolo_facturador_auth');
    }
  }
  return config;
});

// Interceptor para manejar expiración de sesión (sin recargar en intentos fallidos de login)
api.interceptors.response.use(
  (response) => response,
  (error) => {
    const reqUrl = String(error.config?.url || '');
    const isLoginAttempt = reqUrl.includes('/auth/login') || window.location.pathname === '/login';
    if (error.response?.status === 401 && !isLoginAttempt) {
      localStorage.removeItem('mascolo_facturador_auth');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export default api;
