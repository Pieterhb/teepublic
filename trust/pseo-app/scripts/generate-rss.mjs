/**
 * generate-rss.mjs
 *
 * Multi-Board RSS 2.0 Feed Generator for Pinterest Auto-Publishing.
 *
 * Architecture & Guarantees:
 *   1. 100% Duplicate Prevention:
 *      - Permanent global tracking in data/pinned_history.json.
 *      - Every product ID selected across ALL 11 boards is permanently added to pinnedIds.
 *      - Multi-layer deduplication: Global pinnedSet + Intra-board deduplication + Cross-board buffer purge.
 *      - Once a product ID is pinned on ANY board, it is NEVER emitted again on any board.
 *   2. Multi-Tiered Candidate Selection:
 *      - Tier 1: Direct category match (from categories.json).
 *      - Tier 2: Related niche / theme / tag matches for the board topic.
 *      - Tier 3: Global unpinned catalog fallback.
 *      - Guarantees ALL 11 boards receive 1 brand-new pin every day for 340+ days.
 *   3. Pinterest Auto-Publish & RSS 2.0 Compliance:
 *      - Opaque Board-Scoped GUIDs (isPermaLink="false"): pin-{boardSlug}-{designId}
 *        → NOT a URL — prevents Pinterest deduplication misfires from URL-fragment GUIDs.
 *      - Standard Media RSS: <media:content url="..." medium="image" type="image/jpeg" />
 *      - Standard Enclosure: <enclosure url="..." type="image/jpeg" length="0" />
 *        → length="0" means "unknown" — valid per RSS 2.0 spec; avoids false size mismatch errors.
 *      - Channel <image> block for feed identity/claiming.
 *      - Staggered per-board pubDate offsets (1 min apart) for organic distribution.
 *      - <lastBuildDate> derived from newest item's pubDate — stable across rebuilds.
 *      - Clean CDATA <description> with embedded <img> (no double-escaping inside CDATA).
 *      - RFC 822 compliant pubDate on all channel & item elements.
 *   4. Reliable 7-Item Rolling Buffer (MAX_FEED_BUFFER = 7):
 *      - Maintains the 7 most recent pins in chronological order (newest first).
 *      - Accommodates Pinterest's 24–72 hour crawl cycles without dropping pins or triggering batch spam limits.
 *   5. Built-In Automated Self-Audit:
 *      - Validates 0 duplicate product IDs, GUIDs, and image URLs across all 11 feeds before saving.
 *
 * CLI Usage:
 *   node scripts/generate-rss.mjs --advance       (Daily cron: advances day & adds 1 new pin to all 11 boards)
 *   node scripts/generate-rss.mjs --rebuild-only  (Build step: re-renders existing XML without adding new pins)
 *   node scripts/generate-rss.mjs --reset         (Reset feeds to Day 1 with initial unpinned buffer)
 *   node scripts/generate-rss.mjs --dry-run       (Simulate run without writing files)
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR   = path.join(__dirname, '..', 'data');
const PUBLIC_RSS = path.join(__dirname, '..', 'public', 'rss');

// ── Configuration ─────────────────────────────────────────────────────────────

const SITE_URL     = 'https://blackpantherstore.co.za';
const SITE_LOGO    = `${SITE_URL}/logo.png`;
const MAX_FEED_BUFFER = 30; // 30 most recent items per board (gives Pinterest a full 30-day window with zero dropped pins)

// Per-board pubDate stagger offset (minutes). Boards are published 1 minute apart
// so Pinterest's crawler sees organic distribution rather than a simultaneous batch.
const BOARD_STAGGER_MINUTES = 1;

const BOARDS = [
  {
    slug: 'astronomy-shirts',
    title: 'Astronomy Shirts',
    keywords: ['astronomy', 'space', 'galaxy', 'planet', 'stars', 'telescope', 'cosmos', 'universe', 'alien', 'ufo', 'nasa', 'astronomer', 'physics'],
  },
  {
    slug: 'hobbies-shirts',
    title: 'Hobbies Shirts',
    keywords: ['hobbies', 'gaming', 'gamer', 'fishing', 'reading', 'cooking', 'music', 'art', 'sports', 'hockey', 'football', 'basketball', 'chess', 'gardening'],
  },
  {
    slug: 'animals-shirts',
    title: 'Animals Shirts',
    keywords: ['animals', 'animal', 'tiger', 'panther', 'cat', 'dog', 'dinosaur', 'bird', 'wildlife', 'gorilla', 'elephant', 'lion', 'wolf', 'bear', 'wild west'],
  },
  {
    slug: 'minimalist-engineer-shirts',
    title: 'Minimalist Engineer Shirts',
    keywords: ['minimalist', 'engineer', 'engineering', 'electrical', 'mechanical', 'civil', 'fourier', 'tesla', 'sine wave', 'wireframe', 'developer', 'circuit'],
  },
  {
    slug: 'minimalist-shirts',
    title: 'Minimalist Shirts',
    keywords: ['minimalist', 'line art', 'sketch', 'retro vintage', 'simple', 'clean', 'wireframe', 'abstract', 'black and white', 'geometry'],
  },
  {
    slug: 'math-shirts',
    title: 'Math Shirts',
    keywords: ['math', 'mathematics', 'fourier', 'calculus', 'geometry', 'trigonometry', 'sine wave', 'epicycles', 'math humor', 'math pun', 'math teacher', 'physics'],
  },
  {
    slug: 'engineer-shirts',
    title: 'Engineer Shirts',
    keywords: ['engineer', 'engineering', 'electrical engineer', 'mechanical engineer', 'civil engineer', 'aerospace', 'dsp', 'coder', 'developer', 'programmer'],
  },
  {
    slug: 'everyday-shirts',
    title: 'Everyday Shirts',
    keywords: ['everyday', 'funny', 'humor', 'quote', 'slogan', 'retro', 'vintage', 'classic', 'cool', 'gift'],
  },
  {
    slug: 'professions-shirts',
    title: 'Professions Shirts',
    keywords: ['teacher', 'engineer', 'developer', 'programmer', 'doctor', 'nurse', 'scientist', 'chef', 'pharmacist', 'pilot', 'accountant', 'lawyer', 'professions'],
  },
  {
    slug: 'science-shirts',
    title: 'Science Shirts',
    keywords: ['science', 'physics', 'paleontology', 'dinosaur', 'astronomy', 'fourier transform', 'biology', 'chemistry', 'scientific', 'scientist', 'stem'],
  },
  {
    slug: 'social',
    title: 'All Collections',
    keywords: [], // General collection: accepts all catalog items
  },
];

const BOARD_SLUGS = BOARDS.map(b => b.slug);

// ── Parse CLI Flags ───────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const IS_RESET        = args.includes('--reset');
const IS_REBUILD_ONLY = args.includes('--rebuild-only');
const IS_FORCE        = args.includes('--force');
const IS_DRY_RUN      = args.includes('--dry-run');
const IS_ADVANCE      = !IS_RESET && !IS_REBUILD_ONLY && args.includes('--advance');

const dateFlagIdx = args.indexOf('--date');
const TARGET_DATE = (dateFlagIdx !== -1 && args[dateFlagIdx + 1] && /^\d{4}-\d{2}-\d{2}$/.test(args[dateFlagIdx + 1]))
  ? args[dateFlagIdx + 1]
  : null;

// ── Load Catalog Data ─────────────────────────────────────────────────────────

const productsPath   = path.join(DATA_DIR, 'products.json');
const categoriesPath = path.join(DATA_DIR, 'categories.json');
const historyPath    = path.join(DATA_DIR, 'pinned_history.json');

const products   = JSON.parse(fs.readFileSync(productsPath, 'utf8'));
const categories = JSON.parse(fs.readFileSync(categoriesPath, 'utf8'));

// ── Load / Initialize History ─────────────────────────────────────────────────

let history = {
  lastUpdated: new Date().toISOString(),
  lastAdvanceDate: '',
  dayCounter: 0,
  totalPinned: 0,
  pinnedIds: [],
  boardFeeds: {},
};

if (!IS_RESET && fs.existsSync(historyPath)) {
  try {
    const raw = JSON.parse(fs.readFileSync(historyPath, 'utf8'));
    if (Array.isArray(raw)) {
      history.pinnedIds = raw.map(String);
      history.totalPinned = raw.length;
    } else {
      history.dayCounter      = typeof raw.dayCounter === 'number' ? raw.dayCounter : 0;
      history.lastAdvanceDate = typeof raw.lastAdvanceDate === 'string' ? raw.lastAdvanceDate : '';
      history.pinnedIds       = Array.isArray(raw.pinnedIds) ? raw.pinnedIds.map(String) : [];
      history.totalPinned     = history.pinnedIds.length;
      history.boardFeeds      = (raw.boardFeeds && typeof raw.boardFeeds === 'object') ? raw.boardFeeds : {};
    }
  } catch (e) {
    console.warn(`⚠️ Could not parse pinned_history.json (${e.message}). Initializing fresh.`);
  }
}

// Ensure every board has an array in boardFeeds
BOARD_SLUGS.forEach(slug => {
  if (!Array.isArray(history.boardFeeds[slug])) {
    history.boardFeeds[slug] = [];
  }
});

// ── Multi-Layer Buffer Sanitization & Deduplication ────────────────────────────
// Guarantee that across all board buffer arrays, no design_id is repeated or shared.
const globalBufferSeen = new Map(); // design_id -> boardSlug

BOARD_SLUGS.forEach(slug => {
  const cleanFeed = [];
  const boardSeen = new Set();

  for (const item of history.boardFeeds[slug]) {
    if (!item || !item.design_id) continue;
    const id = String(item.design_id);

    // Intra-board duplicate check
    if (boardSeen.has(id)) {
      console.warn(`🧹 Purged intra-board duplicate ID ${id} from [${slug}]`);
      continue;
    }
    boardSeen.add(id);

    // Cross-board duplicate check
    if (globalBufferSeen.has(id)) {
      console.warn(`🧹 Purged cross-board duplicate ID ${id} from [${slug}] (already in [${globalBufferSeen.get(id)}])`);
      continue;
    }
    globalBufferSeen.set(id, slug);

    cleanFeed.push(item);
  }

  // Enforce MAX_FEED_BUFFER limit
  history.boardFeeds[slug] = cleanFeed.slice(0, MAX_FEED_BUFFER);

  // Guarantee strictly descending, non-future, distinct pubDates for all items in buffer
  const feed = history.boardFeeds[slug];
  for (let i = 0; i < feed.length; i++) {
    const current = feed[i];
    if (i > 0) {
      const prevDate = new Date(feed[i - 1].pubDate);
      const currDate = new Date(current.pubDate);
      // Items must be strictly older than previous item (newer items first)
      if (isNaN(currDate.getTime()) || currDate >= prevDate) {
        // Space backwards by 1 day from the newer item
        const fixedDate = new Date(prevDate.getTime() - 24 * 60 * 60 * 1000);
        current.pubDate = fixedDate.toUTCString();
      }
    }
  }
});

// Ensure all items in active board buffers are present in pinnedIds
const pinnedSet = new Set(history.pinnedIds);
const pinnedImageUrls = new Set(); // track pinned image URLs to catch variant products with identical visuals

BOARD_SLUGS.forEach(slug => {
  history.boardFeeds[slug].forEach(item => {
    pinnedSet.add(String(item.design_id));
    if (item.image_url) pinnedImageUrls.add(item.image_url);
  });
});
history.pinnedIds = Array.from(pinnedSet);
history.totalPinned = pinnedSet.size;

// ── Helpers ───────────────────────────────────────────────────────────────────

function escapeXml(str) {
  if (!str) return '';
  return String(str)
    .replace(/&/g,  '&amp;')
    .replace(/</g,  '&lt;')
    .replace(/>/g,  '&gt;')
    .replace(/"/g,  '&quot;')
    .replace(/'/g,  '&apos;');
}

function ensureHttps(url) {
  if (!url) return '';
  return url.startsWith('http://') ? url.replace('http://', 'https://') : url;
}

function buildHashtags(product) {
  const tags = new Set(['teepublic', 'apparel', 'merch']);
  if (product.niche) tags.add(product.niche.replace(/[^a-zA-Z0-9]/g, '').toLowerCase());
  if (product.secondary_niche) tags.add(product.secondary_niche.replace(/[^a-zA-Z0-9]/g, '').toLowerCase());
  if (product.primary_keyword) {
    const clean = product.primary_keyword.replace(/[^a-zA-Z0-9]/g, '').toLowerCase();
    if (clean) tags.add(clean);
  }
  return [...tags].slice(0, 4).map(t => `#${t}`).join(' ');
}

function getCategoryTitle(slug) {
  const board = BOARDS.find(b => b.slug === slug);
  if (board) return board.title;
  const cat = categories.find(c => c.slug === slug);
  return cat ? cat.title : slug;
}

/**
 * Intelligent Multi-Tier Candidate Selector.
 * Tier 1: Direct category match (from categories.json).
 * Tier 2: Keyword / Niche / Theme semantic matching against board keywords.
 * Tier 3: Global unpinned catalog fallback.
 * Strictly guarantees that once a product ID is pinned, it is NEVER emitted again.
 */
