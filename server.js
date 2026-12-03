const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const multer = require('multer');

const app = express();
const PORT = process.env.PORT || 3000;

const ROOT_DIR = __dirname;
const DATA_FILE = path.join(ROOT_DIR, 'data.json');
const UPLOADS_DIR = path.join(ROOT_DIR, 'uploads');

if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

const MAIN_SERVER_STREAM =
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';

const ADMIN_EMAILS = [
  'galaxycookie670@gmail.com',
  'yinonkoren007@gmail.com'
];

const DEFAULT_STORE = {
  catalog: [
    {
      id: 'jujutsu-kaisen',
      title: "ג'וג'וטסו קאיסן",
      genre: 'אקשן',
      cover: 'https://cdn.myanimelist.net/images/anime/1171/109222l.jpg',
      description: 'סדרה אקשן ועל-טבעי על עולם הקללות והשליחים הנלחמים בהן.',
      episodes: [
        { number: 1, title: 'ריומן סוקונה', videoUrl: MAIN_SERVER_STREAM, subtitles: [], subtitlesEn: [] }
      ]
    }
  ],
  requests: [],
  users: [],
  updatedAt: new Date().toISOString()
};

const storage = multer.diskStorage({
  destination: (req, file, cb) => {
    cb(null, UPLOADS_DIR);
  },
  filename: (req, file, cb) => {
    const extFromName = path.extname(String(file.originalname || '')).toLowerCase();
    const safeExt = ['.mp4', '.mkv', '.webm', '.mov', '.avi'].includes(extFromName)
      ? extFromName
      : '.mp4';
    const storedName = `ep_${Date.now()}_${Math.floor(Math.random() * 10000)}${safeExt}`;
    cb(null, storedName);
  }
});

const upload = multer({
  storage,
  limits: {
    fileSize: 2 * 1024 * 1024 * 1024 // עד 2GB לקובץ וידאו
  }
});

