import { PageVisit } from './pageView.model';

// The pages that count their visits. A visit to any other path is turned away, so the counter
// cannot be filled with made-up pages.
export const COUNTED_PAGES = ['/earn-with-ai-video-editing'];

const VISIT_GAP = 30 * 60 * 1000; // back within 30 minutes: the same visit
const DAY = 24 * 60 * 60 * 1000;
const DHAKA = 6 * 60 * 60 * 1000; // Bangladesh is UTC+6 all year
const TZ = 'Asia/Dhaka';

const fail = (status: number, message: string) => Object.assign(new Error(message), { status });

// Link previews and robots that run scripts are not people
const BOT = /bot|crawl|spider|slurp|facebookexternalhit|facebot|preview|headless|lighthouse|pingdom|curl|wget|python|axios|node-fetch|go-http/i;

// An iPad asks for the computer version of pages, so its browser says "Macintosh"; only the touch screen
// the page reports gives it away
const isIpad = (ua: string, touch: number) => /iPad/.test(ua) || (/Macintosh/.test(ua) && touch > 1);

const deviceOf = (ua: string, touch: number): 'mobile' | 'tablet' | 'desktop' => {
  if (isIpad(ua, touch) || /Tablet|PlayBook|Silk|Android(?!.*Mobile)/i.test(ua)) return 'tablet';
  if (/Mobi|iPhone|iPod|Android|Windows Phone/i.test(ua)) return 'mobile';
  return 'desktop';
};