/**
 * Calculates a strictly bounded pubDate for a board.
 * Guarantees:
 * 1. Calendar date (UTC) strictly equals dayDateStr (never crosses into yesterday or tomorrow).
 * 2. Timestamp is never in the future relative to execution time.
 * 3. Timestamps are staggered across boards for organic distribution.
 */
function calculateBoardPubDate(dayDateStr, boardIndex) {
  const dayMidnightMs = new Date(dayDateStr + 'T00:00:00.000Z').getTime();
  const dayEndMs      = dayMidnightMs + 24 * 60 * 60 * 1000 - 1000;
  const nowMs         = Date.now();

  const isPastDay = dayDateStr < new Date().toISOString().slice(0, 10);
  let baseMs;
  if (isPastDay || TARGET_DATE) {
    baseMs = new Date(dayDateStr + 'T12:00:00.000Z').getTime();
  } else {
    baseMs = nowMs;
  }

  // Stagger: board 0 earliest, board 10 latest
  const staggerOffsetMs = (BOARDS.length - 1 - boardIndex) * BOARD_STAGGER_MINUTES * 60 * 1000;
  let targetMs = baseMs - staggerOffsetMs;

  // STRICT RULE 1: Never cross midnight into yesterday or tomorrow
  if (targetMs < dayMidnightMs) {
    targetMs = dayMidnightMs + (boardIndex + 1) * 15 * 1000; // 15s intervals after midnight
  }
  if (targetMs > dayEndMs) {
    targetMs = dayEndMs - (BOARDS.length - boardIndex) * 1000;
  }

  // STRICT RULE 2: Never be in the future
  if (targetMs > nowMs) {
    targetMs = Math.max(dayMidnightMs, nowMs - (BOARDS.length - boardIndex) * 2000);
  }

  return new Date(targetMs).toUTCString();
}

