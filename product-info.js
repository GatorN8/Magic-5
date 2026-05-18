module.exports = async function handler(req, res) {
  try {
    const raw = req.query.url;
    if (!raw) return res.status(400).json({ error: 'Missing url' });
    const url = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
    const parsed = new URL(url);
    if (!['http:', 'https:'].includes(parsed.protocol)) return res.status(400).json({ error: 'Bad url' });

    const host = parsed.hostname.replace(/^www\./, '').toLowerCase();
    const source = host.includes('penguinmagic') ? 'Penguin Magic'
      : host.includes('alakazam') ? 'Alakazam'
      : host.includes('vanishingincmagic') ? 'Vanishing Inc.'
      : host.includes('theory11') ? 'Theory11'
      : host.includes('ellusionist') ? 'Ellusionist'
      : host.includes('murphysmagic') ? "Murphy's Magic"
      : host;

    const clean = (s='') => String(s).replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/\s+/g, ' ').trim();
    const money = (v) => {
      if (v == null || v === '') return '';
      let n = String(v).replace(/[^0-9.]/g, '');
      if (!n) return '';
      // Shopify often stores cents.
      if (/^\d+$/.test(n) && Number(n) > 999) n = (Number(n) / 100).toFixed(2);
      return '$' + Number(n).toFixed(2);
    };

    let title = '', creator = '', price = '', image = '';

    // Shopify product JSON endpoint works on many magic shops.
    try {
      const jsUrl = `${parsed.origin}${parsed.pathname.replace(/\/$/, '')}.js`;
      const jr = await fetch(jsUrl, { redirect: 'follow', headers: { 'user-agent': 'Mozilla/5.0 MagicHQ' } });
      if (jr.ok && /json/i.test(jr.headers.get('content-type') || '')) {
        const j = await jr.json();
        title = clean(j.title || '');
        creator = clean(j.vendor || '');
        price = money(j.price || j.variants?.[0]?.price);
        image = j.featured_image || j.images?.[0] || '';
      }
    } catch (_) {}

    const r = await fetch(url, {
      redirect: 'follow',
      headers: {
        'user-agent': 'Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X) AppleWebKit/605.1.15 MagicHQ',
        'accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
      }
    });
    const html = await r.text();

    function meta(name) {
      const esc = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const patterns = [
        new RegExp(`<meta[^>]+(?:property|name|itemprop)=["']${esc}["'][^>]+content=["']([^"']+)["']`, 'i'),
        new RegExp(`<meta[^>]+content=["']([^"']+)["'][^>]+(?:property|name|itemprop)=["']${esc}["']`, 'i')
      ];
      for (const p of patterns) { const m = html.match(p); if (m) return clean(m[1]); }
      return '';
    }
    const first = (...xs) => xs.find(Boolean) || '';

    title = first(title, meta('og:title'), meta('twitter:title'), meta('title'));
    if (!title) {
      const m = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
      title = m ? clean(m[1]) : '';
    }
    title = title.replace(/\s+[|–-]\s+(Penguin Magic|Alakazam Magic|Alakazam|Vanishing Inc\.?|Theory11|Ellusionist).*$/i, '').trim();

    price = first(price, money(meta('product:price:amount')), money(meta('og:price:amount')), money(meta('price')), money(meta('twitter:data1')));
    image = first(image, meta('og:image'), meta('twitter:image'));

    if (!price) {
      const jsonLd = [...html.matchAll(/<script[^>]+type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)].map(m => m[1]);
      for (const rawJson of jsonLd) {
        try {
          const data = JSON.parse(rawJson.trim());
          const stack = Array.isArray(data) ? [...data] : [data];
          while (stack.length) {
            const x = stack.shift();
            if (!x || typeof x !== 'object') continue;
            if (!title && x.name) title = clean(x.name);
            if (!creator && (x.brand?.name || x.author?.name)) creator = clean(x.brand?.name || x.author?.name);
            if (x.offers) stack.push(...(Array.isArray(x.offers) ? x.offers : [x.offers]));
            if (x.price) { price = money(x.price); break; }
            if (x.lowPrice) { price = money(x.lowPrice); break; }
            for (const v of Object.values(x)) if (v && typeof v === 'object') stack.push(v);
          }
        } catch (_) {}
        if (price) break;
      }
    }
    if (!price) {
      const m = html.match(/(?:class|id)=["'][^"']*(?:price|money|amount)[^"']*["'][^>]*>[\s\S]{0,140}?\$\s*([0-9]+(?:\.[0-9]{2})?)/i)
             || html.match(/\$\s*([0-9]+(?:\.[0-9]{2})?)/);
      if (m) price = money(m[1]);
    }

    const by = title.match(/(.+?)\s+by\s+(.+)$/i);
    if (by) { title = by[1].trim(); creator = by[2].trim(); }

    const combo = `${title} ${creator}`;
    const category = /coin|dollar|penny|quarter|scotch|soda|shell|flipper|okito|karate|purse/i.test(combo) ? 'Coin magic'
      : /deck|card|bicycle|monte|aces|oil|water|brainwave|marked/i.test(combo) ? 'Card magic'
      : /mental|prediction|brain|bwave|b'wave|photo|lucid|horoscope/i.test(combo) ? 'Mentalism'
      : /fire|flame|burn|ignite/i.test(combo) ? 'Fire / Visual'
      : /sponge/i.test(combo) ? 'Sponge / Kids'
      : /ring|band|elastic/i.test(combo) ? 'Ring / Rubber band'
      : 'General magic';

    const best = category.includes('Fire') ? 'Adults, controlled settings'
      : category.includes('Coin') ? 'Close-up, casual'
      : category.includes('Card') ? 'Close-up, casual'
      : category.includes('Mentalism') ? 'Adults, family, close-up'
      : 'Close-up, family, casual';

    res.setHeader('Cache-Control', 's-maxage=3600, stale-while-revalidate=86400');
    return res.status(200).json({ name: title, creator, source, price, category, best, url, image });
  } catch (e) {
    return res.status(500).json({ error: e.message || 'Failed to fetch product info' });
  }
}
