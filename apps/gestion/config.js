// Configuración pública de Gestión dentro de la Plataforma Unificada del Colegio Marina de Chile.
// Lee la URL de api-gestion configurada desde el portal (localStorage) y comparte el OAuth Client ID institucional.
(function () {
  var storedApi = '';
  try { storedApi = localStorage.getItem('mch_plataforma_api_gestion') || ''; } catch (e) {}
  window.SIG_CONFIG = {
    // URL del despliegue de Apps Script (termina en /exec). Vacío = modo local (sin nube).
    API_URL: storedApi.trim(),
    // ID de cliente OAuth de Google institucional (proyecto trayectoria-escolar).
    GOOGLE_CLIENT_ID: '32573029246-77gl0qesv05r3g18t0oolpiv3dlaru9i.apps.googleusercontent.com',
    COLEGIO: 'Colegio Marina de Chile',
    ANIO: 2026
  };
})();
