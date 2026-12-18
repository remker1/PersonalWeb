/* Copyright (c) 2026 Sihan Liu / remker1. All rights reserved. */
// POST /api/visits         — public: record one page load ({ site: "main" | "testers" })
// GET  /api/visits?cron=1   — send the previous day's visitor summary to Discord.
//                             Vercel Cron authenticates with `Authorization: Bearer <CRON_SECRET>`;
//                             the admin Bearer token also works for manual triggers.

import { getSupabase, setCors, isAdmin, sendDailyVisitorsReport } from "./_lib.js";
import { createHash } from "node:crypto";

// The visitor's timezone. "Midnight" and the daily bucket are computed here.
const TZ = "America/Regina";

// Visit date (YYYY-MM-DD) in the configured timezone. en-CA formats as YYYY-MM-DD.
function dateInTz(d = new Date()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(d);
}

// The calendar day that just ended at local midnight — what a 00:00 report covers.
function previousDate(todayStr) {
  const d = new Date(`${todayStr}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
}

function clientIp(req) {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff) return xff.split(",")[0].trim();
  return req.headers["x-real-ip"] || req.socket?.remoteAddress || "";
}

const BOT_RE = /bot|crawl|spider|slurp|bingpreview|facebookexternalhit|headless|monitor|probe/i;

export default async function handler(req, res) {
  setCors(res);
  if (req.method === "OPTIONS") return res.status(200).end();

  // ── GET: daily report (Vercel Cron, or an admin manual trigger) ──
  if (req.method === "GET") {
    const secret = process.env.CRON_SECRET || "";
    const auth = req.headers["authorization"] || "";
    const cronOk = secret && auth === `Bearer ${secret}`;
    if (!cronOk && !isAdmin(req)) {
      return res.status(401).json({ error: "Unauthorized" });
    }

    // Allow ?date=YYYY-MM-DD to re-send a specific day (admin convenience).
    const date = /^\d{4}-\d{2}-\d{2}$/.test(req.query.date || "")
      ? req.query.date
      : previousDate(dateInTz());

    const supabase = getSupabase();
    const { data, error } = await supabase.rpc("daily_visit_stats", { target: date });
    if (error) return res.status(500).json({ error: error.message });

    const pick = (site) => {
      const row = data?.find((r) => r.site === site);
      return { visitors: Number(row?.visitors || 0), views: Number(row?.views || 0) };
    };
    const main = pick("main");
    const testers = pick("testers");
    const delivered = await sendDailyVisitorsReport({ date, main, testers });
    return res.status(200).json({ date, main, testers, delivered });
  }

  // ── POST: record one page load ──────────────────────────────────
  if (req.method === "POST") {
    const raw = req.body?.site;
    const site = raw === "testers" ? "testers" : raw === "main" ? "main" : null;
    if (!site) return res.status(400).json({ error: "Invalid site" });

    const ua = req.headers["user-agent"] || "";
    if (BOT_RE.test(ua)) return res.status(202).json({ ok: true, skipped: "bot" });

    const visit_date = dateInTz();
    const ip = clientIp(req);
    // Date in the hash → it rotates daily, so visitors can't be tracked across
    // days and no raw IP is ever stored. Dedup is therefore per-day.
    const visitor_hash = createHash("sha256")
      .update(`${ip}|${ua}|${visit_date}|remker1-visits`)
      .digest("hex")
      .slice(0, 32);

    const supabase = getSupabase();
    const { error } = await supabase.from("visits").insert({ site, visit_date, visitor_hash });
    if (error) return res.status(500).json({ error: error.message });
    return res.status(201).json({ ok: true });
  }

  return res.status(405).json({ error: "Method not allowed" });
}