app.use(cors());
app.use(express.json({ limit: '50mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

function findHtmlEntry() {
  const candidates = ['kazepulse_2.html', 'kazepulse.html', 'index.html'];
  for (const name of candidates) {
    const full = path.join(ROOT_DIR, name);
    if (fs.existsSync(full)) return full;
  }
  return null;
}

function readStore() {
  try {
    if (!fs.existsSync(DATA_FILE)) {
      fs.writeFileSync(DATA_FILE, JSON.stringify(DEFAULT_STORE, null, 2), 'utf8');
      return JSON.parse(JSON.stringify(DEFAULT_STORE));
    }
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return {
      catalog: Array.isArray(parsed?.catalog) ? parsed.catalog : JSON.parse(JSON.stringify(DEFAULT_STORE.catalog)),
      requests: Array.isArray(parsed?.requests) ? parsed.requests : [],
      users: Array.isArray(parsed?.users) ? parsed.users : [],
      updatedAt: parsed?.updatedAt || new Date().toISOString()
    };
  } catch (err) {
    console.error('Failed reading data.json:', err);
    return JSON.parse(JSON.stringify(DEFAULT_STORE));
  }
}

function writeStore(store) {
  store.updatedAt = new Date().toISOString();
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf8');
}

app.get('/', (req, res) => {
  const htmlPath = findHtmlEntry();
  if (!htmlPath) {
    return res.status(404).send('קובץ ה-HTML לא נמצא');
  }
  res.sendFile(htmlPath);
});

app.get('/api/state', (req, res) => {
  const store = readStore();
  const safeUsers = (store.users || []).map(u => ({
    username: u.username,
    email: u.email || '',
    avatar: u.avatar || '',
    emailVerified: Boolean(u.emailVerified),
    isAdmin: Boolean(u.isAdmin)
  }));
  res.json({ ...store, users: safeUsers });
});

// שמירת מצב מלא (ללא החזרה כפויה של בקשות שאושרו/נדחו)
app.put('/api/state', (req, res) => {
  const current = readStore();
  const hasCatalog = Array.isArray(req.body?.catalog);
  const hasRequests = Array.isArray(req.body?.requests);
  const hasUsers = Array.isArray(req.body?.users);

  const nextStore = {
    catalog: hasCatalog && req.body.catalog.length > 0 ? req.body.catalog : current.catalog,
    requests: hasRequests ? req.body.requests.slice(0, 100) : current.requests,
    users: hasUsers ? req.body.users : current.users,
    updatedAt: new Date().toISOString()
  };

  writeStore(nextStore);
  res.json({ ok: true, updatedAt: nextStore.updatedAt });
});

// יצירת בקשת פרק חדשה ישירות לשרת
app.post('/api/requests', (req, res) => {
  const body = req.body || {};
  const seriesTitle = String(body.seriesTitle || body.newSeries?.title || '').trim();
  const videoUrl = String(body.episode?.videoUrl || '').trim();

  if (!seriesTitle && !body.targetSeriesId) {
    return res.status(400).json({ error: 'חסרים פרטי סדרה' });
  }
  if (!videoUrl || videoUrl.startsWith('blob:')) {
    return res.status(400).json({ error: 'יש להזין קישור או קובץ וידאו תקין מהשרת' });
  }

  const store = readStore();
  const requestItem = {
    id: body.id || `req_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
    requester: String(body.requester || 'צופה').trim(),
    targetSeriesId: body.targetSeriesId || 'new',
    seriesTitle,
    newSeries: body.newSeries || null,
    episode: {
      number: Number(body.episode?.number) || 1,
      title: String(body.episode?.title || '').trim(),
      videoUrl,
      videoFileName: String(body.episode?.videoFileName || '').trim(),
      subtitles: Array.isArray(body.episode?.subtitles) ? body.episode.subtitles.slice(0, 600) : [],
      subtitlesEn: Array.isArray(body.episode?.subtitlesEn) ? body.episode.subtitlesEn.slice(0, 600) : []
    },
    createdAt: new Date().toISOString()
  };

  store.requests = [requestItem, ...store.requests.filter(r => r.id !== requestItem.id)].slice(0, 100);
  writeStore(store);

  res.status(201).json({ ok: true, request: requestItem });
});

// העלאת קובץ וידאו מהמחשב לתיקיית uploads (תומך ב-FormData וב-Base64)
app.post('/api/upload', upload.single('video'), (req, res) => {
  try {
    if (req.file) {
      return res.status(201).json({
        ok: true,
        videoUrl: `/uploads/${req.file.filename}`,
        fileName: req.file.filename
      });
    }

    const { fileName, base64Data } = req.body || {};
    if (!base64Data || typeof base64Data !== 'string') {
      return res.status(400).json({ error: 'לא התקבל קובץ וידאו' });
    }

    const base64Clean = base64Data.includes(',') ? base64Data.split(',')[1] : base64Data;
    const buffer = Buffer.from(base64Clean, 'base64');
    if (!buffer.length) {
      return res.status(400).json({ error: 'קובץ הווידאו ריק' });
    }

    const extFromName = path.extname(String(fileName || '')).toLowerCase();
    const safeExt = ['.mp4', '.mkv', '.webm', '.mov', '.avi'].includes(extFromName) ? extFromName : '.mp4';
    const storedName = `ep_${Date.now()}_${Math.floor(Math.random() * 10000)}${safeExt}`;
    const targetPath = path.join(UPLOADS_DIR, storedName);

    fs.writeFileSync(targetPath, buffer);
    res.status(201).json({
      ok: true,
      videoUrl: `/uploads/${storedName}`,
      fileName: storedName
    });
  } catch (err) {
    console.error('Upload error:', err);
    res.status(500).json({ error: 'שגיאה בשמירת קובץ הווידאו בשרת' });
  }
});

// שמירה / התחברות של משתמש עם שם משתמש וסיסמה ב-data.json
app.post('/api/auth', (req, res) => {
  const username = String(req.body?.username || '').trim();
  const password = String(req.body?.password || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();
  const avatar = String(req.body?.avatar || '').trim();
  const emailVerified = Boolean(req.body?.emailVerified);

  if (!username) {
    return res.status(400).json({ error: 'יש להזין שם משתמש' });
  }
  if (!password) {
    return res.status(400).json({ error: 'יש להזין סיסמה' });
  }

  const store = readStore();
  const existingIdx = store.users.findIndex(
    u => u.username.toLowerCase() === username.toLowerCase() || (email && u.email === email)
  );

  const isAdmin = ADMIN_EMAILS.includes(email);
  const userRecord = {
    username,
    password,
    email,
    avatar,
    emailVerified,
    isAdmin,
    updatedAt: new Date().toISOString()
  };

  if (existingIdx !== -1) {
    const existing = store.users[existingIdx];
    if (existing.password && existing.password !== password) {
      return res.status(401).json({ error: 'הסיסמה אינה תואמת למשתמש השמור' });
    }
    store.users[existingIdx] = {
      ...existing,
      ...userRecord,
      avatar: avatar || existing.avatar || '',
      email: email || existing.email || ''
    };
  } else {
    store.users.push(userRecord);
  }

  writeStore(store);
  const savedUser = store.users[existingIdx !== -1 ? existingIdx : store.users.length - 1];
  res.json({
    ok: true,
    user: {
      username: savedUser.username,
      email: savedUser.email || '',
      avatar: savedUser.avatar || '',
      emailVerified: Boolean(savedUser.emailVerified),
      isAdmin: Boolean(savedUser.isAdmin)
    }
  });
});

app.listen(PORT, () => {
  console.log(`KazePulse server is running on http://localhost:${PORT}`);
});