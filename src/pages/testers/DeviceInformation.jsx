import { useEffect, useMemo, useState } from "react";
import { useDocTitle, useT } from "./testersUtils";

/* ── collectors: everything reads locally, nothing is uploaded ── */

function detectOs() {
  const ua = navigator.userAgent || "";
  let m;
  if (/Windows NT 10/.test(ua)) return "Windows 10 / 11";
  if ((m = ua.match(/Windows NT ([\d.]+)/))) return `Windows (NT ${m[1]})`;
  if ((m = ua.match(/Mac OS X (\d+[_.]\d+(?:[_.]\d+)?)/)))
    return `macOS ${m[1].replace(/_/g, ".")}`;
  if ((m = ua.match(/Android ([\d.]+)/))) return `Android ${m[1]}`;
  if ((m = ua.match(/(?:iPhone|iPad); CPU.*OS (\d+[_]\d+(?:[_]\d+)?)/)))
    return `iOS ${m[1].replace(/_/g, ".")}`;
  if (/CrOS/.test(ua)) return "ChromeOS";
  if (/Linux|X11/.test(ua)) return "Linux";
  return navigator.platform || "—";
}

function detectBrowser() {
  const ua = navigator.userAgent || "";
  let m;
  if ((m = ua.match(/Edg\/([\d.]+)/))) return `Edge ${m[1]}`;
  if ((m = ua.match(/OPR\/([\d.]+)/))) return `Opera ${m[1]}`;
  if ((m = ua.match(/Firefox\/([\d.]+)/))) return `Firefox ${m[1]}`;
  if ((m = ua.match(/Chrome\/([\d.]+)/))) return `Chrome ${m[1]}`;
  if ((m = ua.match(/Version\/([\d.]+).*Safari/))) return `Safari ${m[1]}`;
  return ua.slice(0, 60) || "—";
}

function detectGpu() {
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl") || canvas.getContext("experimental-webgl");
    if (!gl) return null;
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const renderer = dbg
      ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)
      : gl.getParameter(gl.RENDERER);
    return renderer || null;
  } catch {
    return null;
  }
}

