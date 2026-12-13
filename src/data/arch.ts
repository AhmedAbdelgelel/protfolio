/**
 * Code-verified static Excalidraw system architecture diagrams for the case studies.
 *
 * Each diagram models the real chronological lifecycle as sequential phases and
 * numbered steps verified directly against the project source repositories.
 */

export type NodeKind = 'pill' | 'box' | 'dashed' | 'db';

export interface ArchPhase {
  label: string;
  y: number;
  dividerY?: number;
}

export interface ArchNode {
  id: string;
  step: string;
  x: number;
  y: number;
  w: number;
  h: number;
  kind: NodeKind;
  label: string;
  sub?: string;
}

export interface ArchEdge {
  pts: Array<[number, number]>;
  label?: string;
  lx?: number;
  ly?: number;
  dashed?: boolean;
}

export interface ArchGraph {
  id: string;
  titleEn: string;
  titleAr: string;
  sub: string;
  width: number;
  height: number;
  phases: ArchPhase[];
  nodes: ArchNode[];
  edges: ArchEdge[];
}

// Verified against AhmedAbdelgelel/Relay/src/api/routes/chat.ts + responseNormalizer.ts
const relay: ArchGraph = {
  id: 'relay',
  titleEn: 'System architecture',
  titleAr: 'معمارية النظام ومسار الطلب',
  sub: 'POST /v1/chat/completions · exact + semantic cache · response normalization at the end',
  width: 980,
  height: 468,
  phases: [
    { label: 'Phase 1 · Ingress & Exact Cache (L1)', y: 24 },
    { label: 'Phase 2 · Semantic Lookup (L2)', y: 184, dividerY: 165 },
    { label: 'Phase 3 · Upstream & Normalize', y: 346, dividerY: 327 }
  ],
  nodes: [
    // Phase 1 (y = 82)
    { id: 'client', step: '1', x: 74, y: 82, w: 112, h: 56, kind: 'pill', label: 'Client', sub: 'OpenAI SDK' },
    { id: 'lane', step: '2', x: 244, y: 82, w: 146, h: 56, kind: 'box', label: 'Lane Guard', sub: 'API key · BYO cred' },
    { id: 'validator', step: '3', x: 444, y: 82, w: 158, h: 56, kind: 'box', label: 'Zod Validator', sub: 'strict · SHA-256 key' },
    { id: 'exact', step: '4', x: 656, y: 82, w: 156, h: 60, kind: 'db', label: 'Exact Cache (L1)', sub: 'Redis / LRU · !stream' },

    // Phase 2 (y = 242)
    { id: 'embed', step: '5', x: 244, y: 242, w: 148, h: 56, kind: 'box', label: 'ONNX Embed', sub: 'LRU (512) + local' },
    { id: 'vector', step: '6', x: 444, y: 242, w: 158, h: 60, kind: 'db', label: 'Vector Store (L2)', sub: 'pgvector · scoped' },
    { id: 'gate', step: '7', x: 656, y: 242, w: 156, h: 56, kind: 'box', label: 'Policy Gate', sub: '>=0.95 · lexical' },
    { id: 'reply', step: '12', x: 882, y: 242, w: 138, h: 58, kind: 'pill', label: 'Client Reply', sub: 'JSON / SSE · /metrics' },

    // Phase 3 (y = 404)
    { id: 'flight', step: '8', x: 244, y: 404, w: 148, h: 56, kind: 'box', label: 'Single-Flight', sub: '50 misses -> 1 call' },
    { id: 'providers', step: '9', x: 444, y: 404, w: 158, h: 56, kind: 'dashed', label: 'LLM Providers', sub: 'fallback + breaker' },
    { id: 'normalizer', step: '10', x: 656, y: 404, w: 170, h: 56, kind: 'box', label: 'Response Normalizer', sub: 'markdown · raw reason' },
    { id: 'cachewrite', step: '11', x: 882, y: 404, w: 138, h: 56, kind: 'box', label: 'Cache Fill', sub: 'save L1 + L2' }
  ],
  edges: [
    { pts: [[130, 82], [171, 82]] },
    { pts: [[317, 82], [365, 82]] },
    { pts: [[523, 82], [578, 82]], label: 'key', lx: 551, ly: 70 },
    { pts: [[734, 82], [882, 82], [882, 213]], label: 'L1 HIT', lx: 814, ly: 70 },
    { pts: [[656, 112], [656, 144], [244, 144], [244, 214]], label: 'L1 miss (fail-open)', lx: 448, ly: 133, dashed: true },

    { pts: [[318, 242], [365, 242]], label: 'vec', lx: 342, ly: 230 },
    { pts: [[523, 242], [578, 242]], label: 'top-k', lx: 551, ly: 230 },
    { pts: [[734, 242], [813, 242]], label: 'L2 HIT', lx: 774, ly: 230 },
    { pts: [[656, 270], [656, 304], [244, 304], [244, 376]], label: 'miss / reject', lx: 448, ly: 293, dashed: true },

    { pts: [[318, 404], [365, 404]], label: '1 req', lx: 342, ly: 392 },
    { pts: [[523, 404], [571, 404]], label: 'raw', lx: 547, ly: 392 },
    { pts: [[741, 404], [813, 404]], label: 'clean', lx: 777, ly: 392 },
    { pts: [[882, 376], [882, 271]], label: 'reply', lx: 910, ly: 324 }
  ]
};