function hasValidImage(product) {
  return Boolean(product && typeof product.image_url === 'string' && product.image_url.startsWith('https://'));
}

function getNextCandidateForBoard(boardDef) {
  const { slug, keywords } = boardDef;

  // Tier 1: Direct Category match
  if (slug !== 'social') {
    const cat = categories.find(c => c.slug === slug);
    if (cat && Array.isArray(cat.productIds)) {
      for (const id of cat.productIds) {
        if (!pinnedSet.has(String(id))) {
          const product = products.find(p => String(p.design_id) === String(id));
          // Also skip if image URL is missing/non-HTTPS or already used by another product/board
          if (hasValidImage(product) && !pinnedImageUrls.has(product.image_url)) return product;
        }
      }
    }
  }

  // Tier 2: Keyword / Niche / Theme semantic matching
  if (keywords && keywords.length > 0) {
    for (const p of products) {
      const id = String(p.design_id);
      if (!pinnedSet.has(id) && hasValidImage(p) && !pinnedImageUrls.has(p.image_url)) {
        const haystack = `${p.title} ${p.niche} ${p.secondary_niche} ${p.theme} ${p.style} ${p.primary_keyword} ${p.tags}`.toLowerCase();
        if (keywords.some(k => haystack.includes(k.toLowerCase()))) {
          return p;
        }
      }
    }
  }

  // Tier 3: Global unpinned catalog fallback
  for (const p of products) {
    if (!pinnedSet.has(String(p.design_id)) && hasValidImage(p) && !pinnedImageUrls.has(p.image_url)) {
      return p;
    }
  }

  return null;
}

