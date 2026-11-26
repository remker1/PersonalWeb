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

/* ── optional: read exact specs from a system command the user runs ──
   The command is read-only (no admin). Its output is parsed locally here;
   nothing the user pastes or drops is ever uploaded. */

const REPORT_COMMANDS = [
  {
    os: "Windows",
    icon: "🪟",
    stepsKey: "prStepsWindows",
    cmd: `$c=Get-CimInstance Win32_ComputerSystem;$p=Get-CimInstance Win32_Processor;$g=Get-CimInstance Win32_VideoController;$d=Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3';'ComputerName: '+$c.Name;'Model: '+$c.Model;'Memory: '+$c.TotalPhysicalMemory;'CPU: '+($p.Name -join ', ');'Threads: '+(($p.NumberOfLogicalProcessors|Measure-Object -Sum).Sum);'GPU: '+($g.Name -join ', ');$d|%{'Disk: '+$_.DeviceID+' '+$_.Size+' '+$_.FreeSpace}`,
  },
  {
    os: "macOS",
    icon: "🍎",
    stepsKey: "prStepsMac",
    cmd: "system_profiler SPHardwareDataType SPDisplaysDataType SPStorageDataType",
  },
  {
    os: "Linux",
    icon: "🐧",
    stepsKey: "prStepsLinux",
    cmd: `echo "Host: $(hostname)"; lscpu | grep -E "^Model name|^CPU\\(s\\):"; echo "Mem: $(free -m | awk '/Mem:/{print $2}') MB"; echo "GPU: $(lspci | grep -iE 'vga|3d' | sed 's/.*: //' | paste -sd ', ' -)"; df -B1 --total | awk '/total/{print "Disk: "$2" "$4}'`,
  },
];

function formatSize(bytes) {
  const gib = bytes / 2 ** 30;
  if (!Number.isFinite(gib) || gib <= 0) return null;
  if (gib >= 1024) return `${(gib / 1024).toFixed(gib / 1024 >= 10 ? 0 : 1)} TB`;
  return `${gib.toFixed(gib >= 100 ? 0 : 1)} GB`;
}

// Windows: labelled lines from the PowerShell command above.
function parseWindowsReport(text) {
  if (!/^(ComputerName|CPU|GPU):/im.test(text)) return null;
  const grab = (label) => {
    const m = text.match(new RegExp(`^${label}:\\s*(.+)$`, "im"));
    return m && m[1].trim() ? m[1].trim() : null;
  };
  const name = grab("ComputerName");
  const model = grab("Model");
  const mem = grab("Memory");
  const out = {};
  if (name || model) out.deviceName = [name, model].filter(Boolean).join(" · ");
  if (grab("CPU")) out.cpu = grab("CPU");
  if (grab("Threads")) out.threads = grab("Threads");
  if (mem && Number(mem) > 0) out.memory = formatSize(Number(mem));
  if (grab("GPU")) out.gpu = grab("GPU");
  let size = 0;
  let free = 0;
  let hasDisk = false;
  for (const m of text.matchAll(/^Disk:\s*\S+\s+(\d+)\s+(\d+)/gim)) {
    size += Number(m[1]);
    free += Number(m[2]);
    hasDisk = true;
  }
  if (hasDisk && size > 0) out.disk = `${formatSize(free)} / ${formatSize(size)}`;
  return Object.keys(out).length ? out : null;
}

// macOS: `system_profiler` human-readable output.
function parseMacReport(text) {
  if (!/Model Name:|Chip:|Chipset Model:/i.test(text)) return null;
  const grab = (label) => {
    const m = text.match(new RegExp(`${label}:\\s*(.+)`, "i"));
    return m && m[1].trim() ? m[1].trim() : null;
  };
  const out = {};
  if (grab("Model Name")) out.deviceName = grab("Model Name");
  const chip = grab("Chip") || grab("Processor Name");
  if (chip) out.cpu = chip;
  if (grab("Total Number of Cores")) out.threads = grab("Total Number of Cores");
  if (grab("Memory")) out.memory = grab("Memory");
  if (grab("Chipset Model")) out.gpu = grab("Chipset Model");
  const cap = text.match(/Capacity:\s*([\d.,]+\s*[KMGT]B)/i);
  const avail = text.match(/(?:Available|Free)[^:]*:\s*([\d.,]+\s*[KMGT]B)/i);
  if (cap) out.disk = avail ? `${avail[1]} / ${cap[1]}` : cap[1];
  return Object.keys(out).length ? out : null;
}