// Verified against AhmedAbdelgelel/Cache-engine (app.js, cacheService, zsetService, LRUCache, ZSet)
const cache: ArchGraph = {
  id: 'smart-cache-engine',
  titleEn: 'System architecture',
  titleAr: 'معمارية النظام ومسار العمليات',
  sub: 'Express REST API · /cache (LRU + StampedeGuard + TTL + Memory) & /zset (Sorted Sets)',
  width: 980,
  height: 468,
  phases: [
    { label: 'Phase 1 · Request & Core Lookup', y: 24 },
    { label: 'Phase 2 · Guard, LRU & Cap', y: 184, dividerY: 165 },
    { label: 'Phase 3 · ZSet, Expiry & Metrics', y: 346, dividerY: 327 }
  ],
  nodes: [
    // Phase 1 (y = 82)
    { id: 'client', step: '1', x: 74, y: 82, w: 112, h: 56, kind: 'pill', label: 'HTTP Client', sub: 'REST requests' },
    { id: 'express', step: '2', x: 244, y: 82, w: 144, h: 56, kind: 'box', label: 'Express Server', sub: '/cache · /zset' },
    { id: 'cachesvc', step: '3', x: 442, y: 82, w: 150, h: 56, kind: 'box', label: 'cacheService', sub: 'validate · CRUD' },
    { id: 'lru', step: '4', x: 648, y: 82, w: 150, h: 56, kind: 'box', label: 'LRUCache', sub: 'get · set · lazy TTL' },
    { id: 'hashmap', step: '5', x: 868, y: 82, w: 154, h: 60, kind: 'db', label: 'Hash Map', sub: 'key -> {entry, node}' },

    // Phase 2 (y = 242)
    { id: 'stampede', step: '6', x: 442, y: 242, w: 156, h: 56, kind: 'box', label: 'StampedeGuard', sub: 'dedup /cache/fetch' },
    { id: 'dbllist', step: '7', x: 648, y: 242, w: 156, h: 60, kind: 'db', label: 'DoublyLinkedList', sub: 'HEAD <-> TAIL O(1)' },
    { id: 'memory', step: '8', x: 868, y: 242, w: 154, h: 56, kind: 'box', label: 'MemoryTracker', sub: 'byte cap -> evict' },

    // Phase 3 (y = 404)
    { id: 'zsetsvc', step: '3b', x: 244, y: 404, w: 146, h: 56, kind: 'box', label: 'zsetService', sub: 'Map<name, ZSet>' },
    { id: 'zset', step: '4b', x: 442, y: 404, w: 162, h: 60, kind: 'db', label: 'ZSet Store', sub: 'Map + lazy-sort array' },
    { id: 'expiry', step: '9', x: 648, y: 404, w: 162, h: 56, kind: 'box', label: 'ExpirationManager', sub: '1s unref() sweep' },
    { id: 'metrics', step: '10', x: 868, y: 404, w: 154, h: 60, kind: 'db', label: 'Metrics', sub: 'p50/p95/p99 reservoir' }
  ],
  edges: [
    { pts: [[130, 82], [172, 82]] },
    { pts: [[316, 82], [367, 82]], label: '/cache', lx: 341, ly: 70 },
    { pts: [[244, 110], [244, 376]], label: '/zset', lx: 218, ly: 242 },
    { pts: [[317, 404], [361, 404]], label: 'ZADD', lx: 339, ly: 392 },

    { pts: [[517, 82], [573, 82]], label: 'get/set', lx: 545, ly: 70 },
    { pts: [[442, 110], [442, 214]], label: '/fetch', lx: 416, ly: 148, dashed: true },
    { pts: [[520, 242], [552, 242], [552, 98], [573, 98]], label: '1 load', lx: 552, ly: 170, dashed: true },

    { pts: [[723, 82], [791, 82]], label: 'O(1)', lx: 757, ly: 70 },
    { pts: [[648, 110], [648, 212]], label: 'toHead', lx: 616, ly: 150 },
    { pts: [[686, 110], [686, 144], [868, 144], [868, 214]], label: 'add bytes', lx: 780, ly: 133 },
    { pts: [[791, 242], [726, 242]], label: 'popTail', lx: 759, ly: 230, dashed: true },

    { pts: [[648, 376], [648, 272]], label: 'evict TTL', lx: 612, ly: 316, dashed: true },
    { pts: [[729, 404], [791, 404]], label: 'expired', lx: 760, ly: 392, dashed: true },
    { pts: [[868, 270], [868, 374]], label: 'usage', lx: 896, ly: 316, dashed: true }
  ]
};

