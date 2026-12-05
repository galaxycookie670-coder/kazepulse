const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const ROOT_DIR = __dirname;
const DATA_DIR = process.env.DATA_DIR ? path.resolve(process.env.DATA_DIR) : ROOT_DIR;
const UPLOADS_DIR = process.env.UPLOADS_DIR ? path.resolve(process.env.UPLOADS_DIR) : path.join(DATA_DIR, 'uploads');
const DATA_FILE = path.join(DATA_DIR, 'data.json');
const CATALOG_SNAPSHOT_FILE = path.join(DATA_DIR, 'catalog_snapshot.json');

const MAIN_SERVER_STREAM = 'https://commondatastorage.googleapis.com/gtv-videos-bucket/sample/ForBiggerBlazes.mp4';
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
    views: {
        seriesViews: {},
        episodeViews: {}
    },
    updatedAt: new Date().toISOString()
};

function findHtmlEntry() {
    const candidates = [
        path.join(ROOT_DIR, 'kazepulse_anime_platform.html'),
        path.join(ROOT_DIR, 'kazepulse.html'),
        path.join(ROOT_DIR, 'index.html')
    ];
    for (const candidate of candidates) {
        try {
            if (fs.existsSync(candidate)) {
                return candidate;
            }
        } catch (err) {
            // המשך למועמד הבא
        }
    }
    return null;
}

app.use(cors());
app.use(express.json({ limit: '25mb' }));
app.use('/uploads', express.static(UPLOADS_DIR));

try {
    if (!fs.existsSync(DATA_DIR)) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(UPLOADS_DIR)) {
        fs.mkdirSync(UPLOADS_DIR, { recursive: true });
    }
} catch (err) {
    console.error('Failed to ensure data/uploads directory:', err);
}
function normalizeCatalogSeriesList(rawList) {
    const list = Array.isArray(rawList) ? rawList : [];
    return list.map((s, sIdx) => {
        const rawEps = Array.isArray(s?.episodes) ? s.episodes : [];
        const episodes = rawEps.map((ep, eIdx) => ({
            ...ep,
            number: Number(ep?.number) > 0 ? Number(ep.number) : eIdx + 1,
            title: String(ep?.title || '').trim(),
            videoUrl: String(ep?.videoUrl || MAIN_SERVER_STREAM).trim() || MAIN_SERVER_STREAM,
            subtitles: Array.isArray(ep?.subtitles) ? ep.subtitles : [],
            subtitlesEn: Array.isArray(ep?.subtitlesEn) ? ep.subtitlesEn : []
        }));
        return {
            ...s,
            id: String(s?.id || `series_${sIdx + 1}`).trim(),
            title: String(s?.title || `סדרה ${sIdx + 1}`).trim(),
            genre: String(s?.genre || 'אקשן').trim(),
            description: String(s?.description || '').trim(),
            episodes
        };
    });
}

