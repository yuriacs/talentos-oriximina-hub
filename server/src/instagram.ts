// Lê o título (legenda) e a imagem de uma postagem pública do Instagram.
// Usa as metatags da página do post e, se faltar algo, a página oficial
// de incorporação (/embed/captioned/), feita para exibir posts em outros sites.

const TITLE_MAX = 140;
const TIMEOUT_MS = 10_000;
const MONTHS: Record<string, number> = {
  january: 0, february: 1, march: 2, april: 3, may: 4, june: 5, july: 6,
  august: 7, september: 8, october: 9, november: 10, december: 11,
};

/** Aceita só links de post/reel do Instagram e devolve o link canônico. */
export function parseInstagramUrl(raw: string): { url: string; code: string } | null {
  let u: URL;
  try {
    u = new URL(raw.trim());
  } catch {
    return null;
  }
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
  if (!/^(www\.|m\.)?instagram\.com$/i.test(u.hostname)) return null;
  const m = u.pathname.match(/^\/(?:[A-Za-z0-9._]+\/)?(p|reel|reels|tv)\/([A-Za-z0-9_-]{5,64})/);
  if (!m) return null;
  const kind = m[1] === 'reels' ? 'reel' : m[1];
  return { url: `https://www.instagram.com/${kind}/${m[2]}/`, code: m[2] };
}

export function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&');
}

function metaContent(html: string, prop: string): string | null {
  const re = new RegExp(
    `<meta[^>]+(?:property|name)=["']${prop}["'][^>]*content=["']([^"']*)["']`
      + `|<meta[^>]+content=["']([^"']*)["'][^>]*(?:property|name)=["']${prop}["']`,
    'i',
  );
  const m = html.match(re);
  const v = m?.[1] ?? m?.[2];
  return v ? decodeEntities(v) : null;
}

/** Legenda de textos como `Perfil on Instagram: "legenda"`. */
function captionFrom(text: string | null): string | null {
  if (!text) return null;
  const start = text.indexOf(': "');
  if (start < 0) return null;
  const end = text.lastIndexOf('"');
  return end > start + 3 ? text.slice(start + 3, end).trim() : null;
}

/** Primeira linha útil da legenda (que não seja só hashtags), cortada numa palavra inteira. */
export function titleFromCaption(caption: string): string {
  const line = caption
    .split(/\r?\n/)
    .map((l) => l.trim())
    .find((l) => l.replace(/[#@]\S+/g, '').trim().length > 0) ?? caption.trim();
  if (line.length <= TITLE_MAX) return line;
  const cut = line.slice(0, TITLE_MAX);
  const space = cut.lastIndexOf(' ');
  return `${(space > 60 ? cut.slice(0, space) : cut).trim()}…`;
}

function dateFrom(description: string | null): string | null {
  const m = description?.match(/ on ([A-Za-z]+) (\d{1,2}), (\d{4})/);
  if (!m) return null;
  const month = MONTHS[m[1].toLowerCase()];
  if (month === undefined) return null;
  return new Date(Date.UTC(Number(m[3]), month, Number(m[2]), 12)).toISOString();
}

export interface InstagramPost { caption: string | null; image: string | null; publishedAt: string | null }

/** Extrai legenda, imagem e data do HTML da página do post. */
export function readPostPage(html: string): InstagramPost {
  const description = metaContent(html, 'og:description');
  return {
    caption: captionFrom(metaContent(html, 'og:title')) ?? captionFrom(description),
    image: metaContent(html, 'og:image'),
    publishedAt: dateFrom(description),
  };
}

/** Extrai legenda e imagem do HTML da página de incorporação. */
export function readEmbedPage(html: string): Pick<InstagramPost, 'caption' | 'image'> {
  const img = html.match(/class="EmbeddedMediaImage"[^>]*src="([^"]+)"/)
    ?? html.match(/<img[^>]+src="([^"]+)"[^>]*class="EmbeddedMediaImage"/);
  const cap = html.match(/<div class="Caption">([\s\S]*?)<div class="CaptionComments">/);
  const caption = cap
    ? decodeEntities(
      cap[1]
        .replace(/<br\s*\/?>/gi, '\n')
        .replace(/<a[^>]*class="CaptionUsername"[^>]*>[\s\S]*?<\/a>/i, '')
        .replace(/<[^>]+>/g, ''),
    ).trim() || null
    : null;
  return { caption, image: img ? decodeEntities(img[1]) : null };
}

/** A imagem só é baixada se vier do CDN do Instagram/Facebook. */
export function isInstagramCdn(raw: string): boolean {
  try {
    const u = new URL(raw);
    return u.protocol === 'https:' && /(^|\.)(cdninstagram\.com|fbcdn\.net)$/i.test(u.hostname);
  } catch {
    return false;
  }
}

async function fetchText(url: string): Promise<string | null> {
  try {
    const res = await fetch(url, {
      headers: { Accept: 'text/html', 'Accept-Language': 'pt-BR,pt;q=0.9,en;q=0.8' },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    return res.ok ? await res.text() : null;
  } catch {
    return null;
  }
}

/** Busca a postagem no Instagram (página do post e, se preciso, a de incorporação). */
export async function fetchInstagramPost(postUrl: string): Promise<InstagramPost> {
  const page = await fetchText(postUrl);
  const post: InstagramPost = page ? readPostPage(page) : { caption: null, image: null, publishedAt: null };
  if (!post.caption || !post.image) {
    const embed = await fetchText(`${postUrl}embed/captioned/`);
    if (embed) {
      const e = readEmbedPage(embed);
      post.caption ??= e.caption;
      post.image ??= e.image;
    }
  }
  return post;
}

/** Baixa a imagem do CDN do Instagram (até maxBytes). */
export async function downloadImage(url: string, maxBytes: number): Promise<{ bytes: Buffer; type: string } | null> {
  if (!isInstagramCdn(url)) return null;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    const type = (res.headers.get('content-type') ?? '').split(';')[0].trim();
    if (!res.ok || !type.startsWith('image/')) return null;
    if (Number(res.headers.get('content-length') ?? 0) > maxBytes) return null;
    const bytes = Buffer.from(await res.arrayBuffer());
    return bytes.byteLength <= maxBytes ? { bytes, type } : null;
  } catch {
    return null;
  }
}
