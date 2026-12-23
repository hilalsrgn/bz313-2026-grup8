// Tarayıcı güvenlik başlıkları. Google adresleri yalnızca "Google Forms'ta oluştur" için gerekli.
const CSP = [
  `default-src 'self'`,
  `script-src 'self' https://accounts.google.com/gsi/client`,
  `style-src 'self' 'unsafe-inline' https://accounts.google.com/gsi/style`,
  `img-src 'self' data: blob:`,
  `media-src 'self' blob:`,
  `connect-src 'self' https://accounts.google.com/gsi/ https://forms.googleapis.com https://www.googleapis.com`,
  `frame-src https://accounts.google.com/gsi/`,
  `form-action 'self'`,
  `base-uri 'none'`,
  `frame-ancestors 'none'`,
].join('; ');

export function securityHeaders(_req, res, next) {
  res.set({
    'Content-Security-Policy': CSP,
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'strict-origin-when-cross-origin',
    'Permissions-Policy': 'camera=(self), geolocation=(self), microphone=()',
  });
  next();
}