function mergeTwoCatalogLists(baseCatalog, overlayCatalog) {
    const byId = new Map();
    const byTitle = new Map();

    for (const s of normalizeCatalogSeriesList(baseCatalog)) {
        if (!s) continue;
        byId.set(s.id, s);
        if (s.title) byTitle.set(s.title.toLowerCase(), s);
    }

    for (const inc of normalizeCatalogSeriesList(overlayCatalog)) {
        if (!inc) continue;
        const incId = String(inc.id || '').trim();
        const incTitleKey = String(inc.title || '').trim().toLowerCase();
        const prev = (incId && byId.get(incId)) || (incTitleKey && byTitle.get(incTitleKey)) || null;

        const epByNum = new Map();
        for (const pEp of (prev?.episodes || [])) {
            if (pEp) epByNum.set(Number(pEp.number) || 1, pEp);
        }
        for (const nEp of (inc.episodes || [])) {
            if (!nEp) continue;
            const num = Number(nEp.number) || 1;
            const oldEp = epByNum.get(num);
            const incUrl = String(nEp.videoUrl || '').trim();
            const oldUrl = String(oldEp?.videoUrl || '').trim();
            const hasRealNewUrl = Boolean(incUrl && incUrl !== MAIN_SERVER_STREAM && !incUrl.startsWith('blob:') && !incUrl.startsWith('data:'));
            const hasRealOldUrl = Boolean(oldUrl && oldUrl !== MAIN_SERVER_STREAM && !oldUrl.startsWith('blob:') && !oldUrl.startsWith('data:'));

            epByNum.set(num, {
                ...(oldEp || {}),
                ...nEp,
                number: num,
                title: String(nEp.title || oldEp?.title || '').trim(),
                videoUrl: hasRealNewUrl ? incUrl : (hasRealOldUrl ? oldUrl : (incUrl && !incUrl.startsWith('blob:') ? incUrl : MAIN_SERVER_STREAM)),
                subtitles: Array.isArray(nEp.subtitles) && nEp.subtitles.length > 0 ? nEp.subtitles : (oldEp?.subtitles || []),
                subtitlesEn: Array.isArray(nEp.subtitlesEn) && nEp.subtitlesEn.length > 0 ? nEp.subtitlesEn : (oldEp?.subtitlesEn || [])
            });
        }

        const mergedEpisodes = Array.from(epByNum.values()).sort((a, b) => (Number(a.number) || 1) - (Number(b.number) || 1));
        const mergedSeries = {
            ...(prev || {}),
            ...inc,
            id: prev?.id || incId || `series_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            title: String(inc.title || prev?.title || '').trim(),
            genre: String(inc.genre || prev?.genre || 'אקשן').trim(),
            description: String(inc.description || prev?.description || '').trim(),
            cover: inc.cover || prev?.cover || '',
            episodes: mergedEpisodes.length > 0 ? mergedEpisodes : (prev?.episodes || []),
            createdAt: prev?.createdAt || inc.createdAt || new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };

        byId.set(mergedSeries.id, mergedSeries);
        if (mergedSeries.title) {
            byTitle.set(mergedSeries.title.toLowerCase(), mergedSeries);
        }
    }

    return Array.from(byId.values());
}

function readSnapshotCatalog() {
    try {
        if (!fs.existsSync(CATALOG_SNAPSHOT_FILE)) return [];
        const parsed = JSON.parse(fs.readFileSync(CATALOG_SNAPSHOT_FILE, 'utf8'));
        return Array.isArray(parsed?.catalog) ? parsed.catalog : [];
    } catch (err) {
        return [];
    }
}

function writeSnapshotCatalog(catalogList) {
    try {
        const payload = JSON.stringify({
            catalog: normalizeCatalogSeriesList(catalogList),
            updatedAt: new Date().toISOString()
        }, null, 2);
        const tempSnapshot = `${CATALOG_SNAPSHOT_FILE}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tempSnapshot, payload, 'utf8');
        fs.renameSync(tempSnapshot, CATALOG_SNAPSHOT_FILE);
    } catch (err) {
        try {
            fs.writeFileSync(CATALOG_SNAPSHOT_FILE, JSON.stringify({
                catalog: normalizeCatalogSeriesList(catalogList),
                updatedAt: new Date().toISOString()
            }, null, 2), 'utf8');
        } catch (fallbackErr) {
            console.error('Failed writing catalog snapshot:', fallbackErr);
        }
    }
}

