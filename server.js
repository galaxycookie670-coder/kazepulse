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
    users: [],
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
            users: Array.isArray(parsed?.users) ? parsed.users : [],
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
    const store = readStore();
    res.json({
        catalog: store.catalog,
        requests: store.requests,
        updatedAt: store.updatedAt
    });
});

app.post('/api/auth/login', (req, res) => {
    const mode = String(req.body?.mode || 'login').trim();
    const username = String(req.body?.username || '').trim();
    const email = String(req.body?.email || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    const avatar = String(req.body?.avatar || '').trim();

    if (!username || !password) {
        return res.status(400).json({ error: 'חובה להזין שם משתמש וסיסמה.' });
    }

    const store = readStore();
    const existingUser = store.users.find(
        u =>
            String(u.username || '').trim() === username ||
            (email && String(u.email || '').trim().toLowerCase() === email)
    );

    if (mode === 'register') {
        if (existingUser) {
            return res.status(409).json({ error: 'שם המשתמש או האימייל כבר קיימים במערכת. עבר למצב התחברות.' });
        }
        if (!email) {
            return res.status(400).json({ error: 'בהרשמה חדשה חובה להזין אימייל.' });
        }
        const newUser = {
            username,
            email,
            password,
            avatar,
            createdAt: new Date().toISOString()
        };
        store.users.push(newUser);
        writeStore(store);
        return res.status(201).json({
            ok: true,
            user: {
                username: newUser.username,
                email: newUser.email,
                avatar: newUser.avatar,
                isAdmin: ADMIN_EMAILS.includes(newUser.email)
            }
        });
    }

    if (!existingUser) {
        return res.status(401).json({ error: 'שם המשתמש לא נמצא במערכת. אם אין לך חשבון, לחץ על "הרשמה חדשה".' });
    }

    const exactUsernameMatch = String(existingUser.username || '').trim() === username;
    const exactPasswordMatch = String(existingUser.password || '') === password;
    const exactEmailMatch = !email || String(existingUser.email || '').trim().toLowerCase() === email;

    if (!exactUsernameMatch || !exactPasswordMatch || !exactEmailMatch) {
        return res.status(401).json({ error: 'שם המשתמש או הסיסמה אינם תואמים בדיוק.' });
    }

    if (avatar && avatar !== existingUser.avatar) {
        existingUser.avatar = avatar;
        writeStore(store);
    }

    const userEmail = String(existingUser.email || email || '').trim().toLowerCase();
    return res.json({
        ok: true,
        user: {
            username: existingUser.username,
            email: userEmail,
            avatar: existingUser.avatar || '',
            isAdmin: ADMIN_EMAILS.includes(userEmail)
        }
    });
});

app.put('/api/state', (req, res) => {
    const incomingCatalog = Array.isArray(req.body?.catalog) ? req.body.catalog : null;
    const incomingRequests = Array.isArray(req.body?.requests) ? req.body.requests : null;

    const current = readStore();
    const nextCatalog = incomingCatalog && incomingCatalog.length > 0 ? incomingCatalog : current.catalog;
    const nextRequests = incomingRequests !== null ? incomingRequests.slice(0, 50) : current.requests;

    const nextStore = {
        catalog: nextCatalog,
        requests: nextRequests,
        users: current.users,
        updatedAt: new Date().toISOString()
    };
    writeStore(nextStore);
    res.json({ ok: true, catalog: nextStore.catalog, requests: nextStore.requests, updatedAt: nextStore.updatedAt });
});

app.delete('/api/requests/:id', (req, res) => {
    const reqId = String(req.params.id || '').trim();
    const store = readStore();
    store.requests = store.requests.filter(r => r && r.id !== reqId);
    writeStore(store);
    res.json({ ok: true, state: { catalog: store.catalog, requests: store.requests, updatedAt: store.updatedAt } });
});

app.post('/api/requests', (req, res) => {
    const body = req.body || {};
    const seriesTitle = String(body.seriesTitle || body.newSeries?.title || '').trim();
    const videoUrl = String(body.episode?.videoUrl || '').trim();
    const requestScope = body.requestScope === 'full_series' ? 'full_series' : 'single_episode';
    const userNote = String(body.note || '').trim();

    if (!seriesTitle && !body.targetSeriesId) {
        return res.status(400).json({ error: 'חסרים פרטי סדרה' });
    }
    if (videoUrl.startsWith('blob:')) {
        return res.status(400).json({ error: 'כתובת וידאו זמנית אינה נתמכת' });
    }

    const store = readStore();
    const requestItem = {
        id: body.id || `req_${Date.now()}_${Math.floor(Math.random() * 1000)}`,
        requester: String(body.requester || 'צופה').trim(),
        requestScope,
        note: userNote,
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

    res.status(201).json({
        ok: true,
        request: requestItem,
        state: { catalog: store.catalog, requests: store.requests, updatedAt: store.updatedAt }
    });
});

app.put('/api/state', (req, res) => {
    const incomingCatalog = Array.isArray(req.body?.catalog) ? req.body.catalog : null;
    const incomingRequests = Array.isArray(req.body?.requests) ? req.body.requests : null;

    const current = readStore();
    const nextCatalog = incomingCatalog && incomingCatalog.length > 0 ? incomingCatalog : current.catalog;
    const nextRequests = incomingRequests !== null ? incomingRequests.slice(0, 50) : current.requests;

    const nextStore = {
        catalog: nextCatalog,
        requests: nextRequests,
        updatedAt: new Date().toISOString()
    };
    writeStore(nextStore);
    res.json({ ok: true, ...nextStore });
});

app.delete('/api/requests/:id', (req, res) => {
    const reqId = String(req.params.id || '').trim();
    const store = readStore();
    store.requests = store.requests.filter(r => r && r.id !== reqId);
    writeStore(store);
    res.json({ ok: true, state: store });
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
