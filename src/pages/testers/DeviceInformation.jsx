/* Copyright (c) 2026 Sihan Liu / remker1. All rights reserved. */
import { useEffect, useMemo, useState } from "react";
import { useDocTitle, useT } from "./testersUtils";
import BatteryTester, { parseBatteryOutput } from "./BatteryTester";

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
    cmd: `& {$c=Get-CimInstance Win32_ComputerSystem;$o=Get-CimInstance Win32_OperatingSystem;$p=Get-CimInstance Win32_Processor;$g=Get-CimInstance Win32_VideoController;$d=Get-CimInstance Win32_LogicalDisk -Filter 'DriveType=3';'ComputerName: '+$c.Name;'Model: '+(($c.Manufacturer+' '+$c.Model).Trim());'OS: '+$o.Caption+' (build '+$o.BuildNumber+')';'Memory: '+$c.TotalPhysicalMemory;'CPU: '+($p.Name -join ', ');'Cores: '+(($p.NumberOfCores|Measure-Object -Sum).Sum);'Threads: '+(($p.NumberOfLogicalProcessors|Measure-Object -Sum).Sum);'GPU: '+($g.Name -join ', ');($g|Where-Object{$_.CurrentHorizontalResolution}|Select-Object -First 1|ForEach-Object{'Resolution: '+$_.CurrentHorizontalResolution+' x '+$_.CurrentVerticalResolution});$d|%{'Disk: '+$_.DeviceID+' '+$_.Size+' '+$_.FreeSpace};Get-PhysicalDisk -EA SilentlyContinue|%{'DiskHealth: '+$_.HealthStatus};$bs=Get-CimInstance -Namespace root/wmi -ClassName BatteryStaticData -EA SilentlyContinue|Select-Object -First 1;$bf=Get-CimInstance -Namespace root/wmi -ClassName BatteryFullChargedCapacity -EA SilentlyContinue|Select-Object -First 1;$bc=Get-CimInstance -Namespace root/wmi -ClassName BatteryCycleCount -EA SilentlyContinue|Select-Object -First 1;if($bs.DesignedCapacity -and $bf.FullChargedCapacity){'BatteryDesign: '+$bs.DesignedCapacity;'BatteryFull: '+$bf.FullChargedCapacity;if($bc.CycleCount){'BatteryCycles: '+$bc.CycleCount}}else{$rp=Join-Path $env:TEMP 'battery-report.html';powercfg /batteryreport /output $rp 2>$null|Out-Null;if(Test-Path $rp){Get-Content $rp -Raw}}} | Set-Clipboard; 'Copied. Switch back to the page and press Ctrl+V.'`,
  },
  {
    os: "macOS",
    icon: "🍎",
    stepsKey: "prStepsMac",
    cmd: "{ system_profiler SPHardwareDataType SPDisplaysDataType SPStorageDataType SPNVMeDataType SPSerialATADataType SPSoftwareDataType; ioreg -rn AppleSmartBattery | grep -iE 'capacity|cycle'; } | pbcopy && echo 'Copied. Switch back to the page and press Cmd+V.'",
  },
  {
    os: "Linux",
    icon: "🐧",
    stepsKey: "prStepsLinux",
    cmd: `out="$({ echo "Host: $(hostname)"; ( . /etc/os-release 2>/dev/null; echo "OS: $PRETTY_NAME (kernel $(uname -r))" ); lscpu | grep -E "^Model name|^CPU\\(s\\):|^Core\\(s\\) per socket|^Socket\\(s\\):"; echo "Mem: $(free -m | awk '/Mem:/{print $2}') MB"; echo "GPU: $(lspci | grep -iE 'vga|3d' | sed 's/.*: //' | paste -sd ', ' -)"; df -B1 --total | awk '/total/{print "Disk: "$2" "$4}'; grep -iE 'full|cycle' /sys/class/power_supply/BAT*/uevent 2>/dev/null; if command -v smartctl >/dev/null 2>&1; then for dev in /dev/nvme0n1 /dev/sda /dev/sdb; do smartctl -H "$dev" 2>/dev/null | grep -iE 'overall-health|SMART Health Status' | sed 's/.*: */DiskHealth: /'; done; fi; })"; printf '%s\\n' "$out"; if command -v wl-copy >/dev/null 2>&1; then printf %s "$out" | wl-copy; echo 'Copied. Switch back to the page and press Ctrl+V.'; elif command -v xclip >/dev/null 2>&1; then printf %s "$out" | xclip -selection clipboard; echo 'Copied. Switch back to the page and press Ctrl+V.'; elif command -v xsel >/dev/null 2>&1; then printf %s "$out" | xsel -b; echo 'Copied. Switch back to the page and press Ctrl+V.'; else echo '--- No clipboard tool (install xclip, xsel or wl-copy); select the text above and copy it. ---'; fi`,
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
  const mem = grab("Memory");
  const out = {};
  if (grab("ComputerName")) out.computerName = grab("ComputerName");
  if (grab("Model")) out.deviceName = grab("Model");
  if (grab("OS")) out.osVersion = grab("OS");
  if (grab("CPU")) out.cpu = grab("CPU");
  if (grab("Cores")) out.cores = grab("Cores");
  if (grab("Threads")) out.threads = grab("Threads");
  if (mem && Number(mem) > 0) out.memory = formatSize(Number(mem));
  if (grab("GPU")) out.gpu = grab("GPU");
  const winRes = grab("Resolution");
  if (winRes) out.nativeRes = winRes.replace(/\s*x\s*/i, " × ");
  let size = 0;
  let free = 0;
  let hasDisk = false;
  for (const m of text.matchAll(/^Disk:\s*\S+\s+(\d+)\s+(\d+)/gim)) {
    size += Number(m[1]);
    free += Number(m[2]);
    hasDisk = true;
  }
  if (hasDisk && size > 0) out.disk = `${formatSize(free)} / ${formatSize(size)}`;
  const dh = [...text.matchAll(/^DiskHealth:\s*(.+)$/gim)]
    .map((m) => m[1].trim())
    .filter(Boolean);
  if (dh.length) out.diskHealth = [...new Set(dh)].join(", ");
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
  if (grab("Computer Name")) out.computerName = grab("Computer Name");
  const modelName = grab("Model Name");
  const modelId = grab("Model Identifier");
  if (modelName)
    out.deviceName = modelId ? `${modelName} (${modelId})` : modelName;
  else if (modelId) out.deviceName = modelId;
  if (grab("System Version")) out.osVersion = grab("System Version");
  const chip = grab("Chip") || grab("Processor Name");
  if (chip) out.cpu = chip;
  // First "Total Number of Cores" is the CPU; Apple Silicon has no SMT.
  if (grab("Total Number of Cores")) out.threads = grab("Total Number of Cores");
  if (grab("Memory")) out.memory = grab("Memory");
  if (grab("Chipset Model")) {
    out.gpu = grab("Chipset Model");
    // GPU core count: the "Total Number of Cores" that follows the Chipset line.
    const chipIdx = text.search(/Chipset Model:/i);
    if (chipIdx >= 0) {
      const gc = text.slice(chipIdx).match(/Total Number of Cores:\s*(\d+)/i);
      if (gc) out.gpu += ` · ${gc[1]} GPU cores`;
    }
  }
  const nativeRes = text.match(/Resolution:\s*(\d+\s*x\s*\d+[^\n]*)/i);
  if (nativeRes)
    out.nativeRes = nativeRes[1].trim().replace(/\s*x\s*/i, " × ");
  const cap = text.match(/Capacity:\s*([\d.,]+\s*[KMGT]B)/i);
  const avail = text.match(/(?:Available|Free)[^:]*:\s*([\d.,]+\s*[KMGT]B)/i);
  if (cap) {
    out.disk = avail ? `${avail[1]} / ${cap[1]}` : cap[1];
    const medium = text.match(/Medium Type:\s*(\w+)/i);
    if (medium) out.disk += ` · ${medium[1]}`;
  }
  const smart = text.match(/SMART Status(?:\s*\(.*?\))?:\s*([^\n]+)/i);
  if (smart) out.diskHealth = smart[1].trim();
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
  if (grab(/^Host:\s*(.+)$/im)) out.computerName = grab(/^Host:\s*(.+)$/im);
  if (grab(/^OS:\s*(.+)$/im)) out.osVersion = grab(/^OS:\s*(.+)$/im);
  if (grab(/Model name:\s*(.+)/i)) out.cpu = grab(/Model name:\s*(.+)/i);
  const cps = grab(/^Core\(s\) per socket:\s*(\d+)/im);
  const sockets = grab(/^Socket\(s\):\s*(\d+)/im);
  if (cps && sockets) out.cores = String(Number(cps) * Number(sockets));
  if (grab(/^CPU\(s\):\s*(\d+)/im)) out.threads = grab(/^CPU\(s\):\s*(\d+)/im);
  const memMB = grab(/^Mem:\s*(\d+)\s*MB/im);
  if (memMB) out.memory = `${(Number(memMB) / 1024).toFixed(1)} GB`;
  if (grab(/^GPU:\s*(.+)$/im)) out.gpu = grab(/^GPU:\s*(.+)$/im);
  const disk = text.match(/^Disk:\s*(\d+)\s+(\d+)/im);
  if (disk && Number(disk[1]) > 0)
    out.disk = `${formatSize(Number(disk[2]))} / ${formatSize(Number(disk[1]))}`;
  const dh = grab(/^DiskHealth:\s*(.+)$/im);
  if (dh) out.diskHealth = dh;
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
  const [parsedBatteries, setParsedBatteries] = useState(null);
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

  // Exact values parsed from the user's system command override the browser's
  // rounded/hidden readings in the cards below.
  const rep = report || {};
  const threadsValue = rep.threads
    ? /^\d+$/.test(rep.threads)
      ? `${rep.threads} ${t("diThreads")}`
      : rep.threads
    : base.cpu
    ? `${base.cpu} ${t("diThreads")}`
    : na;

  const systemRows = [
    {
      label: t("diOs"),
      value: rep.osVersion || osValue,
      exact: !!rep.osVersion,
    },
    { label: t("diBrowser"), value: base.browser },
    { label: t("diArchitecture"), value: extra.architecture || na },
  ];
  if (rep.computerName)
    systemRows.push({
      label: t("prComputerName"),
      value: rep.computerName,
      exact: true,
    });
  systemRows.push({
    label: t("diModel"),
    value: rep.deviceName || extra.model || na,
    exact: !!rep.deviceName,
  });
  if (rep.cpu) systemRows.push({ label: t("prCpu"), value: rep.cpu, exact: true });
  if (rep.cores)
    systemRows.push({ label: t("prCores"), value: rep.cores, exact: true });
  systemRows.push(
    { label: t("diCpu"), value: threadsValue, exact: !!rep.threads },
    {
      label: t("diMemory"),
      value: rep.memory || (base.memory ? `≈ ${base.memory} GB` : na),
      exact: !!rep.memory,
    },
    { label: t("diGpu"), value: rep.gpu || base.gpu || na, exact: !!rep.gpu }
  );
  if (rep.disk) systemRows.push({ label: t("prDisk"), value: rep.disk, exact: true });
  if (rep.diskHealth)
    systemRows.push({ label: t("diDiskHealth"), value: rep.diskHealth, exact: true });

  // Battery health from the same unified command (full-charge ÷ design capacity).
  const batteryHealths = (parsedBatteries || [])
    .map((b) => {
      const f = Number(b.full);
      const d = Number(b.design);
      return f > 0 && d > 0 ? Math.round((f / d) * 100) : null;
    })
    .filter((h) => h != null);
  if (batteryHealths.length) {
    const stateKey = (h) =>
      h >= 80 ? "btHealthGood" : h >= 60 ? "btHealthWorn" : "btHealthService";
    systemRows.push({
      label: t("diBatteryHealth"),
      value: batteryHealths.map((h) => `${h}% · ${t(stateKey(h))}`).join("  /  "),
      exact: true,
    });
  }

  const sections = [
    {
      title: t("diSystem"),
      rows: systemRows,
    },
    {
      title: t("diDisplay"),
      rows: [
        {
          label: t("diResolution"),
          value: rep.nativeRes || base.resolution,
          exact: !!rep.nativeRes,
        },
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
  // Phones have no accessible terminal, so the paste-a-command path is desktop-only.
  const ua = navigator.userAgent || "";
  const isIos =
    !/Android/i.test(ua) &&
    (/iPhone|iPad|iPod/i.test(ua) ||
      (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1));
  const isMobile =
    isIos ||
    /Android|Mobile/i.test(ua) ||
    !!(navigator.userAgentData && navigator.userAgentData.mobile);
  const primaryOs = isMobile
    ? null
    : /Windows/i.test(base.os)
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
      setParsedBatteries(null);
      setReportStatus(null);
      return;
    }
    const parsed = parseSystemReport(text);
    const batteries = parseBatteryOutput(text);
    setReport(parsed);
    setParsedBatteries(batteries);
    setReportStatus(parsed || batteries ? "ok" : "fail");
  };

  const importReportFile = async (file) => {
    if (file) importReport(await file.text());
  };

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

      {/* ── on a phone: no terminal, so explain instead of showing the command ── */}
      {isMobile && (
        <div className="rounded-2xl border border-border bg-bg-card p-6">
          <p className="text-sm text-text-secondary">📱 {t("diMobileNote")}</p>
          {isIos && (
            <p className="mt-3 text-sm text-text-muted">🍎 {t("diMobileIos")}</p>
          )}
        </div>
      )}

      {/* ── exact specs from a system command the user runs (fills the cards below) ── */}
      {!isMobile && (
      <div className="rounded-2xl border border-border bg-bg-card p-6">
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
      )}

      {!isMobile && (
        <p className="mt-8 mb-4 text-sm text-text-muted">
          <span className="font-bold text-green-600 dark:text-green-400">✓</span>{" "}
          {t("diExactLegend")}
        </p>
      )}

      <div className={`grid gap-6 sm:grid-cols-2 ${isMobile ? "mt-8" : ""}`}>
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
                    {row.exact && (
                      <span
                        className="ml-1.5 font-bold text-green-600 align-middle dark:text-green-400"
                        title={t("diExactLegend")}
                        aria-label={t("prExactTag")}
                      >
                        ✓
                      </span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
      </div>

      {/* ── battery: live status + capacity-based health ── */}
      <div className="mt-10 border-t border-border pt-8">
        <BatteryTester embedded importedBatteries={parsedBatteries} />
      </div>

      <div className="mt-10 flex justify-center">
        <button
          onClick={handleCopy}
          className="inline-flex items-center gap-2 rounded-full border border-border bg-bg-card px-4 py-2 text-sm font-medium text-text-primary transition-colors hover:border-accent hover:text-accent"
        >
          <span aria-hidden>{copied ? "✓" : "📋"}</span>
          {copied ? t("diCopied") : t("diCopy")}
        </button>
      </div>

      <p className="mt-8 text-center text-sm text-text-muted max-w-xl mx-auto">
        🔒 {t("diPrivacy")}
      </p>
    </div>
  );
}