function readStore() {
    try {
        const snapshotCatalog = readSnapshotCatalog();
        if (!fs.existsSync(DATA_FILE)) {
            const initialCatalog = mergeTwoCatalogLists(DEFAULT_STORE.catalog, snapshotCatalog);
            const initialStore = {
                ...DEFAULT_STORE,
                catalog: initialCatalog,
                updatedAt: new Date().toISOString()
            };
            fs.writeFileSync(DATA_FILE, JSON.stringify(initialStore, null, 2), 'utf8');
            return JSON.parse(JSON.stringify(initialStore));
        }
        const parsed = JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
        const rawCatalog = Array.isArray(parsed?.catalog) && parsed.catalog.length > 0
            ? parsed.catalog
            : JSON.parse(JSON.stringify(DEFAULT_STORE.catalog));
        const normalizedCatalog = mergeTwoCatalogLists(rawCatalog, snapshotCatalog);

        return {
            catalog: normalizedCatalog,
            requests: Array.isArray(parsed?.requests) ? parsed.requests : [],
            users: Array.isArray(parsed?.users) ? parsed.users : [],
            views: parsed?.views && typeof parsed.views === 'object'
                ? {
                    seriesViews: parsed.views.seriesViews && typeof parsed.views.seriesViews === 'object' ? parsed.views.seriesViews : {},
                    episodeViews: parsed.views.episodeViews && typeof parsed.views.episodeViews === 'object' ? parsed.views.episodeViews : {}
                }
                : { seriesViews: {}, episodeViews: {} },
            updatedAt: parsed?.updatedAt || new Date().toISOString()
        };
    } catch (err) {
        console.error('Error reading data.json:', err);
        const fallbackCatalog = mergeTwoCatalogLists(DEFAULT_STORE.catalog, readSnapshotCatalog());
        return {
            ...JSON.parse(JSON.stringify(DEFAULT_STORE)),
            catalog: fallbackCatalog
        };
    }
}

function writeStore(store) {
    try {
        const currentOnDisk = fs.existsSync(DATA_FILE)
            ? JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'))
            : null;
        const diskCatalog = Array.isArray(currentOnDisk?.catalog) ? currentOnDisk.catalog : DEFAULT_STORE.catalog;
        const snapshotCatalog = readSnapshotCatalog();
        const baselineCatalog = mergeTwoCatalogLists(diskCatalog, snapshotCatalog);
        const incomingCatalogList = Array.isArray(store?.catalog) && store.catalog.length > 0
            ? store.catalog
            : baselineCatalog;
        const safeCatalog = mergeTwoCatalogLists(baselineCatalog, incomingCatalogList);
        const safeRequests = Array.isArray(store?.requests)
            ? store.requests
            : (Array.isArray(currentOnDisk?.requests) ? currentOnDisk.requests : []);
        const safeUsers = Array.isArray(store?.users) && store.users.length > 0
            ? store.users
            : (Array.isArray(currentOnDisk?.users) ? currentOnDisk.users : []);
        const safeViews = store?.views && typeof store.views === 'object'
            ? store.views
            : (currentOnDisk?.views || { seriesViews: {}, episodeViews: {} });

        const nextData = {
            catalog: safeCatalog,
            requests: safeRequests,
            users: safeUsers,
            views: safeViews,
            updatedAt: new Date().toISOString()
        };
        const serialized = JSON.stringify(nextData, null, 2);
        const tempFile = `${DATA_FILE}.${process.pid}.${Date.now()}.tmp`;
        fs.writeFileSync(tempFile, serialized, 'utf8');
        fs.renameSync(tempFile, DATA_FILE);
        writeSnapshotCatalog(safeCatalog);
    } catch (err) {
        console.error('Error writing data.json:', err);
        try {
            fs.writeFileSync(DATA_FILE, JSON.stringify(store, null, 2), 'utf8');
            if (Array.isArray(store?.catalog)) {
                writeSnapshotCatalog(store.catalog);
            }
        } catch (fallbackErr) {
            console.error('Fallback writeStore also failed:', fallbackErr);
        }
    }
}

function isDefaultSeedSeries(series) {
    if (!series) return false;
    return DEFAULT_STORE.catalog.some(
        def =>
            String(def.id).trim() === String(series.id || '').trim() ||
            String(def.title).trim().toLowerCase() === String(series.title || '').trim().toLowerCase()
    );
}

