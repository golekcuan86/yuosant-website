#!/usr/bin/env node
/*
 * Yuosant — generator SEO statis
 *
 * 1. Membuat satu halaman HTML statis per artikel Journal: journal/<slug>.html
 *    (disajikan Cloudflare Pages sebagai /journal/<slug>). Isi artikel sudah ada
 *    di HTML awal, lengkap dengan title, description, canonical, Open Graph, dan
 *    JSON-LD. article.js tetap merender ulang tampilan yang sama di browser.
 * 2. Membuat sitemap.xml di root situs.
 *
 * Jalankan dari root repo setiap kali journal/assets/js/data.js berubah:
 *   node scripts/build-seo.mjs
 */
import { readFileSync, writeFileSync, readdirSync, unlinkSync } from 'node:fs';
import vm from 'node:vm';

const ORIGIN = 'https://yuosant.com';
const GENERATED_MARK = '<!-- generated-by: scripts/build-seo.mjs -->';

/* ---------- Muat data Journal tanpa browser ---------- */
const sandbox = {};
sandbox.window = sandbox; // di browser, window adalah objek global
vm.createContext(sandbox);
vm.runInContext(readFileSync('journal/assets/js/data.js', 'utf8'), sandbox);
const data = sandbox.YJ.data;
const articles = data.articles;

const RESERVED = new Set(['index', 'about', 'articles', 'article', 'contact', '404']);
for (const a of articles) {
  if (!/^[a-z0-9-]+$/.test(a.slug)) throw new Error('Slug tidak valid: ' + a.slug);
  if (RESERVED.has(a.slug)) throw new Error('Slug bentrok dengan halaman Journal: ' + a.slug);
}

const esc = (s) => String(s ?? '')
  .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const strip = (s) => String(s ?? '').replace(/<[^>]*>/g, '');
const jsonLd = (obj) => JSON.stringify(obj).replace(/</g, '\\u003c');

/* Blok isi: sama dengan renderBlock() di article.js (isi data milik redaksi sendiri) */
function renderBlock(b) {
  if (b.t === 'h2') return '<h2>' + b.x + '</h2>';
  if (b.t === 'quote') return '<blockquote><p>“' + b.x + '”</p>' + (b.cite ? '<footer>— ' + b.cite + '</footer>' : '') + '</blockquote>';
  if (b.t === 'list') return '<ul>' + b.items.map((it) => '<li>' + it + '</li>').join('') + '</ul>';
  if (b.t === 'img') return '<figure><img src="' + b.src + '" alt="' + esc(b.alt) + '" loading="lazy"><figcaption>' + (b.caption || '') + '</figcaption></figure>';
  return '<p>' + b.x + '</p>';
}

const author = (key) => data.authors[key] || { name: 'Redaksi', role: 'Tim Yuosant' };
const catLabel = (key) => (data.categories[key] || {}).label || key;
const fmtDate = (iso) => new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' })
  .format(new Date(iso + 'T00:00:00'));

/* ---------- Halaman artikel ---------- */
const template = readFileSync('journal/article.html', 'utf8');
if (!template.includes('<div id="article-root">')) throw new Error('Template article.html berubah: #article-root tidak ditemukan');

// Hapus hasil generate lama agar artikel yang dihapus dari data.js tidak tertinggal.
for (const f of readdirSync('journal')) {
  if (!f.endsWith('.html')) continue;
  const html = readFileSync('journal/' + f, 'utf8');
  if (html.includes(GENERATED_MARK)) unlinkSync('journal/' + f);
}

