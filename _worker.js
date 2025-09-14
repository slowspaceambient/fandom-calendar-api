// Cloudflare Pages Function (via _worker.js):
// Returns next N days of events from your public Google Calendar.
export default {
  async fetch(req, env) {
    const CAL_ID = env.CALENDAR_ID;
    const API_KEY = env.API_KEY;
    const DEFAULT_DAYS = 7;

    const url = new URL(req.url);
    const days = clampInt(url.searchParams.get("days"), 1, 31, DEFAULT_DAYS);

    const now = new Date();
    const timeMin = now.toISOString();
    const timeMax = new Date(now.getTime() + days * 24 * 3600 * 1000).toISOString();

    const gcal = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(CAL_ID)}/events`);
    gcal.searchParams.set("timeMin", timeMin);
    gcal.searchParams.set("timeMax", timeMax);
    gcal.searchParams.set("singleEvents", "true");
    gcal.searchParams.set("orderBy", "startTime");
    gcal.searchParams.set("key", API_KEY);

    const upstream = await fetch(gcal.toString());
    if (!upstream.ok) {
      return j({ error: "upstream_error", status: upstream.status }, 502);
    }
    const data = await upstream.json();

    const items = (data.items || [])
      .filter(e => e.status !== "cancelled")
      .map(e => {
        const startISO = e.start?.dateTime || (e.start?.date ? e.start.date + "T00:00:00Z" : null);
        const endISO   = e.end?.dateTime   || (e.end?.date   ? e.end.date   + "T00:00:00Z" : null);
        const locRaw = e.location || "";
        const locUrl = looksLikeUrl(locRaw) ? normalizeUrl(locRaw) : null;

        return {
          id: e.id,
          title: e.summary || "(Untitled event)",
          start: startISO,
          end: endISO,
          htmlLink: e.htmlLink,
          location: locRaw,
          locationUrl: locUrl,
          platform: locUrl ? platformFromHost(locUrl) : null
        };
      });

    return new Response(JSON.stringify({ items }), {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Cache-Control": "public, max-age=60",
        "Access-Control-Allow-Origin": "*"
      }
    });
  }
};

function j(obj, status=200){ return new Response(JSON.stringify(obj), { status, headers: {"Content-Type":"application/json"} }); }
function clampInt(v, min, max, def){ const n = parseInt(v,10); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; }
function looksLikeUrl(s){ return /^https?:\/\//i.test(s) || /^[a-z0-9.-]+\.[a-z]{2,}([/:].*)?$/i.test(s || ""); }
function normalizeUrl(s){ return /^https?:\/\//i.test(s) ? s : "https://" + s.trim(); }
function platformFromHost(u){
  try {
    const host = new URL(u).hostname.replace(/^www\./,'');
    if (host.includes("youtube.com") || host.includes("youtu.be")) return "YouTube";
    if (host.includes("patreon.com")) return "Patreon";
    if (host.includes("discord.com") || host.includes("discord.gg")) return "Discord";
    return host;
  } catch { return null; }
}
