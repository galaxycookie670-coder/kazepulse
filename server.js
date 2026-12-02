const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const ROOT_DIR = __dirname;
const DATA_FILE = path.join(ROOT_DIR, 'data.json');

const MAIN_SERVER_STREAM =
  'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';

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
  updatedAt: new Date().toISOString()
};

app.use(cors());
app.use(express.json({ limit: '5mb' }));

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
      return structuredClone(DEFAULT_STORE);
    }
    const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
    return {
      catalog: Array.isArray(parsed?.catalog) ? parsed.catalog : structuredClone(DEFAULT_STORE.catalog),
      requests: Array.isArray(parsed?.requests) ? parsed.requests : [],
      updatedAt: parsed?.updatedAt || new Date().toISOString()
    };
  } catch (err) {
    console.error('Failed reading data.json:', err);
    return structuredClone(DEFAULT_STORE);
  }
}

function writeStore(store) {
  store.updatedAt = new Date().toISOString();
  fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf8');
}

app.get('/', (req, res) => {
  const htmlPath = findHtmlEntry();
  if (!htmlPath) {
    return res.status(404).send('קובץ ה-HTML לא נמצא בתיקיית kaze_pulse');
  }
  res.sendFile(htmlPath);
});

app.get('/api/state', (req, res) => {
  res.json(readStore());
});

// סנכרון מלא של קטלוג ובקשות (מיזוג בקשות כדי שלא יימחקו בקשות חדשות)
app.put('/api/state', (req, res) => {
  const incomingCatalog = Array.isArray(req.body?.catalog) ? req.body.catalog : null;
  const incomingRequests = Array.isArray(req.body?.requests) ? req.body.requests : null;

  const current = readStore();
  const nextCatalog = incomingCatalog && incomingCatalog.length > 0 ? incomingCatalog : current.catalog;

  let nextRequests = current.requests;
  if (incomingRequests) {
    const mapById = new Map();
    for (const r of incomingRequests) {
      if (r && r.id) mapById.set(r.id, r);
    }
    for (const r of current.requests) {
      if (r && r.id && !mapById.has(r.id)) {
        mapById.set(r.id, r);
      }
    }
    nextRequests = Array.from(mapById.values()).slice(0, 50);
  }

  const nextStore = {
    catalog: nextCatalog,
    requests: nextRequests,
    updatedAt: new Date().toISOString()
  };
  writeStore(nextStore);
  res.json({ ok: true, ...nextStore });
});

// שליחת בקשת פרק חדשה מכל דפדפן
app.post('/api/requests', (req, res) => {
  const body = req.body || {};
  const seriesTitle = String(body.seriesTitle || body.newSeries?.title || '').trim();
  const videoUrl = String(body.episode?.videoUrl || '').trim();

  if (!seriesTitle && !body.targetSeriesId) {
    return res.status(400).json({ error: 'חסרים פרטי סדרה' });
  }
  if (!videoUrl || videoUrl.startsWith('blob:')) {
    return res.status(400).json({ error: 'יש להזין קישור וידאו תקין (לא קישור blob מקומי)' });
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
      videoFileName: '',
      subtitles: Array.isArray(body.episode?.subtitles) ? body.episode.subtitles.slice(0, 600) : [],
      subtitlesEn: Array.isArray(body.episode?.subtitlesEn) ? body.episode.subtitlesEn.slice(0, 600) : []
    },
    createdAt: new Date().toISOString()
  };

  store.requests = [requestItem, ...store.requests.filter(r => r.id !== requestItem.id)].slice(0, 50);
  writeStore(store);

  res.status(201).json({ ok: true, request: requestItem, state: store });
});

// פרסום ישיר של פרק / סדרה לשרת
app.post('/api/episodes', (req, res) => {
  const { targetSeriesId, newSeries, episode } = req.body || {};
  const epNum = Number(episode?.number) || 1;
  const videoUrl = String(episode?.videoUrl || '').trim();

  if (!videoUrl || videoUrl.startsWith('blob:')) {
    return res.status(400).json({ error: 'יש לספק קישור וידאו ציבורי תקין' });
  }

  const store = readStore();
  const cleanEp = {
    number: epNum,
    title: String(episode?.title || `פרק ${epNum}`).trim(),
    videoUrl,
    subtitles: Array.isArray(episode?.subtitles) ? episode.subtitles.slice(0, 600) : [],
    subtitlesEn: Array.isArray(episode?.subtitlesEn) ? episode.subtitlesEn.slice(0, 600) : []
  };

  if (targetSeriesId && targetSeriesId !== 'new') {
    const existing = store.catalog.find(s => s.id === targetSeriesId);
    if (existing) {
      existing.episodes = Array.isArray(existing.episodes)
        ? existing.episodes.filter(e => Number(e.number) !== epNum)
        : [];
      existing.episodes.push(cleanEp);
      existing.episodes.sort((a, b) => Number(a.number) - Number(b.number));
    }
  } else {
    const title = String(newSeries?.title || 'סדרה חדשה').trim();
    const genre = String(newSeries?.genre || 'אקשן').trim();
    const cover =
      String(newSeries?.cover || '').trim() ||
      `https://placehold.co/400x600/111522/06b6d4?text=${encodeURIComponent(title)}`;

    store.catalog.unshift({
      id: `series_${Date.now()}`,
      title,
      genre,
      cover,
      description: `סדרה בשרת KazePulse • ${title}`,
      episodes: [cleanEp]
    });
  }

  writeStore(store);
  res.status(201).json({ ok: true, state: store });
});

app.listen(PORT, () => {
  console.log(`KazePulse server is running on http://localhost:${PORT}`);
});