for (const a of articles) {
  const url = `${ORIGIN}/journal/${a.slug}`;
  const au = author(a.author);
  const image = a.img ? `${ORIGIN}/journal/${a.img}` : `${ORIGIN}/journal/assets/img/og.jpg`;
  const title = `${a.title} — Yuosant Journal`;

  const ld = [
    {
      '@context': 'https://schema.org',
      '@type': 'Article',
      headline: strip(a.title),
      description: strip(a.excerpt),
      image: [image],
      datePublished: a.date,
      dateModified: a.updated || a.date,
      inLanguage: 'id-ID',
      articleSection: catLabel(a.category),
      keywords: (a.tags || []).join(', '),
      author: { '@type': 'Person', name: au.name },
      publisher: {
        '@type': 'Organization',
        name: 'Yuosant',
        url: ORIGIN + '/',
        logo: { '@type': 'ImageObject', url: ORIGIN + '/assets/brand/yuosant-favicon-512.png' }
      },
      mainEntityOfPage: url
    },
    {
      '@context': 'https://schema.org',
      '@type': 'BreadcrumbList',
      itemListElement: [
        { '@type': 'ListItem', position: 1, name: 'Yuosant Journal', item: ORIGIN + '/journal/' },
        { '@type': 'ListItem', position: 2, name: 'Artikel', item: ORIGIN + '/journal/articles' },
        { '@type': 'ListItem', position: 3, name: strip(a.title), item: url }
      ]
    }
  ];

  const head = [
    GENERATED_MARK,
    `  <title>${esc(title)}</title>`,
    `  <meta name="description" content="${esc(strip(a.excerpt))}">`,
    `  <link rel="canonical" href="${url}">`,
    `  <meta property="og:type" content="article">`,
    `  <meta property="og:site_name" content="Yuosant Journal">`,
    `  <meta property="og:locale" content="id_ID">`,
    `  <meta property="og:title" content="${esc(strip(a.title))}">`,
    `  <meta property="og:description" content="${esc(strip(a.excerpt))}">`,
    `  <meta property="og:url" content="${url}">`,
    `  <meta property="og:image" content="${esc(image)}">`,
    `  <meta property="article:published_time" content="${a.date}">`,
    `  <meta name="twitter:card" content="summary_large_image">`,
    `  <script type="application/ld+json">${jsonLd(ld)}</script>`,
    `  <script>window.YJ_SLUG = ${JSON.stringify(a.slug)};</script>`
  ].join('\n');

  // Konten awal untuk crawler & pengguna tanpa JS; article.js menggantinya dengan tampilan penuh.
  const body =
    `<div id="article-root">\n` +
    `      <article class="max-w-3xl mx-auto px-4 sm:px-6 pt-10 sm:pt-14 pb-16">\n` +
    `        <nav aria-label="Breadcrumb" class="font-mono text-[10px] uppercase tracking-[0.2em] text-slate-500"><a href="index.html">Beranda</a> / <a href="articles.html">Artikel</a> / <a href="articles.html?cat=${esc(a.category)}">${esc(catLabel(a.category))}</a></nav>\n` +
    `        <h1 class="mt-6 font-display font-black tracking-tight leading-[1.06] text-3xl sm:text-4xl lg:text-5xl">${a.title}</h1>\n` +
    `        <p class="mt-5 text-lg leading-relaxed text-slate-600">${a.excerpt}</p>\n` +
    `        <p class="mt-6 text-sm">Oleh ${esc(au.name)} · <time datetime="${a.date}">${fmtDate(a.date)}</time> · ${a.readTime} menit baca</p>\n` +
    (a.img ? `        <figure class="mt-8"><img src="${a.img}" alt="${esc(a.imgAlt)}" width="1200" height="800"></figure>\n` : '') +
    `        <div class="prose-article mt-10">${(a.content || []).map(renderBlock).join('')}</div>\n` +
    `      </article>\n` +
    `    </div>`;

  let html = template
    .replace(/  <title>[\s\S]*?<\/title>\n/, '')
    .replace(/  <meta name="description"[^>]*>\n/, '')
    .replace(/  <meta name="robots"[^>]*>\n/, '')
    .replace(/  <meta property="og:type"[^>]*>\n/, '')
    .replace('</head>', head + '\n</head>')
    .replace(/<div id="article-root">[\s\S]*?<\/noscript>\s*<\/div>/, body);

  if (!html.includes('window.YJ_SLUG')) throw new Error('Gagal menyisipkan head untuk ' + a.slug);
  writeFileSync(`journal/${a.slug}.html`, html);
}

/* ---------- sitemap.xml ---------- */
const newest = articles.map((a) => a.updated || a.date).sort().at(-1);
const urls = [
  { loc: '/', },
  { loc: '/journal/', lastmod: newest },
  { loc: '/journal/articles', lastmod: newest },
  { loc: '/journal/about' },
  { loc: '/journal/contact' },
  ...articles.map((a) => ({ loc: `/journal/${a.slug}`, lastmod: a.updated || a.date })),
  { loc: '/tools/' },
  { loc: '/tools/30-tools/' }
];
const sitemap =
  '<?xml version="1.0" encoding="UTF-8"?>\n' +
  '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
  urls.map((u) => `  <url><loc>${ORIGIN}${u.loc}</loc>${u.lastmod ? `<lastmod>${u.lastmod}</lastmod>` : ''}</url>`).join('\n') +
  '\n</urlset>\n';
writeFileSync('sitemap.xml', sitemap);

console.log(`OK: ${articles.length} halaman artikel, ${urls.length} URL di sitemap.xml`);
