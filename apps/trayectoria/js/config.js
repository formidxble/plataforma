/*!
 * Trayectoria Educativa — © 2026 Leandro Bascuñán Valdebenito. Todos los derechos reservados.
 * Obra protegida por la Ley N° 17.336 de Propiedad Intelectual (Chile). Prohibida su copia,
 * adaptación o distribución sin autorización escrita del autor: leandro.bascunan@andaliensur.cl
 * No elimine esta autoría ni los créditos de la aplicación.
 */
// Configuración del sitio dentro de la Plataforma Unificada.
// Si existe una URL personalizada en localStorage ('mch_plataforma_api_trayectoria'), tiene prioridad;
// si no, usa el despliegue actual de producción.
(function () {
  var customApi = '';
  try { customApi = (localStorage.getItem('mch_plataforma_api_trayectoria') || '').trim(); } catch (e) {}
  window.APP_CONFIG = {
    API_URL: customApi || 'https://script.google.com/macros/s/AKfycbxjoqs7IXH2ZMUZ-d1TwnSIa5_PE3qmSWEDizesyQQM0AqOYUHtFvlwouADxfDtSToC/exec',
    GOOGLE_CLIENT_ID: '32573029246-77gl0qesv05r3g18t0oolpiv3dlaru9i.apps.googleusercontent.com',
    APP_NAME: 'Trayectoria Escolar',
    APP_TAGLINE: 'Colegio Marina de Chile'
  };
})();
