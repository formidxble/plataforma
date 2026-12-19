/*!
 * Trayectoria Educativa — © 2026 Leandro Bascuñán Valdebenito. Todos los derechos reservados.
 * Obra protegida por la Ley N° 17.336 de Propiedad Intelectual (Chile). Prohibida su copia,
 * adaptación o distribución sin autorización escrita del autor: leandro.bascunan@andaliensur.cl
 * No elimine esta autoría ni los créditos de la aplicación.
 */
// Configuración del sitio dentro de la Plataforma Unificada.
(function () {
  var customApi = '';
  try { customApi = (localStorage.getItem('mch_plataforma_api_trayectoria') || '').trim(); } catch (e) {}
  window.APP_CONFIG = {
    API_URL: customApi || 'https://script.google.com/macros/s/AKfycbzE0BqEzrVc4HYUiL4M4xcwIF2XnfC67bYlzldHxt-OHoA7D6N2HoNcGO9cHm3VgYLEPw/exec',
    GOOGLE_CLIENT_ID: '869577008731-caerolmm4ch1gj1sprhmibkifljajll1.apps.googleusercontent.com',
    APP_NAME: 'Trayectoria Escolar',
    APP_TAGLINE: 'Colegio Marina de Chile'
  };
})();
