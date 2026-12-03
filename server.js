const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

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
        },
        {
            id: 'frieren',
            title: 'פרירן: מעבר לסוף המסע',
            genre: 'פנטזיה',
            cover: 'https://cdn.myanimelist.net/images/anime/1015/138006l.jpg',
            description: 'מסע פנטזיה רגשי ושקט של אלפית המגלה מחדש את משמעות הזמן והחברות.',
            episodes: [
                { number: 1, title: 'סוף ההרפתקה', videoUrl: MAIN_SERVER_STREAM, subtitles: [], subtitlesEn: [] }
            ]
        },
        {
            id: 'rezero',
            title: 'Re:ZERO',
            genre: 'איסקאי',
            cover: 'https://cdn.myanimelist.net/images/anime/1522/128039l.jpg',
            description: 'נאטסוקי סובארו מזומן לעולם פנטזיה ומגלה כוח שמחזיר אותו לאחור לאחר המוות.',
            episodes: [
                { number: 1, title: 'הסוף של ההתחלה והתחלה של הסוף', videoUrl: MAIN_SERVER_STREAM, subtitles: [], subtitlesEn: [] }
            ]
        },
        {
            id: 'vinland-saga',
            title: 'סאגת וינלנד',
            genre: 'דרמה',
            cover: 'https://cdn.myanimelist.net/images/anime/1500/103005l.jpg',
            description: 'דרמה היסטורית עמוקה על נקמה, חירות וחיפוש אחר שלום בעולם אלים.',
            episodes: [
                { number: 1, title: 'במקום אחר', videoUrl: MAIN_SERVER_STREAM, subtitles: [], subtitlesEn: [] }
            ]
        }
    ],
    requests: [],
    updatedAt: new Date().toISOString()
};

app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

function findHtmlEntry() {
    const preferred = [
        'kazepulse.html',
        'kazepulse_anime_platform.html',
        'kazepulse_2.html',
        'index.html'
    ];
    for (const name of preferred) {
        const full = path.join(ROOT_DIR, name);
        if (fs.existsSync(full)) return full;
    }
    try {
        const files = fs.readdirSync(ROOT_DIR);
        const anyHtml = files.find(
            f => f.toLowerCase().endsWith('.html') && !f.toLowerCase().startsWith('google')
        );
        if (anyHtml) return path.join(ROOT_DIR, anyHtml);
    } catch (err) {
        // התעלמות משגיאת קריאת תיקייה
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
            updatedAt: parsed?.updatedAt || new Date().toISOString()
        };
    } catch (err) {
        console.error('Error reading data.json:', err);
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
        const existingFiles = fs.readdirSync(ROOT_DIR).join(', ');
        return res.status(404).send(`קובץ ה-HTML לא נמצא. הקבצים הקיימים בשרת כרגע: ${existingFiles}`);
    }
    res.sendFile(htmlPath);
});

app.get('/health', (req, res) => {
    res.status(200).json({ ok: true });
});

app.post('/api/upload', (req, res) => {
    const rawName = String(req.headers['x-file-name'] || 'upload.bin');
    const decodedName = decodeURIComponent(rawName);
    const ext = path.extname(decodedName).replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
    const safeFileName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
    const destPath = path.join(UPLOADS_DIR, safeFileName);

    const writeStream = fs.createWriteStream(destPath);
    req.pipe(writeStream);

    writeStream.on('finish', () => {
        res.status(201).json({
            ok: true,
            url: `/uploads/${safeFileName}`,
            fileName: decodedName
        });
    });

    writeStream.on('error', (err) => {
        console.error('Upload error:', err);
        res.status(500).json({ error: 'שגיאה בשמירת הקובץ בשרת' });
    });
});

app.get('/api/state', (req, res) => {
    res.json(readStore());
});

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

app.post('/api/requests', (req, res) => {
    const body = req.body || {};
    const seriesTitle = String(body.seriesTitle || body.newSeries?.title || '').trim();
    const videoUrl = String(body.episode?.videoUrl || '').trim();

    if (!seriesTitle && !body.targetSeriesId) {
        return res.status(400).json({ error: 'חסרים פרטי סדרה' });
    }
    if (!videoUrl || videoUrl.startsWith('blob:')) {
        return res.status(400).json({ error: 'חסר קישור וידאו תקין' });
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
            videoMediaId: body.episode?.videoMediaId || '',
            videoFileName: body.episode?.videoFileName || '',
            subtitles: Array.isArray(body.episode?.subtitles) ? body.episode.subtitles.slice(0, 600) : [],
            subtitlesEn: Array.isArray(body.episode?.subtitlesEn) ? body.episode.subtitlesEn.slice(0, 600) : []
        },
        createdAt: new Date().toISOString()
    };

    store.requests = [requestItem, ...store.requests.filter(r => r.id !== requestItem.id)].slice(0, 50);
    writeStore(store);

    res.status(201).json({ ok: true, request: requestItem, state: store });
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`KazePulse server is running on port ${PORT}`);
});