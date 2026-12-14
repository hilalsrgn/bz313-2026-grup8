import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import http from 'node:http';
import https from 'node:https';
import { PORT, CLIENT_DIST, DATA_DIR } from './config.js';
import './db.js';
import { requireAuth } from './auth.js';
import authRoutes from './routes/auth.js';
import courseRoutes from './routes/courses.js';
import taskRoutes from './routes/tasks.js';
import attendanceRoutes from './routes/attendance.js';
import commsRoutes from './routes/comms.js';
import reportRoutes from './routes/reports.js';
import miscRoutes from './routes/misc.js';
import adminRoutes from './routes/admin.js';

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY) app.set('trust proxy', 1); // nginx/cloudflare arkasında çalışırken

app.use(express.json({ limit: '10mb' }));
app.use(cookieParser());

app.use('/api/auth', authRoutes);
app.use('/api', requireAuth, courseRoutes, taskRoutes, attendanceRoutes, commsRoutes, reportRoutes, miscRoutes, adminRoutes);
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
  server = https.createServer({ key: pems.private, cert: pems.cert }, app);
} else {
  server = http.createServer(app);
}

server.listen(PORT, () => {
  const proto = useHttps ? 'https' : 'http';
  const ips = Object.values(os.networkInterfaces())
    .flat()
    .filter((i) => i && i.family === 'IPv4' && !i.internal)
    .map((i) => i.address);
  console.log(`\n✈  ERÜ Havacılık Fakültesi Mobil Uygulaması çalışıyor: ${proto}://localhost:${PORT}`);
  for (const ip of ips) console.log(`   Yerel ağ: ${proto}://${ip}:${PORT}`);
  if (!fs.existsSync(CLIENT_DIST)) console.log('   (İstemci derlenmemiş; geliştirme için http://localhost:5173 kullanın)');
  console.log('');
});