// Linux: labelled lines from the shell command above.
function parseLinuxReport(text) {
  if (!/^(Host|GPU|Disk):|Model name:/im.test(text)) return null;
  const grab = (re) => {
    const m = text.match(re);
    return m && m[1].trim() ? m[1].trim() : null;
  };
  const out = {};
  if (grab(/^Host:\s*(.+)$/im)) out.deviceName = grab(/^Host:\s*(.+)$/im);
  if (grab(/Model name:\s*(.+)/i)) out.cpu = grab(/Model name:\s*(.+)/i);
  if (grab(/^CPU\(s\):\s*(\d+)/im)) out.threads = grab(/^CPU\(s\):\s*(\d+)/im);
  const memMB = grab(/^Mem:\s*(\d+)\s*MB/im);
  if (memMB) out.memory = `${(Number(memMB) / 1024).toFixed(1)} GB`;
  if (grab(/^GPU:\s*(.+)$/im)) out.gpu = grab(/^GPU:\s*(.+)$/im);
  const disk = text.match(/^Disk:\s*(\d+)\s+(\d+)/im);
  if (disk && Number(disk[1]) > 0)
    out.disk = `${formatSize(Number(disk[2]))} / ${formatSize(Number(disk[1]))}`;
  return Object.keys(out).length ? out : null;
}

function parseSystemReport(text) {
  return (
    parseWindowsReport(text) ||
    parseMacReport(text) ||
    parseLinuxReport(text)
  );
}

