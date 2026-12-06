// Injected on demand into the active tab via chrome.scripting.executeScript.
// Runs in the page's isolated world, reads the DOM, and returns a plain object.
// The file's final expression is what executeScript hands back to the popup.
//
// To support a new site: add an adapter object { id, match, extract } to ADAPTERS.
(() => {
  // ---- shared helpers -----------------------------------------------------
  const txt = (sel, root = document) => root.querySelector(sel)?.textContent?.trim() || null;
  const attr = (sel, name, root = document) => root.querySelector(sel)?.getAttribute(name) || null;
  const meta = (prop) =>
    attr(`meta[property="${prop}"]`, "content") || attr(`meta[name="${prop}"]`, "content");

  const toNumber = (s) => {
    if (!s) return null;
    const m = String(s).replace(/,/g, "").match(/-?\d+(\.\d+)?/);
    return m ? Number(m[0]) : null;
  };
  const priceFrom = (s) => {
    if (!s) return null;
    const m = String(s).match(/\$\s?([\d,]+(?:\.\d{2})?)/);
    return m ? toNumber(m[1]) : null;
  };
  const bedsFrom = (s) => toNumber((s || "").match(/(\d+(?:\.\d+)?)\s*(?:br|bd|beds?|bedrooms?)\b/i)?.[1]);
  const bathsFrom = (s) => toNumber((s || "").match(/(\d+(?:\.\d+)?)\s*(?:ba|baths?|bathrooms?)\b/i)?.[1]);
  const sqftFrom = (s) => {
    const n = toNumber((s || "").match(/([\d,]+)\s*(?:ft2|sq\s?ft|sqft|square feet)\b/i)?.[1]);
    return n ? Math.round(n) : null;
  };
  const jsonLd = () => {
    const out = [];
    for (const el of document.querySelectorAll('script[type="application/ld+json"]')) {
      try {
        const v = JSON.parse(el.textContent);
        Array.isArray(v) ? out.push(...v) : out.push(v);
      } catch { /* ignore malformed blocks */ }
    }
    return out;
  };

  // ---- adapters -----------------------------------------------------------
  const craigslist = {
    id: "craigslist",
    match: (h) => /craigslist\.org$/.test(h),
    extract: () => {
      const attrsText = [...document.querySelectorAll(".attrgroup span, .mapAndAttrs .attr")]
        .map((e) => e.textContent.trim())
        .join(" | ");
      const title = txt("#titletextonly") || meta("og:title");
      return {
        source: "craigslist",
        source_id: location.pathname.match(/(\d+)\.html/)?.[1] || null,
        url: location.href.split("?")[0],
        title,
        price: priceFrom(txt(".price")) ?? priceFrom(title),
        location: txt(".mapaddress") || txt("h2.street-address") || null,
        beds: bedsFrom(attrsText),
        baths: bathsFrom(attrsText),
        sqft: sqftFrom(attrsText),
        image_url:
          attr(".slide.first img", "src") ||
          attr("#thumbs a", "href") ||
          meta("og:image"),
        description: (txt("#postingbody") || "").replace(/^QR Code.*?\n/i, "").slice(0, 4000)
      };
    }
  };

  const facebook = {
    id: "facebook",
    match: (h) => /facebook\.com$/.test(h),
    // FB Marketplace is JS-rendered with obfuscated classes, so lean on the
    // stable og/JSON-LD metadata first and fall back to visible text.
    extract: () => {
      const ld = jsonLd().find((x) => x && (x.offers || x["@type"] === "Product")) || {};
      const ogTitle = meta("og:title");
      const ogDesc = meta("og:description");
      const body = document.body.innerText.slice(0, 6000);
      return {
        source: "facebook",
        source_id: location.pathname.match(/item\/(\d+)/)?.[1] || null,
        url: location.href.split("?")[0],
        title: ld.name || ogTitle,
        price: toNumber(ld.offers?.price) ?? priceFrom(ogTitle) ?? priceFrom(body),
        location: ld.offers?.availableAtOrFrom?.address?.addressLocality || null,
        beds: bedsFrom(ogDesc) ?? bedsFrom(body),
        baths: bathsFrom(ogDesc) ?? bathsFrom(body),
        sqft: sqftFrom(ogDesc) ?? sqftFrom(body),
        image_url: ld.image?.[0] || ld.image || meta("og:image"),
        description: (ld.description || ogDesc || "").slice(0, 4000)
      };
    }
  };

  const rew = {
    id: "rew",
    match: (h) => /(^|\.)rew\.ca$/.test(h),
    // REW serves clean JSON-LD + og: metadata and static HTML, so prefer those.
    // Works for both rentals (/rentals/<id>/…) and sales (/properties/<id>/…).
    extract: () => {
      const residence =
        jsonLd().find((x) => x && (x.address || /Residence|Place|Apartment|House/i.test(x["@type"] || ""))) || {};
      const addr = residence.address || {};
      const ogTitle = meta("og:title");
      // Visible stat chips like "3 Bed", "1 Bath", "1221 Sqft".
      const statsText = [...document.querySelectorAll("li")]
        .map((e) => e.textContent.trim())
        .filter((t) => t.length < 40 && /\b(bed|bath|sqft|sq\s?ft)\b/i.test(t))
        .join(" | ");
      const priceText =
        [...document.querySelectorAll("*")]
          .filter((e) => e.childNodes.length === 1)
          .map((e) => e.textContent.trim())
          .find((t) => /^\$[\d,]+(?:\.\d{2})?\s*(?:\/\s*month)?$/i.test(t)) || null;
      // The real listing photos live on assets-listings.rew.ca; og:image is a
      // generic share-preview placeholder, so only fall back to it.
      const listingImg = [...document.querySelectorAll("img")]
        .map((i) => i.currentSrc || i.src || i.getAttribute("data-src"))
        .find((s) => s && /assets-listings\.rew\.ca/.test(s));
      // The remarks block is the longest free-text paragraph on the page;
      // everything else (safety notice, MLS boilerplate) is much shorter.
      const description = [...document.querySelectorAll("p")]
        .map((p) => p.textContent.trim())
        .reduce((a, b) => (b.length > a.length ? b : a), "");
      return {
        source: "rew",
        source_id: location.pathname.match(/\/(?:rentals|properties)\/(\d+)/)?.[1] || null,
        url: (attr('link[rel="canonical"]', "href") || location.href).split("?")[0],
        title: residence.name || ogTitle,
        price: priceFrom(priceText) ?? priceFrom(ogTitle),
        location: [addr.addressLocality, addr.addressRegion].filter(Boolean).join(", ") || null,
        beds: bedsFrom(statsText) ?? bedsFrom(ogTitle),
        baths: bathsFrom(statsText),
        sqft: sqftFrom(statsText),
        image_url: listingImg || meta("og:image"),
        description: description.slice(0, 4000)
      };
    }
  };

  const ADAPTERS = [craigslist, facebook, rew];

  // ---- run ----------------------------------------------------------------
  const adapter = ADAPTERS.find((a) => a.match(location.hostname));
  if (!adapter) return { ok: false, reason: "unsupported_site", host: location.hostname };
  try {
    const data = adapter.extract();
    if (!data.url || !data.title) return { ok: false, reason: "no_listing_found", data };
    return { ok: true, data };
  } catch (e) {
    return { ok: false, reason: "extract_error", message: String(e?.message || e) };
  }
})();