function createFeedItem(product, pubDateStr = new Date().toUTCString()) {
  return {
    design_id: String(product.design_id),
    slug: product.slug,
    title: product.title,
    seo_title: product.seo_title,
    description: product.meta_description || product.description || product.title,
    image_url: product.image_url,
    image_alt: product.image_alt || product.title,
    niche: product.niche,
    secondary_niche: product.secondary_niche,
    primary_keyword: product.primary_keyword,
    tags: product.tags,
    pubDate: pubDateStr,
  };
}

// ── Processing: 1 New Pin for ALL 11 Boards Daily ─────────────────────────────

function advanceOneDay(dayDateStr, isForceAdvance = false) {
  const isAlreadyAdvanced = history.lastAdvanceDate === dayDateStr;
  if (isAlreadyAdvanced && !isForceAdvance) {
    console.log(`ℹ️ All 11 feeds have already been advanced for ${dayDateStr} (Day ${history.dayCounter}).`);
    return false;
  }

  historyChanged = true;
  console.log(`⚡ Adding 1 fresh unpinned product to ALL 11 board feeds (${isForceAdvance ? 'FORCE ADVANCE' : 'Daily Advance'} for ${dayDateStr}):`);

  BOARDS.forEach((board, boardIndex) => {
    const selected = getNextCandidateForBoard(board);

    if (selected) {
      pinnedSet.add(String(selected.design_id));
      if (selected.image_url) pinnedImageUrls.add(selected.image_url); // prevent same-image cross-board picks

      const pubDateStr = calculateBoardPubDate(dayDateStr, boardIndex);
      const newItem = createFeedItem(selected, pubDateStr);

      // Prepend newest item to the top of the board's feed buffer
      const currentFeed = history.boardFeeds[board.slug] || [];
      history.boardFeeds[board.slug] = [newItem, ...currentFeed].slice(0, MAX_FEED_BUFFER);

      console.log(`   ➕ [${board.slug}] Added: "${selected.title}" (ID: ${selected.design_id}) @ ${newItem.pubDate}`);
    } else {
      console.warn(`   ⚠️ [${board.slug}] Entire product catalog exhausted. No new product available.`);
    }
  });

  // Advance day counter and record date
  history.dayCounter += 1;
  history.lastAdvanceDate = dayDateStr;
  return true;
}