// Verified against Mo7ammedd/epub-to-pdf/index.js
const epub: ArchGraph = {
  id: 'epub-to-pdf',
  titleEn: 'System architecture',
  titleAr: 'معمارية التحويل وخط المعالجة',
  sub: 'Fixed-layout 1:1 Chromium renderer · numeric XHTML sort · Amiri font injection',
  width: 980,
  height: 342,
  phases: [
    { label: 'Phase 1 · Unpack, Discover & Lock Size', y: 26 },
    { label: 'Phase 2 · Render, Merge & Cleanup', y: 204, dividerY: 184 }
  ],
  nodes: [
    // Phase 1 (y = 88)
    { id: 'input', step: '1', x: 78, y: 88, w: 118, h: 56, kind: 'pill', label: 'CLI Input', sub: '.epub / --batch' },
    { id: 'unzip', step: '2', x: 256, y: 88, w: 148, h: 56, kind: 'box', label: 'unzipEpub()', sub: 'extract -> tmp dir' },
    { id: 'discover', step: '3', x: 454, y: 88, w: 158, h: 56, kind: 'box', label: 'findContentDir()', sub: 'XHTML numeric sort' },
    { id: 'viewport', step: '4', x: 662, y: 88, w: 162, h: 56, kind: 'box', label: 'Viewport Detect', sub: '<meta> w×h · 1:1' },
    { id: 'output', step: '8', x: 878, y: 88, w: 142, h: 56, kind: 'pill', label: 'Output PDF', sub: 'verified exact w×h' },

    // Phase 2 (y = 266)
    { id: 'cleanup', step: '9', x: 256, y: 266, w: 154, h: 60, kind: 'db', label: 'Temp Cleanup', sub: 'finally: rm tmpDir' },
    { id: 'fonts', step: '5', x: 454, y: 266, w: 164, h: 56, kind: 'box', label: 'Amiri + Print CSS', sub: 'base64 @font-face' },
    { id: 'puppeteer', step: '6', x: 662, y: 266, w: 162, h: 56, kind: 'box', label: 'Puppeteer Loop', sub: 'each page -> page.pdf' },
    { id: 'merger', step: '7', x: 878, y: 266, w: 146, h: 56, kind: 'box', label: 'pdf-lib Merger', sub: 'copyPages in order' }
  ],
  edges: [
    { pts: [[137, 88], [182, 88]] },
    { pts: [[330, 88], [375, 88]], label: 'tmp', lx: 353, ly: 76 },
    { pts: [[256, 116], [256, 236]], label: 'finally: rm', lx: 214, ly: 166, dashed: true },
    { pts: [[533, 88], [581, 88]], label: 'files[0]', lx: 557, ly: 76 },
    { pts: [[662, 116], [662, 238]], label: 'lock w×h', lx: 702, ly: 166 },
    { pts: [[536, 266], [581, 266]], label: 'inject', lx: 558, ly: 254 },
    { pts: [[743, 266], [805, 266]], label: 'buffers[]', lx: 774, ly: 254 },
    { pts: [[878, 238], [878, 116]], label: 'write', lx: 904, ly: 166 }
  ]
};