export default function DeviceInformation() {
  const t = useT();
  useDocTitle(t("device"));

  const [extra, setExtra] = useState({
    architecture: null,
    model: null,
    platformVersion: null,
    cameras: null,
    microphones: null,
    speakers: null,
  });
  const [copied, setCopied] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(null);
  const [reportText, setReportText] = useState("");
  const [report, setReport] = useState(null);
  const [reportStatus, setReportStatus] = useState(null); // "ok" | "fail" | null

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

  // ── system-command report helpers ──
  const primaryOs = /Windows/i.test(base.os)
    ? "Windows"
    : /mac|iOS/i.test(base.os)
    ? "macOS"
    : /Linux|CrOS/i.test(base.os)
    ? "Linux"
    : null;
  const primaryCmd = REPORT_COMMANDS.find((c) => c.os === primaryOs);
  const otherCmds = REPORT_COMMANDS.filter((c) => c !== primaryCmd);

  const copyCmd = async (cmd) => {
    try {
      await navigator.clipboard.writeText(cmd);
      setCopiedCmd(cmd);
      setTimeout(() => setCopiedCmd(null), 1500);
    } catch {
      /* clipboard unavailable */
    }
  };

  const importReport = (text) => {
    setReportText(text);
    if (!text.trim()) {
      setReport(null);
      setReportStatus(null);
      return;
    }
    const parsed = parseSystemReport(text);
    if (parsed) {
      setReport(parsed);
      setReportStatus("ok");
    } else {
      setReport(null);
      setReportStatus("fail");
    }
  };

  const importReportFile = async (file) => {
    if (file) importReport(await file.text());
  };

  const reportRows = report
    ? [
        { label: t("prDeviceName"), value: report.deviceName },
        { label: t("prCpu"), value: report.cpu },
        { label: t("prThreads"), value: report.threads },
        { label: t("prMemory"), value: report.memory },
        { label: t("prGpu"), value: report.gpu },
        { label: t("prDisk"), value: report.disk },
      ].filter((r) => r.value)
    : [];

  const handleCopy = async () => {
    const reportStr = sections
      .map(
        (s) =>
          `${s.title}\n` +
          s.rows.map((r) => `  ${r.label}: ${r.value}`).join("\n")
      )
      .join("\n\n");
    try {
      await navigator.clipboard.writeText(reportStr);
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

      {/* ── exact specs from a system command the user runs ── */}
      <div className="mt-10 rounded-2xl border border-border bg-bg-card p-6">
        <h2 className="text-lg font-semibold">{t("prTitle")}</h2>
        <p className="mt-2 text-sm text-text-secondary max-w-2xl">
          {t("prIntro")}
        </p>

        {primaryCmd && (
          <div className="mt-5 rounded-xl border border-accent/40 bg-accent/5 p-4">
            <p className="text-sm">
              <span className="mr-1.5" aria-hidden>
                {primaryCmd.icon}
              </span>
              <strong>{primaryCmd.os}</strong>
              <span className="text-text-secondary">
                {" "}
                — {t(primaryCmd.stepsKey)}
              </span>
            </p>
            <button
              onClick={() => copyCmd(primaryCmd.cmd)}
              className="mt-3 w-full text-left font-mono text-xs px-3 py-2 rounded-lg border border-border bg-bg-primary hover:border-accent/60 transition-colors break-all"
              title={t("prCopy")}
            >
              {copiedCmd === primaryCmd.cmd
                ? `✓ ${t("prCopied")}`
                : `$ ${primaryCmd.cmd}`}
            </button>
            <button
              type="button"
              onClick={() => copyCmd(primaryCmd.cmd)}
              className="mt-3 px-4 py-2 rounded-full text-sm font-medium bg-accent text-bg-primary hover:bg-accent-hover transition-colors"
            >
              {copiedCmd === primaryCmd.cmd ? `✓ ${t("prCopied")}` : t("prCopy")}
            </button>
          </div>
        )}

        <div
          className="mt-5 rounded-xl border-2 border-dashed border-border p-4 transition-colors focus-within:border-accent/60"
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            const file = e.dataTransfer.files?.[0];
            if (file) importReportFile(file);
            else importReport(e.dataTransfer.getData("text"));
          }}
        >
          <textarea
            value={reportText}
            onChange={(e) => importReport(e.target.value)}
            rows={4}
            spellCheck={false}
            placeholder={t("prPlaceholder")}
            className="w-full rounded-lg border border-border bg-bg-primary px-3 py-2 font-mono text-xs text-text-primary outline-none focus:border-accent resize-y"
          />
          {reportStatus && (
            <div className="mt-2 flex items-center gap-3">
              <p
                className={`text-sm ${
                  reportStatus === "ok" ? "text-green-500" : "text-amber-500"
                }`}
              >
                {reportStatus === "ok" ? t("prOk") : t("prFail")}
              </p>
              {reportText && (
                <button
                  onClick={() => importReport("")}
                  className="ml-auto text-xs text-text-muted hover:text-text-primary underline"
                >
                  {t("prClear")}
                </button>
              )}
            </div>
          )}
        </div>

        {reportRows.length > 0 && (
          <div className="mt-5 rounded-xl border border-green-500/40 bg-green-500/5 p-5">
            <h3 className="text-sm font-semibold text-green-600 dark:text-green-400">
              ✓ {t("prResultTitle")}
            </h3>
            <dl className="mt-3 divide-y divide-border">
              {reportRows.map((row) => (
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
        )}

        <details className="mt-5 border-t border-border pt-4">
          <summary className="cursor-pointer text-sm font-medium text-accent">
            {t("prOther")}
          </summary>
          <div className="mt-3 grid gap-4 text-sm text-text-muted lg:grid-cols-2">
            {(primaryCmd ? otherCmds : REPORT_COMMANDS).map(
              ({ os, icon, stepsKey, cmd }) => (
                <div key={os}>
                  <p>
                    <span className="mr-1" aria-hidden>
                      {icon}
                    </span>
                    <strong className="text-text-secondary">{os}:</strong>{" "}
                    {t(stepsKey)}
                  </p>
                  <button
                    onClick={() => copyCmd(cmd)}
                    className="mt-2 w-full text-left font-mono text-xs px-3 py-2 rounded-lg border border-border bg-bg-secondary hover:border-accent/60 transition-colors break-all"
                    title={t("prCopy")}
                  >
                    {copiedCmd === cmd ? `✓ ${t("prCopied")}` : `$ ${cmd}`}
                  </button>
                </div>
              )
            )}
          </div>
        </details>

        <p className="mt-4 text-xs text-text-muted">💡 {t("prPrivacy")}</p>
      </div>

      <p className="mt-8 text-center text-sm text-text-muted max-w-xl mx-auto">
        🔒 {t("diPrivacy")}
      </p>
    </div>
  );
}
