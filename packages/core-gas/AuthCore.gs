/**
 * AuthCore.gs — Verificación de Google ID Token (@andaliensur.cl) con caché de sesión.
 * Elimina el cuello de botella de escanear la hoja users en cada petición HTTP.
 */

function verificarGoogleToken_(idToken) {
  if (!idToken) fail_('Sesión no iniciada.', 'AUTH');
  var cache = CacheService.getScriptCache();
  var key = 'mch_tok_' + Utilities.base64EncodeWebSafe(
    Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, String(idToken))
  ).slice(0, 32);

  var cached = cache.get(key);
  if (cached) {
    try { return JSON.parse(cached); } catch (e) { /* revalidar */ }
  }

  var res = UrlFetchApp.fetch('https://oauth2.googleapis.com/tokeninfo?id_token=' + encodeURIComponent(idToken), {
    muteHttpExceptions: true
  });
  if (res.getResponseCode() !== 200) fail_('Token de Google inválido o expirado.', 'AUTH');

  var info = JSON.parse(res.getContentText());
  var props = PropertiesService.getScriptProperties();
  var expectedAud = props.getProperty('GOOGLE_CLIENT_ID');
  var expectedDom = (props.getProperty('DOMINIO') || 'andaliensur.cl').toLowerCase();

  if (!expectedAud) fail_('Falta configurar GOOGLE_CLIENT_ID en Propiedades del Script.', 'CONFIG');
  if (info.aud !== expectedAud) fail_('Cliente OAuth no autorizado.', 'AUTH');
  if (info.iss !== 'accounts.google.com' && info.iss !== 'https://accounts.google.com') fail_('Emisor del token no válido.', 'AUTH');
  var restante = Number(info.exp) - Math.floor(Date.now() / 1000);
  if (!(restante > 0)) fail_('Token de Google inválido o expirado.', 'AUTH');
  if (String(info.email_verified) !== 'true') fail_('Correo no verificado.', 'AUTH');

  var email = String(info.email || '').trim().toLowerCase();
  if (expectedDom && email.slice(-expectedDom.length - 1) !== '@' + expectedDom) {
    fail_('Solo se permiten cuentas @' + expectedDom + '.', 'AUTH');
  }

  var userInfo = { email: email, name: String(info.name || email.split('@')[0]), picture: String(info.picture || '') };
  cache.put(key, JSON.stringify(userInfo), Math.max(1, Math.min(1200, restante))); // máx. 20 min y nunca más que el token
  return userInfo;
}

/**
 * Autentica al funcionario y valida que tenga acceso a `appKey` ('material' | 'gestion' | 'trayectoria').
 */
function autenticar_(req, appKey) {
  var g = verificarGoogleToken_(req.idToken);
  var mapa = leerPermisosMapa_();
  var perm = mapa[g.email];
  if (!perm) fail_('Su correo (' + g.email + ') no está registrado en Base_Maestra.', 'AUTH');

  var rol = perm.roles[appKey] || 'sin_acceso';
  if (rol === 'sin_acceso') fail_('No tiene permiso para acceder al módulo "' + appKey + '".', 'FORBIDDEN');

  return {
    email: g.email,
    name: g.name,
    picture: g.picture,
    funcId: perm.funcId,
    role: rol,
    roles: perm.roles,
    assignedCourses: perm.assignedCourses,
    extraFunctions: perm.extraFunctions
  };
}

function fail_(msg, code) {
  var err = new Error(msg);
  err.code = code || 'ERROR';
  throw err;
}

function jsonOut_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