// The phone's or computer's system. A laptop and a desktop computer look the same to a website.
const osOf = (ua: string, touch: number) => {
  if (/iPhone|iPod/.test(ua) || isIpad(ua, touch)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  if (/Windows/i.test(ua)) return 'windows';
  if (/Macintosh|Mac OS X/.test(ua)) return 'mac';
  if (/Linux|CrOS|X11/i.test(ua)) return 'linux';
  return 'other';
};

// Where the visitor came from: the ad's tag first, then the click id, then the page that linked here
const sourceOf = (utm = '', click = '', ref = '') => {
  const tag = utm.toLowerCase().trim();
  if (/^(fb|facebook|meta)/.test(tag)) return 'facebook';
  if (/^(ig|instagram)/.test(tag)) return 'instagram';
  if (/^(google|gads|adwords)/.test(tag)) return 'google';
  if (/^(yt|youtube)/.test(tag)) return 'youtube';
  if (/^(wa|whatsapp)/.test(tag)) return 'whatsapp';
  if (tag) return 'other';
  if (click === 'fbclid') return 'facebook';
  if (click === 'gclid') return 'google';
  const host = ref.toLowerCase().trim();
  if (!host) return 'direct';
  if (/(^|\.)(facebook\.com|fb\.com|fb\.me|messenger\.com)$/.test(host)) return 'facebook';
  if (/(^|\.)instagram\.com$/.test(host)) return 'instagram';
  if (/(^|\.)google\.[a-z.]+$/.test(host)) return 'google';
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return 'youtube';
  if (/whatsapp/.test(host)) return 'whatsapp';
  if (/(^|\.)extrainskills\.com$/.test(host) || host === 'localhost') return 'website';
  return 'other';
};

const record = async (body: Record<string, unknown>, ua: string) => {
  const page = String(body.page || '');
  const visitorId = String(body.visitorId || '');
  if (!COUNTED_PAGES.includes(page)) throw fail(400, 'This page is not counted');
  if (!/^[a-zA-Z0-9-]{8,64}$/.test(visitorId)) throw fail(400, 'Invalid visitor');
  if (!ua || BOT.test(ua)) return { counted: false };

  const touch = Math.min(Math.max(Number(body.touch) || 0, 0), 20);
  const now = new Date();
  const same = await PageVisit.findOneAndUpdate(
    { page, visitorId, lastAt: { $gte: new Date(+now - VISIT_GAP) } },
    { $set: { lastAt: now }, $inc: { hits: 1 } },
    { sort: { lastAt: -1 } },
  );
  if (same) return { counted: true };

  await PageVisit.create({
    page,
    visitorId,
    device: deviceOf(ua, touch),
    os: osOf(ua, touch),
    source: sourceOf(String(body.utm || '').slice(0, 40), String(body.click || ''), String(body.ref || '').slice(0, 100)),
    at: now,
    lastAt: now,
    hits: 1,
  });
  return { counted: true };
};

type DayRow = { _id: string; visits: number; devices: string[] };
type SourceRow = { _id: string | null; visits: number };
type PlatformRow = { _id: { device?: string; os?: string }; visits: number; devices: string[] };

const dayKey = (t: number) => new Date(t + DHAKA).toISOString().slice(0, 10);
// Midnight in Dhaka today
const startOfToday = () => Math.floor((Date.now() + DHAKA) / DAY) * DAY - DHAKA;

// For the dashboard's card: every visit since counting began, and the new ones today
const overview = async (page: string) => {
  if (!COUNTED_PAGES.includes(page)) throw fail(400, 'This page is not counted');
  const [visits, today] = await Promise.all([
    PageVisit.countDocuments({ page }),
    PageVisit.countDocuments({ page, at: { $gte: new Date(startOfToday()) } }),
  ]);
  return { page, visits, today };
};

// What the admin sees: visits and devices over the last `days` days, day by day
const summary = async (page: string, days: number) => {
  if (!COUNTED_PAGES.includes(page)) throw fail(400, 'This page is not counted');
  const span = [7, 30, 90].includes(days) ? days : 30;
  const todayStart = startOfToday();
  const since = new Date(todayStart - (span - 1) * DAY);

  const [facet] = await PageVisit.aggregate([
    { $match: { page, at: { $gte: since } } },
    {
      $facet: {
        totals: [{ $group: { _id: null, visits: { $sum: 1 }, views: { $sum: '$hits' }, devices: { $addToSet: '$visitorId' } } }],
        today: [{ $match: { at: { $gte: new Date(todayStart) } } }, { $group: { _id: null, visits: { $sum: 1 }, devices: { $addToSet: '$visitorId' } } }],
        byDay: [
          { $group: { _id: { $dateToString: { format: '%Y-%m-%d', date: '$at', timezone: TZ } }, visits: { $sum: 1 }, devices: { $addToSet: '$visitorId' } } },
        ],
        perDevice: [{ $group: { _id: '$visitorId', visits: { $sum: 1 }, device: { $first: '$device' } } }],
        sources: [{ $group: { _id: '$source', visits: { $sum: 1 } } }, { $sort: { visits: -1 } }],
        platforms: [{ $group: { _id: { device: '$device', os: '$os' }, visits: { $sum: 1 }, devices: { $addToSet: '$visitorId' } } }],
      },
    },
  ]);

  const first = await PageVisit.findOne({ page }).sort({ at: 1 }).select('at').lean();
  const totals = facet.totals[0];
  const today = facet.today[0];
  const byDayMap = new Map<string, DayRow>(facet.byDay.map((d: DayRow) => [d._id, d]));
  const perDevice: { visits: number; device: string }[] = facet.perDevice;

  return {
    page,
    days: span,
    countingSince: first?.at || null,
    totals: {
      visits: totals?.visits || 0,
      views: totals?.views || 0,
      devices: totals?.devices.length || 0,
      cameBack: perDevice.filter((d) => d.visits > 1).length,
    },
    today: { visits: today?.visits || 0, devices: today?.devices.length || 0 },
    byDay: Array.from({ length: span }, (_, i) => {
      const date = dayKey(+since + i * DAY);
      const d = byDayMap.get(date);
      return { date, visits: d?.visits || 0, devices: d?.devices.length || 0 };
    }),
    // How many devices came once, twice, three times or more
    repeat: {
      once: perDevice.filter((d) => d.visits === 1).length,
      twice: perDevice.filter((d) => d.visits === 2).length,
      more: perDevice.filter((d) => d.visits >= 3).length,
    },
    deviceTypes: ['mobile', 'desktop', 'tablet'].map((type) => ({ type, devices: perDevice.filter((d) => d.device === type).length })),
    // Visits and devices for each kind of device and its system, e.g. mobile + android
    platforms: facet.platforms.map((p: PlatformRow) => ({
      device: p._id.device || 'desktop',
      os: p._id.os || 'other',
      visits: p.visits,
      devices: p.devices.length,
    })),
    sources: facet.sources.map((s: SourceRow) => ({ source: s._id || 'direct', visits: s.visits })),
  };
};

export const PageViewService = { record, summary, overview };