function buildCatalogAnalytics(store) {
    const catalogList = Array.isArray(store?.catalog) ? store.catalog : [];
    const epViewsMap = store?.views?.episodeViews && typeof store.views.episodeViews === 'object'
        ? store.views.episodeViews
        : {};

    const newlyAddedSeries = catalogList
        .filter(s => !isDefaultSeedSeries(s))
        .map(s => ({
            id: s.id,
            title: s.title,
            genre: s.genre || 'אקשן',
            cover: s.cover || '',
            episodesCount: Array.isArray(s.episodes) ? s.episodes.length : 0,
            addedAt: s.createdAt || s.updatedAt || store.updatedAt || null
        }));

    const allEpisodesRanked = [];
    for (const series of catalogList) {
        const eps = Array.isArray(series.episodes) ? series.episodes : [];
        eps.forEach((ep, idx) => {
            const epNum = Number(ep?.number) || idx + 1;
            const key = `${series.id}:${epNum}`;
            const views = Number(epViewsMap[key]) || 0;
            allEpisodesRanked.push({
                key,
                seriesId: series.id,
                seriesTitle: series.title,
                genre: series.genre || 'אקשן',
                episodeIndex: idx,
                episodeNumber: epNum,
                episodeTitle: ep.title || `פרק ${epNum}`,
                views
            });
        });
    }

    allEpisodesRanked.sort((a, b) => b.views - a.views);

    return {
        newlyAddedSeries,
        newlyAddedCount: newlyAddedSeries.length,
        mostWatchedEpisodes: allEpisodesRanked.slice(0, 10),
        allEpisodesRanked
    };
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
    let decodedName = rawName;
    try {
        decodedName = decodeURIComponent(rawName);
    } catch (err) {
        decodedName = rawName;
    }
    const ext = path.extname(decodedName).replace(/[^a-zA-Z0-9.]/g, '') || '.bin';
    const safeFileName = `${Date.now()}_${Math.random().toString(36).slice(2, 8)}${ext}`;
    const destPath = path.join(UPLOADS_DIR, safeFileName);

    const writeStream = fs.createWriteStream(destPath);
    let responded = false;

    const cleanupPartialFile = () => {
        try {
            if (fs.existsSync(destPath)) {
                fs.unlinkSync(destPath);
            }
        } catch (unlinkErr) {
            // התעלמות משגיאת ניקוי קובץ חלקי
        }
    };

    req.on('aborted', () => {
        writeStream.destroy();
        cleanupPartialFile();
        if (!responded && !res.headersSent) {
            responded = true;
            res.status(499).json({ error: 'העלאת הקובץ בוטלה' });
        }
    });

    req.on('error', (err) => {
        console.error('Upload request stream error:', err);
        writeStream.destroy();
        cleanupPartialFile();
        if (!responded && !res.headersSent) {
            responded = true;
            res.status(500).json({ error: 'שגיאה בקריאת קובץ ההעלאה' });
        }
    });

    req.pipe(writeStream);

    writeStream.on('finish', () => {
        if (!responded && !res.headersSent) {
            responded = true;
            res.status(201).json({
                ok: true,
                url: `/uploads/${safeFileName}`,
                fileName: decodedName
            });
        }
    });

    writeStream.on('error', (err) => {
        console.error('Upload write stream error:', err);
        cleanupPartialFile();
        if (!responded && !res.headersSent) {
            responded = true;
            res.status(500).json({ error: 'שגיאה בשמירת הקובץ בשרת' });
        }
    });
});

app.get('/api/state', (req, res) => {
    const store = readStore();
    const analytics = buildCatalogAnalytics(store);
    res.json({
        catalog: store.catalog,
        requests: store.requests,
        views: store.views,
        newlyAddedSeries: analytics.newlyAddedSeries,
        mostWatchedEpisodes: analytics.mostWatchedEpisodes,
        updatedAt: store.updatedAt
    });
});

app.get('/api/analytics', (req, res) => {
    const store = readStore();
    const analytics = buildCatalogAnalytics(store);
    res.json({
        ok: true,
        ...analytics,
        views: store.views,
        updatedAt: store.updatedAt
    });
});