function formatBytes(bytes) {
  if (!Number.isFinite(bytes) || bytes < 0) return null;
  const units = ["B", "KB", "MB", "GB", "TB"];
  let i = 0;
  let v = bytes;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(v >= 10 || i === 0 ? 0 : 1)} ${units[i]}`;
}

export default function DeviceInformation() {
  const t = useT();
  useDocTitle(t("device"));

  const [extra, setExtra] = useState({
    architecture: null,
    model: null,
    platformVersion: null,
    storage: null,
    cameras: null,
    microphones: null,
    speakers: null,
  });
  const [copied, setCopied] = useState(false);

  // Synchronous, always-available readings.
  const base = useMemo(() => {
    const nav = navigator;
    const conn =
      nav.connection || nav.mozConnection || nav.webkitConnection || null;
    const orientation =
      (screen.orientation && screen.orientation.type) || null;
    return {
      os: detectOs(),
      browser: detectBrowser(),
      cpu: nav.hardwareConcurrency || null,
      memory: nav.deviceMemory || null,
      gpu: detectGpu(),
      resolution: `${screen.width} × ${screen.height}`,
      viewport: `${window.innerWidth} × ${window.innerHeight}`,
      pixelRatio: window.devicePixelRatio || 1,
      colorDepth: screen.colorDepth,
      orientation,
      touchPoints: nav.maxTouchPoints || 0,
      online: nav.onLine,
      effectiveType: conn && conn.effectiveType,
      downlink: conn && Number.isFinite(conn.downlink) ? conn.downlink : null,
      rtt: conn && Number.isFinite(conn.rtt) ? conn.rtt : null,
      saveData: conn ? !!conn.saveData : null,
      languages: (nav.languages && nav.languages.join(", ")) || nav.language,
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || null,
      cookies: nav.cookieEnabled,
    };
  }, []);

  // Async readings: high-entropy UA data, storage estimate, device counts.
  useEffect(() => {
    let active = true;
    const set = (patch) =>
      active && setExtra((prev) => ({ ...prev, ...patch }));

    const uaData = navigator.userAgentData;
    if (uaData && uaData.getHighEntropyValues) {
      uaData
        .getHighEntropyValues(["architecture", "bitness", "model", "platformVersion"])
        .then((d) => {
          const arch = d.architecture
            ? `${d.architecture}${d.bitness ? ` (${d.bitness}-bit)` : ""}`
            : null;
          set({
            architecture: arch,
            model: d.model || null,
            platformVersion: d.platformVersion || null,
          });
        })
        .catch(() => {});
    }

    if (navigator.storage && navigator.storage.estimate) {
      navigator.storage
        .estimate()
        .then((est) => {
          const usage = formatBytes(est.usage ?? 0);
          const quota = formatBytes(est.quota);
          set({ storage: quota ? `${usage} / ${quota}` : null });
        })
        .catch(() => {});
    }

    if (navigator.mediaDevices && navigator.mediaDevices.enumerateDevices) {
      navigator.mediaDevices
        .enumerateDevices()
        .then((devices) => {
          set({
            cameras: devices.filter((d) => d.kind === "videoinput").length,
            microphones: devices.filter((d) => d.kind === "audioinput").length,
            speakers: devices.filter((d) => d.kind === "audiooutput").length,
          });
        })
        .catch(() => {});
    }

    return () => {
      active = false;
    };
  }, []);

  const na = t("diUnavailable");
  const yes = t("diYes");
  const no = t("diNo");

  const osValue =
    extra.platformVersion && !/\d/.test(base.os)
      ? `${base.os} ${extra.platformVersion}`
      : base.os;

  const sections = [
    {
      title: t("diSystem"),
      rows: [
        { label: t("diOs"), value: osValue },
        { label: t("diBrowser"), value: base.browser },
        { label: t("diArchitecture"), value: extra.architecture || na },
        { label: t("diModel"), value: extra.model || na },
        {
          label: t("diCpu"),
          value: base.cpu ? `${base.cpu} ${t("diThreads")}` : na,
        },
        { label: t("diMemory"), value: base.memory ? `≈ ${base.memory} GB` : na },
        { label: t("diGpu"), value: base.gpu || na },
      ],
    },
    {
      title: t("diDisplay"),
      rows: [
        { label: t("diResolution"), value: base.resolution },
        { label: t("diViewport"), value: base.viewport },
        { label: t("diPixelRatio"), value: `${base.pixelRatio}×` },
        {
          label: t("diColorDepth"),
          value: base.colorDepth ? `${base.colorDepth}-bit` : na,
        },
        { label: t("diOrientation"), value: base.orientation || na },
        {
          label: t("diTouch"),
          value:
            base.touchPoints > 0
              ? `${yes} · ${base.touchPoints} ${t("diPoints")}`
              : t("diNoTouch"),
        },
      ],
    },
    {
      title: t("diConnectivity"),
      rows: [
        { label: t("diOnline"), value: base.online ? yes : no },
        { label: t("diConnection"), value: base.effectiveType || na },
        {
          label: t("diDownlink"),
          value: base.downlink != null ? `${base.downlink} Mbps` : na,
        },
        { label: t("diRtt"), value: base.rtt != null ? `${base.rtt} ms` : na },
        {
          label: t("diDataSaver"),
          value:
            base.saveData == null
              ? na
              : base.saveData
              ? t("diEnabled")
              : t("diDisabled"),
        },
      ],
    },
    {
      title: t("diBrowserData"),
      rows: [
        { label: t("diLanguage"), value: base.languages || na },
        { label: t("diTimezone"), value: base.timezone || na },
        {
          label: t("diCookies"),
          value: base.cookies ? t("diEnabled") : t("diDisabled"),
        },
        { label: t("diStorage"), value: extra.storage || na },
        {
          label: t("diCameras"),
          value: extra.cameras == null ? na : String(extra.cameras),
        },
        {
          label: t("diMicrophones"),
          value: extra.microphones == null ? na : String(extra.microphones),
        },
        {
          label: t("diSpeakers"),
          value: extra.speakers == null ? na : String(extra.speakers),
        },
      ],
    },
  ];

  const handleCopy = async () => {
    const report = sections
      .map(
        (s) =>
          `${s.title}\n` +
          s.rows.map((r) => `  ${r.label}: ${r.value}`).join("\n")
      )
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(report);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* clipboard blocked — ignore */
    }
  };

  return (
    <div>
      <div className="mb-8">
        <h1 className="text-3xl font-bold tracking-tight">{t("device")}</h1>
        <p className="mt-3 text-text-secondary max-w-2xl">{t("diIntro")}</p>
      </div>

      <div className="mb-6">
        <button
          onClick={handleCopy}
          className="inline-flex items-center gap-2 rounded-full border border-border bg-bg-card px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:border-accent hover:text-accent"
        >
          <span aria-hidden>{copied ? "✓" : "📋"}</span>
          {copied ? t("diCopied") : t("diCopy")}
        </button>
      </div>

      <div className="grid gap-6 sm:grid-cols-2">
        {sections.map((section) => (
          <div
            key={section.title}
            className="rounded-2xl border border-border bg-bg-card p-6"
          >
            <h2 className="text-lg font-semibold">{section.title}</h2>
            <dl className="mt-4 divide-y divide-border">
              {section.rows.map((row) => (
                <div
                  key={row.label}
                  className="flex items-start justify-between gap-4 py-2.5"
                >
                  <dt className="text-sm text-text-muted shrink-0">
                    {row.label}
                  </dt>
                  <dd className="text-sm font-medium text-text-primary text-right break-words">
                    {row.value}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>

      <p className="mt-8 text-center text-sm text-text-muted max-w-xl mx-auto">
        🔒 {t("diPrivacy")}
      </p>
    </div>
  );
}