// Verified against Amen Stories backend architecture
const amen: ArchGraph = {
  id: 'amen-stories',
  titleEn: 'System architecture',
  titleAr: 'معمارية الطلبات والتنفيذ',
  sub: 'Idempotent Stripe webhooks · Orders FSM · Studio RBAC · async EPUB worker',
  width: 980,
  height: 342,
  phases: [
    { label: 'Phase 1 · Checkout, Webhook & Order State', y: 26 },
    { label: 'Phase 2 · Studio Artwork & Delivery', y: 204, dividerY: 184 }
  ],
  nodes: [
    // Phase 1 (y = 88)
    { id: 'cart', step: '1', x: 78, y: 88, w: 118, h: 56, kind: 'pill', label: 'Storefront', sub: 'cart · i18n · child' },
    { id: 'stripe', step: '2', x: 254, y: 88, w: 142, h: 56, kind: 'dashed', label: 'Stripe', sub: 'Checkout session' },
    { id: 'webhook', step: '3', x: 456, y: 88, w: 152, h: 56, kind: 'box', label: 'Stripe Webhook', sub: 'HMAC verified' },
    { id: 'orders', step: '4', x: 672, y: 88, w: 154, h: 60, kind: 'db', label: 'Orders FSM', sub: 'idempotent DB' },
    { id: 'worker', step: '7', x: 882, y: 88, w: 142, h: 56, kind: 'box', label: 'EPUB Worker', sub: 'async builder' },

    // Phase 2 (y = 266)
    { id: 'rbac', step: '5', x: 456, y: 266, w: 152, h: 56, kind: 'box', label: 'Studio RBAC', sub: 'ADMIN / ARTIST' },
    { id: 'artist', step: '6', x: 672, y: 266, w: 154, h: 56, kind: 'box', label: 'Artist Queue', sub: 'custom artwork' },
    { id: 'delivery', step: '8', x: 882, y: 266, w: 142, h: 56, kind: 'pill', label: 'Delivery', sub: 'EPUB + upkeep cron' }
  ],
  edges: [
    { pts: [[137, 88], [183, 88]], label: 'pay', lx: 160, ly: 76 },
    { pts: [[325, 88], [380, 88]], label: 'signed', lx: 353, ly: 76 },
    { pts: [[532, 88], [595, 88]], label: 'upsert', lx: 564, ly: 76 },
    { pts: [[749, 88], [811, 88]], label: 'enqueue', lx: 780, ly: 76 },
    { pts: [[882, 116], [882, 238]], label: 'EPUB', lx: 908, ly: 166 },
    { pts: [[636, 118], [636, 156], [456, 156], [456, 238]], label: 'assign order', lx: 546, ly: 145, dashed: true },
    { pts: [[532, 266], [595, 266]], label: 'scoped', lx: 564, ly: 254 },
    { pts: [[686, 238], [686, 118]], label: 'approved art', lx: 736, ly: 166, dashed: true }
  ]
};

export const graphs: Record<string, ArchGraph> = {
  relay,
  'smart-cache-engine': cache,
  'epub-to-pdf': epub,
  'amen-stories': amen
};

export const getGraph = (slug: string): ArchGraph | undefined => graphs[slug];
