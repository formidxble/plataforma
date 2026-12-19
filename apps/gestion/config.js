// Configuración pública de Gestión dentro de la Plataforma Unificada del Colegio Marina de Chile.
(function () {
  var storedApi = '';
  try { storedApi = (localStorage.getItem('mch_plataforma_api_gestion') || '').trim(); } catch (e) {}
  window.SIG_CONFIG = {
    API_URL: storedApi || 'https://script.google.com/macros/s/AKfycbxuo1Bf2W3kJU2t0jy6gva9avgCwy2oXXP0rnxvE93JTf03S1p_nW6ZkpYWhH2YgVI/exec',
    GOOGLE_CLIENT_ID: '869577008731-caerolmm4ch1gj1sprhmibkifljajll1.apps.googleusercontent.com',
    COLEGIO: 'Colegio Marina de Chile',
    ANIO: 2026
  };
})();