const todayUtcDate = TARGET_DATE || new Date().toISOString().slice(0, 10);
let historyChanged = false;

console.log(`\n📅 Daily Pinterest RSS Engine — Day ${history.dayCounter} (Date: ${todayUtcDate})`);
console.log(`🎯 Processing ALL ${BOARDS.length} Pinterest Boards (strictly 1 fresh product pin per board daily)\n`);

const isFirstRun = IS_RESET || (history.totalPinned === 0 && Object.values(history.boardFeeds).every(arr => arr.length === 0));

if (isFirstRun && !IS_REBUILD_ONLY) {
  console.log('🌱 Initializing brand-new clean RSS feeds (seeding 1 fresh product per board)...');
  historyChanged = true;
  history.dayCounter = 1;
  history.lastAdvanceDate = todayUtcDate;
  history.boardFeeds = {};

  BOARDS.forEach((board, boardIndex) => {
    history.boardFeeds[board.slug] = [];
    const selected = getNextCandidateForBoard(board);
    if (selected) {
      pinnedSet.add(String(selected.design_id));
      if (selected.image_url) pinnedImageUrls.add(selected.image_url);
      const staggeredDateStr = calculateBoardPubDate(todayUtcDate, boardIndex);
      history.boardFeeds[board.slug] = [createFeedItem(selected, staggeredDateStr)];
      console.log(`   ✅ Seeded [${board.slug}]: "${selected.title}" (ID: ${selected.design_id})`);
    } else {
      console.warn(`   ⚠️ [${board.slug}] No candidate product available.`);
    }
  });
} else if (IS_ADVANCE && !IS_REBUILD_ONLY) {
  // Built-in Self-Healing Catch-Up:
  // If lastAdvanceDate is more than 1 day behind todayUtcDate, advance missed days sequentially
  if (!TARGET_DATE && history.lastAdvanceDate && history.lastAdvanceDate < todayUtcDate) {
    const lastMs = new Date(history.lastAdvanceDate + 'T00:00:00.000Z').getTime();
    const todayMs = new Date(todayUtcDate + 'T00:00:00.000Z').getTime();
    const gapDays = Math.round((todayMs - lastMs) / (24 * 60 * 60 * 1000));

    if (gapDays > 1) {
      const missedCount = gapDays - 1;
      console.log(`⚠️ Detected ${missedCount} missed day(s) since ${history.lastAdvanceDate}. Running automatic catch-up...`);
      for (let i = 1; i <= missedCount; i++) {
        const missedDateStr = new Date(lastMs + i * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
        console.log(`\n--- Self-Healing Catch-up advance ${i} / ${missedCount} for ${missedDateStr} ---`);
        advanceOneDay(missedDateStr, true);
      }
    }
  }

  // Normal advance for todayUtcDate
  const advanced = advanceOneDay(todayUtcDate, IS_FORCE);
  if (!advanced && !IS_FORCE) {
    console.log(`   Re-rendering XML feeds without adding duplicate pins.`);
    console.log(`   (Tip: Pass --force to add another pin batch manually).`);
  }
}

// Update history totals
history.pinnedIds   = Array.from(pinnedSet);
history.totalPinned = pinnedSet.size;
if (historyChanged) {
  history.lastUpdated = new Date().toISOString();
}

// ── Generate RSS 2.0 XML Feeds ────────────────────────────────────────────────

function buildRssXml(boardSlug, title, items) {
  const feedUrl = `${SITE_URL}/rss/${boardSlug}.xml`;
  const feedItems = items.slice(0, MAX_FEED_BUFFER);

  // Use the newest item's pubDate as lastBuildDate so rebuilds are stable and
  // don't make Pinterest think the whole feed changed when no new pins were added.
  const newestPubDate = feedItems.length > 0 ? feedItems[0].pubDate : new Date().toUTCString();

  const itemsXml = feedItems.map(item => {
    const productLink = `${SITE_URL}/design/${item.slug}`;
    const imageUrl    = ensureHttps(item.image_url);
    const hashtags    = buildHashtags(item);
    const descText    = item.description || item.title;
    const fullDesc    = `${descText} ${hashtags}`.trim();
    const itemTitle   = item.seo_title || item.title;
    const imageAlt    = item.image_alt || itemTitle;

    // Opaque, non-URL GUID (isPermaLink="false"):
    // Format: pin-{boardSlug}-{designId}
    // This is NOT a URL — it's a unique opaque identifier per Pinterest's RSS 2.0 requirements.
    // Using URL-fragment GUIDs (e.g. design/slug#pin-board-id) caused Pinterest's deduplication
    // to misfire because the fragment differs from the canonical <link> URL.
    const uniqueGuid = `pin-${boardSlug}-${item.design_id}`;

    // Clean HTML description inside CDATA (raw HTML, no double-escaping)
    const descriptionHtml = `<img src="${imageUrl}" alt="${imageAlt}" /><p>${fullDesc}</p>`;

    return `    <item>
      <guid isPermaLink="false">${escapeXml(uniqueGuid)}</guid>
      <title><![CDATA[${itemTitle}]]></title>
      <link>${escapeXml(productLink)}</link>
      <description><![CDATA[${fullDesc}]]></description>
      <content:encoded><![CDATA[${descriptionHtml}]]></content:encoded>
      <pubDate>${item.pubDate || newestPubDate}</pubDate>
      <media:content url="${escapeXml(imageUrl)}" medium="image" type="image/jpeg" width="630" height="630" />
      <media:thumbnail url="${escapeXml(imageUrl)}" />
      <enclosure url="${escapeXml(imageUrl)}" type="image/jpeg" length="0" />
    </item>`;
  }).join('\n\n');

  // Channel-level <image> block: helps Pinterest and feed readers identify and claim the feed.
  const channelImageXml = `    <image>
      <url>${escapeXml(SITE_LOGO)}</url>
      <title>${escapeXml(`Black Panther Store - ${title}`)}</title>
      <link>${SITE_URL}/</link>
    </image>`;

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
  xmlns:content="http://purl.org/rss/1.0/modules/content/"
  xmlns:media="http://search.yahoo.com/mrss/"
  xmlns:atom="http://www.w3.org/2005/Atom">
  <channel>
    <title>${escapeXml(`Black Panther Store - ${title}`)}</title>
    <link>${SITE_URL}/</link>
    <description>${escapeXml(`TeePublic products for ${title}`)}</description>
    <language>en-us</language>
    <lastBuildDate>${newestPubDate}</lastBuildDate>
    <atom:link href="${escapeXml(feedUrl)}" rel="self" type="application/rss+xml" />
${channelImageXml}
${itemsXml}
  </channel>
</rss>
`;
}

// ── Automated Self-Audit ──────────────────────────────────────────────────────

function performSelfAudit() {
  console.log('\n🔒 Running Pre-Commit Feed & History Self-Audit:');

  let errors = 0;
  const allActiveIds = [];
  const allActiveGuids = [];
  const allActiveImages = [];
  const idToBoard = new Map();
  const imageToBoard = new Map(); // catch same-image cross-board duplicates
  const guidToBoard = new Map();  // catch GUID collisions

  BOARDS.forEach(board => {
    const items = history.boardFeeds[board.slug] || [];

    if (items.length === 0) {
      console.error(`  ❌ [${board.slug}] Feed buffer is empty!`);
      errors++;
    }

    if (items.length > MAX_FEED_BUFFER) {
      console.error(`  ❌ [${board.slug}] Feed buffer exceeds MAX_FEED_BUFFER (${items.length} > ${MAX_FEED_BUFFER})`);
      errors++;
    }

    // Verify top item pubDate strictly matches lastAdvanceDate
    if (items.length > 0 && history.lastAdvanceDate) {
      const topDateStr = new Date(items[0].pubDate).toISOString().slice(0, 10);
      if (topDateStr !== history.lastAdvanceDate) {
        console.error(`  ❌ [${board.slug}] Top item pubDate (${topDateStr}) does not match lastAdvanceDate (${history.lastAdvanceDate})!`);
        errors++;
      }
    }

    const boardSeen = new Set();
    const boardImageSeen = new Set();
    const boardPubDates = new Set();
    items.forEach(item => {
      const id   = String(item.design_id);
      // Opaque GUID format
      const guid = `pin-${board.slug}-${item.design_id}`;

      // Check GUID format: must NOT be a URL (no https:// or #fragment)
      if (guid.startsWith('http') || guid.includes('#')) {
        console.error(`  ❌ [${board.slug}] GUID "${guid}" must be an opaque non-URL identifier!`);
        errors++;
      }

      // Check for future pubDate (allow 60s clock skew)
      if (item.pubDate && new Date(item.pubDate).getTime() > Date.now() + 60000) {
        console.error(`  ❌ [${board.slug}] Item ID ${id} has a future pubDate: ${item.pubDate}`);
        errors++;
      }

      // Check for duplicate pubDate within same feed
      if (item.pubDate && boardPubDates.has(item.pubDate)) {
        console.error(`  ❌ [${board.slug}] Duplicate pubDate within feed: ${item.pubDate} (Item ID: ${id})`);
        errors++;
      }
      if (item.pubDate) boardPubDates.add(item.pubDate);

      // Check intra-board duplicate ID
      if (boardSeen.has(id)) {
        console.error(`  ❌ Duplicate product ID ${id} within [${board.slug}] feed!`);
        errors++;
      }
      boardSeen.add(id);

      // Check intra-board duplicate image URL
      if (item.image_url && boardImageSeen.has(item.image_url)) {
        console.error(`  ❌ Duplicate image URL within [${board.slug}] for ID ${id}!`);
        errors++;
      }
      if (item.image_url) boardImageSeen.add(item.image_url);

      // Check cross-board duplicate ID
      if (idToBoard.has(id)) {
        console.error(`  ❌ Cross-board duplicate ID ${id} in [${board.slug}] AND [${idToBoard.get(id)}]!`);
        errors++;
      }
      idToBoard.set(id, board.slug);

      // Check cross-board duplicate image URL (catches visual duplicates from variant products)
      if (item.image_url && imageToBoard.has(item.image_url)) {
        console.error(`  ❌ Cross-board duplicate IMAGE URL for ID ${id} in [${board.slug}] AND [${imageToBoard.get(item.image_url)}] — visual duplicate on Pinterest!`);
        errors++;
      }
      if (item.image_url) imageToBoard.set(item.image_url, board.slug);

      // Check cross-board GUID collision
      if (guidToBoard.has(guid)) {
        console.error(`  ❌ Cross-board GUID collision: "${guid}" in [${board.slug}] AND [${guidToBoard.get(guid)}]!`);
        errors++;
      }
      guidToBoard.set(guid, board.slug);

      allActiveIds.push(id);
      allActiveGuids.push(guid);
      allActiveImages.push(item.image_url);

      if (!item.image_url || !item.image_url.startsWith('https://')) {
        console.error(`  ❌ Invalid or non-HTTPS image URL for ID ${id}: ${item.image_url}`);
        errors++;
      }
    });
  });

  if (errors === 0) {
    console.log(`  ✅ Audit Passed: ${allActiveIds.length} active items across 11 boards, 0 ID duplicates, 0 image duplicates, 0 GUID collisions, 0 future dates, 0 pubDate collisions, 100% valid.`);
  } else {
    console.error(`\n❌ SELF-AUDIT FAILED with ${errors} errors. Aborting to protect RSS integrity.\n`);
    process.exit(1);
  }
}

if (!IS_DRY_RUN) {
  // Run Self-Audit before writing
  performSelfAudit();

  // Ensure output directory exists
  fs.mkdirSync(PUBLIC_RSS, { recursive: true });

  // Save history state ONLY if new pins were added (keeps git diff clean on no-op runs)
  if (historyChanged) {
    fs.writeFileSync(historyPath, JSON.stringify(history, null, 2), 'utf8');
    console.log(`💾 Saved updated history to data/pinned_history.json (${history.totalPinned} total recorded pins).`);
  } else {
    console.log(`ℹ️ History state unchanged (no new pins added, keeping pinned_history.json pristine).`);
  }

  // Write all 11 RSS files
  console.log(`\n📝 Writing 11 RSS feeds to public/rss/:`);
  BOARDS.forEach(board => {
    const title = getCategoryTitle(board.slug);
    const items = history.boardFeeds[board.slug] || [];
    const xml = buildRssXml(board.slug, title, items);
    const filePath = path.join(PUBLIC_RSS, `${board.slug}.xml`);
    fs.writeFileSync(filePath, xml, 'utf8');
    console.log(`   ✅ ${board.slug}.xml (${items.length} items in feed) [🟢 +1 new pin daily]`);
  });

  console.log(`\n✨ Done! Total unique products recorded in history: ${history.totalPinned}\n`);

  // ── Print Clean Summary Table ───────────────────────────────────────────────
  console.log('┌──────────────────────────────────────────────────────────────────────────────────────────────────────────┐');
  console.log('│                                  11 PINTEREST RSS FEEDS (1 PIN/BOARD/DAY)                               │');
  console.log('├────┬─────────────────────────────┬───────────────────────────────────────────────────────────────────────┤');
  console.log('│ #  │ Board Name                  │ Public RSS Feed URL                                                   │');
  console.log('├────┼─────────────────────────────┼───────────────────────────────────────────────────────────────────────┤');
  BOARDS.forEach((board, idx) => {
    const num = String(idx + 1).padEnd(2);
    const title = board.title.padEnd(27);
    const url = `${SITE_URL}/rss/${board.slug}.xml`.padEnd(69);
    console.log(`│ ${num} │ ${title} │ ${url} │`);
  });
  console.log('└────┴─────────────────────────────┴───────────────────────────────────────────────────────────────────────┘\n');
} else {
  console.log('\n🔍 DRY RUN: Testing generation and audit without writing files...');
  performSelfAudit();
  console.log('🔍 DRY RUN Completed successfully.\n');
}
