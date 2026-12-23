import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import net from 'node:net';
import { PORT, CLIENT_DIST, DATA_DIR } from './config.js';
import './db.js';
import { requireAuth } from './auth.js';
import { scheduleClassPromotion } from './classyear.js';
import { securityHeaders } from './headers.js';
import authRoutes from './routes/auth.js';
import courseRoutes from './routes/courses.js';
import taskRoutes from './routes/tasks.js';
import attendanceRoutes from './routes/attendance.js';
import commsRoutes from './routes/comms.js';
import reportRoutes from './routes/reports.js';
import miscRoutes from './routes/misc.js';
import adminRoutes from './routes/admin.js';
import userDeleteRoutes from './routes/userdelete.js';
import announcementRoutes from './routes/announcements.js';
import studentRoutes from './routes/students.js';
import accountRoutes from './routes/account.js';

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', 1); // nginx/cloudflare arkasında çalışırken

app.use(securityHeaders);
app.use('/api', (_req, res, next) => {
  res.set('Cache-Control', 'no-store'); // kişisel veri ortak bilgisayarda kalmasın (fotoğraf/PDF kendi süresini ayrıca belirler)
  next();
});
app.use('/api/auth', express.json({ limit: '100kb' })); // giriş yapmadan gönderilebilen istekler küçük tutulur
app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

app.use('/api/auth', authRoutes);
app.use('/api', requireAuth, courseRoutes, taskRoutes, attendanceRoutes, commsRoutes, announcementRoutes, reportRoutes, studentRoutes, accountRoutes, miscRoutes, adminRoutes, userDeleteRoutes);
app.use('/api', (_req, res) => res.status(404).json({ error: 'Bulunamadı' }));

// Üretim: derlenmiş istemciyi (PWA) sun
if (fs.existsSync(CLIENT_DIST)) {
  app.use(
    express.static(CLIENT_DIST, {
      index: false,
      setHeaders: (res, p) => {
        if (p.endsWith('sw.js') || p.endsWith('.webmanifest')) res.setHeader('Cache-Control', 'no-cache');
      },
    }),
  );
  app.get('/{*splat}', (_req, res) => {
    res.setHeader('Cache-Control', 'no-cache');
    res.sendFile(path.join(CLIENT_DIST, 'index.html'));
  });
}

// eslint-disable-next-line no-unused-vars
app.use((err, _req, res, _next) => {
  if (err instanceof multer.MulterError) {
    return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Dosya çok büyük (fotoğraf en fazla 15 MB, PDF en fazla 30 MB)' : 'Dosya yüklenemedi' });
  }
  if (/Kontrol edilmiş teslim/.test(err.message)) return res.status(409).json({ error: err.message });
  const status = err.status ?? err.statusCode;
  if (status === 413) return res.status(413).json({ error: 'Gönderilen veri çok büyük' });
  if (status && status < 500) return res.status(status).json({ error: err.message });
  console.error(err);
  res.status(500).json({ error: 'Sunucu hatası' });
});

const useHttps = process.argv.includes('--https') || process.env.HTTPS === '1';
let server;
if (useHttps) {
  // Telefonla yerel ağda test için kendinden imzalı sertifika (kamera/konum/bildirim HTTPS ister)
  const certFile = path.join(DATA_DIR, 'dev-cert.json');
  let pems;
  if (fs.existsSync(certFile)) pems = JSON.parse(fs.readFileSync(certFile, 'utf8'));
  else {
    const { default: selfsigned } = await import('selfsigned');
    pems = selfsigned.generate([{ name: 'commonName', value: 'havacilik.local' }], { days: 825, keySize: 2048, algorithm: 'sha256' });
    fs.writeFileSync(certFile, JSON.stringify(pems));
  }
  const tlsServer = https.createServer({ key: pems.private, cert: pems.cert }, app);
  // Aynı portta düz http:// ile gelenleri https:// adresine yönlendir.
  // (Android Chrome IP adreslerini kendiliğinden https'e çevirmez; yönlendirme olmazsa "Bu siteye ulaşılamıyor" der.)
  const redirect = http.createServer((req, res) => {
    const host = req.headers.host || `localhost:${PORT}`;
    res.writeHead(301, { Location: `https://${host}${req.url}`, 'Cache-Control': 'no-cache' });
    res.end();
  });
  server = net.createServer((socket) => {
    socket.on('error', () => {});
    // Bağlanıp hiçbir şey göndermeyenler sunucuda birikmesin
    const idle = setTimeout(() => socket.destroy(), 10_000);
    socket.once('close', () => clearTimeout(idle));
    socket.once('data', (buf) => {
      clearTimeout(idle);
      socket.pause();
      socket.unshift(buf);
      // TLS el sıkışması 0x16 baytıyla başlar
      (buf[0] === 0x16 ? tlsServer : redirect).emit('connection', socket);
      process.nextTick(() => socket.resume());
    });
  });
} else {
  server = http.createServer(app);
}

scheduleClassPromotion();

server.listen(PORT, () => {
  const proto = useHttps ? 'https' : 'http';
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  console.log(`\n✈  ERÜ Havacılık Fakültesi çalışıyor: ${proto}://localhost:${PORT}`);
  for (const ip of ips) console.log(`   Yerel ağ: ${proto}://${ip}:${PORT}`);
  if (!fs.existsSync(CLIENT_DIST)) console.log('   (İstemci derlenmemiş; geliştirme için http://localhost:5173 kullanın)');
  console.log('');
});