app.post('/api/views', (req, res) => {
    const seriesId = String(req.body?.seriesId || '').trim();
    const episodeNumber = Math.max(1, Number(req.body?.episodeNumber) || 1);

    if (!seriesId) {
        return res.status(400).json({ error: 'חסר מזהה סדרה (seriesId)' });
    }

    const store = readStore();
    const matchedSeries = store.catalog.find(
        s => String(s.id).trim() === seriesId || String(s.title).trim() === seriesId
    );
    const canonicalSeriesId = matchedSeries ? matchedSeries.id : seriesId;
    const epKey = `${canonicalSeriesId}:${episodeNumber}`;

    store.views.seriesViews[canonicalSeriesId] = (Number(store.views.seriesViews[canonicalSeriesId]) || 0) + 1;
    store.views.episodeViews[epKey] = (Number(store.views.episodeViews[epKey]) || 0) + 1;

    writeStore(store);
    const analytics = buildCatalogAnalytics(store);

    res.json({
        ok: true,
        seriesId: canonicalSeriesId,
        episodeNumber,
        episodeViews: store.views.episodeViews[epKey],
        seriesViews: store.views.seriesViews[canonicalSeriesId],
        mostWatchedEpisodes: analytics.mostWatchedEpisodes,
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
    const incomingViews = req.body?.views && typeof req.body.views === 'object' ? req.body.views : null;

    const current = readStore();
    const nowIso = new Date().toISOString();
    const nextCatalog = incomingCatalog && incomingCatalog.length > 0
        ? mergeTwoCatalogLists(current.catalog, incomingCatalog)
        : current.catalog;
    const nextRequests = incomingRequests !== null ? incomingRequests.slice(0, 50) : current.requests;
    const nextViews = {
        seriesViews: { ...(current.views?.seriesViews || {}) },
        episodeViews: { ...(current.views?.episodeViews || {}) }
    };
    if (incomingViews?.seriesViews && typeof incomingViews.seriesViews === 'object') {
        for (const [k, v] of Object.entries(incomingViews.seriesViews)) {
            nextViews.seriesViews[k] = Math.max(Number(nextViews.seriesViews[k]) || 0, Number(v) || 0);
        }
    }
    if (incomingViews?.episodeViews && typeof incomingViews.episodeViews === 'object') {
        for (const [k, v] of Object.entries(incomingViews.episodeViews)) {
            nextViews.episodeViews[k] = Math.max(Number(nextViews.episodeViews[k]) || 0, Number(v) || 0);
        }
    }

    const nextStore = {
        catalog: nextCatalog,
        requests: nextRequests,
        users: current.users,
        views: nextViews,
        updatedAt: nowIso
    };
    writeStore(nextStore);
    const analytics = buildCatalogAnalytics(nextStore);
    res.json({
        ok: true,
        catalog: nextStore.catalog,
        requests: nextStore.requests,
        views: nextStore.views,
        newlyAddedSeries: analytics.newlyAddedSeries,
        mostWatchedEpisodes: analytics.mostWatchedEpisodes,
        updatedAt: nextStore.updatedAt
    });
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

app.use((err, req, res, next) => {
    if (err && err.type === 'entity.parse.failed') {
        return res.status(400).json({ error: 'מבנה JSON לא תקין בבקשה' });
    }
    if (err && err.type === 'entity.too.large') {
        return res.status(413).json({ error: 'הבקשה גדולה מדי עבור השרת' });
    }
    console.error('Unhandled Express error:', err);
    if (!res.headersSent) {
        res.status(500).json({ error: 'שגיאת שרת פנימית' });
    }
});

app.use('/api', (req, res) => {
    res.status(404).json({ error: 'נתיב ה-API לא נמצא' });
});

process.on('uncaughtException', (err) => {
    console.error('Uncaught exception in server.js:', err);
});

process.on('unhandledRejection', (reason) => {
    console.error('Unhandled promise rejection in server.js:', reason);
});

app.listen(PORT, '0.0.0.0', () => {
    console.log(`KazePulse server is running on port ${PORT}`);
});
