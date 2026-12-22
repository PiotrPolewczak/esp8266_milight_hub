import * as React from "react";
import { NavChildProps } from "@/components/ui/sidebar-pill-nav";
import { FieldSection, FieldSections } from "./form-components";
import { Button } from "@/components/ui/button";
import { api, schemas } from "@/api";
import { useToast } from "@/hooks/use-toast";
import { Input } from "@/components/ui/input";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { AlertTriangle, CheckCircle2, RefreshCw, Wifi, Radio, ScanLine } from "lucide-react";
import { useEffect, useState } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { useSettings } from "@/lib/settings";
import { z } from "zod";

type SystemInfo = Awaited<ReturnType<typeof api.getAbout>>;

function compareVersions(v1: string, v2: string): number {
  const v1Parts = v1.split(".").map(Number);
  const v2Parts = v2.split(".").map(Number);

  for (let i = 0; i < Math.max(v1Parts.length, v2Parts.length); i++) {
    const v1Part = v1Parts[i] || 0;
    const v2Part = v2Parts[i] || 0;
    if (v1Part > v2Part) return 1;
    if (v1Part < v2Part) return -1;
  }
  return 0;
}

const ActionSection: React.FC = () => {
  const { toast } = useToast();

  const handleReboot = async () => {
    try {
      toast({
        title: "Reboot initiated",
        description: "The device will restart shortly.",
        variant: "default",
      });

      const response = await api.postSystem({
        command: "restart",
      });

      if (!response.success) {
        toast({
          title: "Error initiating reboot",
          description: response.error,
          variant: "destructive",
        });
      }
    } catch (error) {
      if (error instanceof Error) {
        toast({
          title: "Error initiating reboot",
          description: error.message,
          variant: "destructive",
        });
      } else {
        toast({
          title: "Error initiating reboot",
          description: "An unknown error occurred.",
          variant: "destructive",
        });
      }
    }
  };

  return (
    <div className="space-y-2 mt-10">
      <Button variant="destructive" onClick={handleReboot}>
        Reboot Now
      </Button>
    </div>
  );
};

const BackupsSection: React.FC = () => {
  const { toast } = useToast();
  const [backupFile, setBackupFile] = React.useState<File | null>(null);
  const [busy, setBusy] = React.useState(false);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    console.log(event.target.files);
    const file = event.target.files?.[0];
    setBackupFile(file || null);
  };

  const handleUploadBackup = async () => {
    setBusy(true);
    toast({
      title: "Uploading backup",
      description: "Please wait while your backup is uploaded.",
      variant: "default",
    });

    if (!backupFile) return;

    try {
      const response = await api.postBackup({ file: backupFile });
      if (response.success) {
        toast({
          title: "Success",
          description: response.message,
          variant: "default",
        });
      } else {
        toast({
          title: "Error uploading backup",
          description: response.message,
          variant: "destructive",
        });
      }
    } catch (error) {
      toast({
        title: "Error uploading backup",
        description:
          error instanceof Error ? error.message : "An unknown error occurred",
        variant: "destructive",
      });
    } finally {
      setBackupFile(null);
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">
        Backups contain configuration data and devices you've registered with
        the hub. It does not contain states of lights.
      </p>
      <div className="space-y-2">
        <h3 className="text-lg font-medium">Create Backup</h3>
        <Button variant="secondary" asChild>
          <a href="/backup" download="espmh-backup.bin">
            Download Backup
          </a>
        </Button>
      </div>
      <div className="space-y-2">
        <h3 className="text-lg font-medium mt-10">Restore Backup</h3>
        <form onSubmit={handleUploadBackup}>
          <div className="flex items-center space-x-2">
            <Input
              type="file"
              id="backupFile"
              onChange={handleFileChange}
              value={backupFile ? undefined : ""}
              accept=".bin"
              className="flex-grow"
            />
            <Button
              disabled={!backupFile || busy}
              onClick={(e) => {
                e.preventDefault();
                handleUploadBackup();
              }}
              variant="secondary"
            >
              Upload Backup
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
};

const FirmwareSection: React.FC<{
  currentVersion: string | null;
  variant: string | null;
}> = ({ currentVersion, variant }) => {
  const { toast } = useToast();
  const [firmwareFile, setFirmwareFile] = React.useState<File | null>(null);
  const [isChecking, setIsChecking] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [latestVersionInfo, setLatestVersionInfo] = React.useState<{
    version: string;
    url: string;
    body: string;
    download_links: {
      name: string;
      url: string;
    }[];
    release_date: string;
  } | null>(null);

  const handleFileChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    setFirmwareFile(file || null);
  };

  const handleUploadFirmware = async () => {
    setBusy(true);
    toast({
      title: "Update started",
      description: "Do not turn off the device until the update is complete.",
      variant: "default",
    });

    api
      .postFirmware({ file: firmwareFile })
      .then(() => {
        toast({
          title: "Success",
          description: "The update is complete. The device will restart.",
          variant: "default",
        });
      })
      .catch((error) => {
        toast({
          title: "Error uploading firmware",
          description: error.message,
          variant: "destructive",
        });
      })
      .finally(() => {
        setBusy(false);
      });
  };

  const checkLatestVersion = async () => {
    setIsChecking(true);
    try {
      const response = await fetch(
        "https://api.github.com/repos/sidoh/esp8266_milight_hub/releases/latest"
      );
      const data = await response.json();
      setLatestVersionInfo({
        version: data.tag_name,
        url: data.html_url,
        body: data.body,
        download_links: data.assets.map((asset: any) => ({
          name: asset.name,
          url: asset.browser_download_url,
        })),
        release_date: data.published_at,
      });
    } catch (error) {
      toast({
        title: "Error checking latest version",
        description: "Failed to fetch the latest version from GitHub.",
        variant: "destructive",
      });
    } finally {
      setIsChecking(false);
    }
  };

  const isNewVersionAvailable = React.useMemo(() => {
    if (!currentVersion || !latestVersionInfo) return false;
    return compareVersions(latestVersionInfo.version, currentVersion) > 0;
  }, [currentVersion, latestVersionInfo]);

  const getDownloadLink = React.useMemo(() => {
    if (!latestVersionInfo || !variant) return null;
    return latestVersionInfo.download_links.find((link) =>
      link.name.toLowerCase().includes(variant.toLowerCase())
    );
  }, [latestVersionInfo, variant]);

  console.log(variant, latestVersionInfo);

  return (
    <div className="space-y-4">
      <Alert variant="destructive">
        <AlertTriangle className="h-4 w-4" />
        <AlertTitle>Warning</AlertTitle>
        <AlertDescription>
          Always create a backup before updating firmware!
        </AlertDescription>
      </Alert>

      <div className="space-y-2">
        <h3 className="text-lg font-medium">Upload Firmware</h3>
        <form onSubmit={handleUploadFirmware}>
          <div className="flex items-center space-x-2">
            <Input
              type="file"
              id="firmwareFile"
              onChange={handleFileChange}
              value={firmwareFile ? undefined : ""}
              accept=".bin"
              className="flex-grow"
            />
            <Button
              disabled={!firmwareFile || busy}
              onClick={(e) => {
                e.preventDefault();
                handleUploadFirmware();
              }}
              variant="secondary"
            >
              Upload Firmware
            </Button>
          </div>
        </form>
      </div>

      {!latestVersionInfo && (
        <div className="space-y-2">
          <h3 className="text-lg font-medium">Check for Updates</h3>
          <div className="flex items-center space-x-2">
            <Button
              onClick={checkLatestVersion}
              disabled={isChecking}
              variant="secondary"
            >
              {isChecking ? "Checking..." : "Check Latest Version"}
            </Button>
          </div>
        </div>
      )}

      {latestVersionInfo && (
        <div className="space-y-2 border p-4 rounded-md">
          <h3 className="text-lg font-medium">Latest Version Information</h3>
          <hr className="my-4" />
          {isNewVersionAvailable && (
            <p className="text-green-600 font-semibold">
              A new version is available!
            </p>
          )}
          <p>
            <strong>Version:</strong> {latestVersionInfo.version}
          </p>
          <p>
            <strong>Release Date:</strong>{" "}
            {new Date(latestVersionInfo.release_date).toLocaleString()}
          </p>
          <p>
            <strong>Release Notes:</strong>
          </p>
          <pre className="whitespace-pre-wrap text-sm bg-muted p-2 rounded-md">
            {latestVersionInfo.body}
          </pre>
          <div className="space-x-2">
            <Button asChild variant="outline">
              <a
                href={latestVersionInfo.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                View on GitHub
              </a>
            </Button>
            {getDownloadLink && (
              <Button asChild variant="secondary">
                <a href={getDownloadLink.url} download>
                  Download Firmware
                </a>
              </Button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

const SystemInfoSection: React.FC<{
  systemInfo: SystemInfo | null;
  isLoading: boolean;
}> = ({ systemInfo, isLoading }) => {
  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-4 w-[200px]" />
        <Skeleton className="h-4 w-[150px]" />
        <Skeleton className="h-4 w-[180px]" />
        <Skeleton className="h-4 w-[160px]" />
      </div>
    );
  }

  return systemInfo ? (
    <div className="space-y-2">
      <div className="flex">
        <strong className="w-40">Firmware:</strong> {systemInfo?.firmware}
      </div>
      <div className="flex">
        <strong className="w-40">Version:</strong> {systemInfo?.version}
      </div>
      <div className="flex">
        <strong className="w-40">IP Address:</strong> {systemInfo?.ip_address}
      </div>
      <div className="flex">
        <strong className="w-40">Variant:</strong> {systemInfo?.variant}
      </div>
      <div className="flex">
        <strong className="w-40">Free Heap:</strong> {systemInfo?.free_heap}{" "}
        bytes
      </div>
      <div className="flex">
        <strong className="w-40">Arduino Version:</strong>{" "}
        {systemInfo?.arduino_version}
      </div>
      <div className="flex">
        <strong className="w-40">Last Reset Reason:</strong>{" "}
        {systemInfo?.reset_reason}
      </div>
      <div className="flex">
        <strong className="w-40">Dropped Packets:</strong>{" "}
        {systemInfo?.queue_stats?.dropped_packets}
      </div>
    </div>
  ) : (
    <> </>
  );
};

function rssiLabel(rssi: number): { label: string; color: string } {
  if (rssi >= -50) return { label: "Excellent", color: "text-green-600" };
  if (rssi >= -65) return { label: "Good", color: "text-green-500" };
  if (rssi >= -75) return { label: "Fair", color: "text-yellow-500" };
  return { label: "Poor", color: "text-red-500" };
}

// Channels from lib/Radio/MiLightRadioConfig.cpp.  PL1167_nRF24 tunes to 2 + channel, so the
// frequency is 2402 + channel MHz.  Each packet is sent on a LOW, a MID and a HIGH channel.
const MILIGHT_BANDS = {
  LOW: [9, 4, 8, 3, 6],
  MID: [40, 39, 39, 38, 41],
  HIGH: [71, 74, 70, 73, 76],
};
type MilightBand = keyof typeof MILIGHT_BANDS;
const BAND_NAMES = Object.keys(MILIGHT_BANDS) as MilightBand[];

const milightFrequencies = (band: MilightBand): number[] =>
  MILIGHT_BANDS[band].map((ch) => 2402 + ch);
const MILIGHT_FREQ_MHZ = BAND_NAMES.flatMap(milightFrequencies);

// Milight bands which fall into the 20 MHz (+/- 11 MHz with skirts) used by a WiFi channel
function bandsUsedByWifi(wifiCh: number): MilightBand[] {
  const center = wifiCh === 14 ? 2484 : 2407 + 5 * wifiCh;
  return BAND_NAMES.filter((band) =>
    milightFrequencies(band).some((f) => Math.abs(f - center) <= 11)
  );
}

function formatUptime(seconds: number): string {
  const d = Math.floor(seconds / 86400);
  const h = Math.floor((seconds % 86400) / 3600);
  const m = Math.floor((seconds % 3600) / 60);
  const s = seconds % 60;
  if (d > 0) return `${d}d ${h}h ${m}m`;
  if (h > 0) return `${h}h ${m}m ${s}s`;
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

const SpectrumBar: React.FC<{ value: number; passes: number; channel: number }> = ({
  value,
  passes,
  channel,
}) => {
  const isMilight = MILIGHT_FREQ_MHZ.includes(2400 + channel);
  return (
    <div
      className={`w-1.5 rounded-sm transition-colors ${
        value
          ? isMilight ? "bg-red-500" : "bg-orange-400"
          : isMilight ? "bg-green-500" : "bg-muted"
      }`}
      style={{ height: value ? `${8 + Math.round((value / passes) * 16)}px` : "4px" }}
      title={`Ch ${channel} (${2400 + channel} MHz)${isMilight ? " ← Milight" : ""}${value ? ` — busy in ${value}/${passes} samples` : ""}`}
    />
  );
};

const DiagnosticsSection: React.FC<{
  systemInfo: SystemInfo | null;
  isLoading: boolean;
  onRefresh: () => void;
}> = ({ systemInfo, isLoading, onRefresh }) => {
  const radio = systemInfo?.radio;
  const wifi = systemInfo?.wifi;
  const { settings } = useSettings();
  const [scanData, setScanData] = useState<z.infer<typeof schemas.RadioScan> | null>(null);
  const [isScanning, setIsScanning] = useState(false);
  const { toast } = useToast();

  if (isLoading) {
    return (
      <div className="space-y-2">
        <Skeleton className="h-4 w-[250px]" />
        <Skeleton className="h-4 w-[200px]" />
        <Skeleton className="h-4 w-[180px]" />
      </div>
    );
  }

  const rssi = wifi?.rssi;
  const rssiInfo = rssi != null ? rssiLabel(rssi) : null;
  const wifiCh = wifi?.channel;

  // Every WiFi channel people normally use overlaps one of the Milight bands.  That's harmless for
  // sending, because packets go out on several bands, but the hub only listens on one of them.
  const isLT8900 = settings?.radio_interface_type === "LT8900";
  const listenBand = settings?.rf24_listen_channel;
  const wifiBands = wifiCh ? bandsUsedByWifi(wifiCh) : [];
  const listenOverlap = !isLT8900 && listenBand != null && wifiBands.includes(listenBand);
  const freeBands = BAND_NAMES.filter((band) => !wifiBands.includes(band));

  // Remotes repeat each packet many times, so valid repeats have to count as received
  const totalRx =
    (radio?.packets_received ?? 0) + (radio?.dupes_received ?? 0) + (radio?.crc_errors ?? 0);
  const crcPct = totalRx > 0 ? Math.round(((radio?.crc_errors ?? 0) / totalRx) * 100) : null;

  const handleScan = async () => {
    setIsScanning(true);
    try {
      const data = await api.getRadio_scan();
      setScanData(data);
    } catch {
      toast({ title: "Scan failed", description: "The hub did not respond, or its nRF24 radio is not connected", variant: "destructive" });
    } finally {
      setIsScanning(false);
    }
  };

  return (
    <div className="space-y-4">
      <Button variant="outline" size="sm" onClick={onRefresh} className="flex items-center gap-1">
        <RefreshCw className="h-3 w-3" /> Refresh
      </Button>

      {/* NRF24 hardware status */}
      <div className="space-y-1">
        <h3 className="font-medium flex items-center gap-2">
          <Radio className="h-4 w-4" /> NRF24 Radio
        </h3>
        {radio?.chip_connected === false && (
          <Alert variant="destructive" className="my-2">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>NRF24 not detected!</AlertTitle>
            <AlertDescription>
              The radio chip is not responding over SPI. Check wiring (CE, CSN, SCK, MOSI, MISO, VCC, GND) and the CE/CSN pin settings under Hardware.
            </AlertDescription>
          </Alert>
        )}
        {radio?.chip_connected === true && (
          <div className="flex items-center gap-2 text-green-600 text-sm">
            <CheckCircle2 className="h-4 w-4" /> Chip connected
          </div>
        )}
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm mt-1">
          <span className="text-muted-foreground">TX Power</span>
          <span>{radio?.pa_level ?? "—"}</span>
          <span className="text-muted-foreground">Packets sent</span>
          <span>{radio?.packets_sent ?? "—"}</span>
          <span className="text-muted-foreground">Packets received</span>
          <span>{radio?.packets_received ?? "—"}</span>
          <span className="text-muted-foreground">Duplicates received</span>
          <span>{radio?.dupes_received ?? "—"}</span>
          <span className="text-muted-foreground">CRC errors</span>
          <span className={radio?.crc_errors ? "text-yellow-500 font-medium" : ""}>
            {radio?.crc_errors ?? "—"}
            {crcPct != null && radio?.crc_errors != null && radio.crc_errors > 0 && (
              <span className="ml-1 text-xs">({crcPct}%)</span>
            )}
          </span>
          {systemInfo?.uptime_s != null && (
            <>
              <span className="text-muted-foreground">Uptime</span>
              <span>{formatUptime(systemInfo.uptime_s)}</span>
            </>
          )}
        </div>
        {radio?.chip_connected && radio?.pa_level !== "MAX" && (
          <p className="text-xs text-muted-foreground mt-1">
            Tip: If devices are unreliable, try setting RF24 Power Level to MAX in Settings → Radio.
          </p>
        )}
        {crcPct != null && crcPct >= 30 && (
          <Alert className="mt-2 border-yellow-500 text-yellow-700">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>High CRC error rate ({crcPct}%)</AlertTitle>
            <AlertDescription>
              RF interference is likely. Use the spectrum scan below to identify the source.
            </AlertDescription>
          </Alert>
        )}
      </div>

      {/* WiFi signal */}
      <div className="space-y-1">
        <h3 className="font-medium flex items-center gap-2">
          <Wifi className="h-4 w-4" /> WiFi Signal
        </h3>
        <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">
          <span className="text-muted-foreground">RSSI</span>
          <span className={rssiInfo?.color ?? ""}>
            {rssi != null ? `${rssi} dBm` : "—"}
            {rssiInfo && ` (${rssiInfo.label})`}
          </span>
          <span className="text-muted-foreground">Channel</span>
          <span>{wifiCh ?? "—"}</span>
          <span className="text-muted-foreground">Router</span>
          <span className="font-mono text-xs">{wifi?.bssid ?? "—"}</span>
        </div>
        {rssi != null && rssi < -75 && (
          <p className="text-xs text-yellow-600 mt-1">
            Weak WiFi signal may cause web UI slowness. Consider moving the hub closer to the router.
          </p>
        )}
        {listenOverlap && (
          <Alert className="mt-2 border-yellow-500 text-yellow-700">
            <AlertTriangle className="h-4 w-4" />
            <AlertTitle>WiFi/Milight channel overlap (WiFi ch {wifiCh})</AlertTitle>
            <AlertDescription>
              Your WiFi uses the same frequencies as the {listenBand} channel the hub listens on, so it may miss
              packets from remotes. Try setting the listen channel to {freeBands.join(" or ")} in Settings → Radio.
            </AlertDescription>
          </Alert>
        )}
      </div>

      {/* RF Spectrum scan */}
      <div className="space-y-2">
        <h3 className="font-medium flex items-center gap-2">
          <ScanLine className="h-4 w-4" /> RF Spectrum (2.4 GHz)
        </h3>
        <p className="text-xs text-muted-foreground">
          {isLT8900
            ? "Not supported by the LT8900 radio."
            : "Samples 2400–2499 MHz repeatedly for about a second. Taller bars were busy more often. Weak or occasional signals can still be missed."}
        </p>
        <Button variant="outline" size="sm" onClick={handleScan} disabled={isScanning || isLT8900} className="flex items-center gap-1">
          <ScanLine className="h-3 w-3" />
          {isScanning ? "Scanning…" : "Scan RF Spectrum"}
        </Button>
        {scanData && (
          <div className="mt-2">
            <div className="flex items-end gap-px overflow-x-auto pb-1" style={{ height: "28px" }}>
              {scanData.hits.map((val, ch) => (
                <SpectrumBar key={ch} value={val} passes={scanData.passes} channel={ch} />
              ))}
            </div>
            <div className="flex justify-between text-xs text-muted-foreground mt-1">
              <span>2400 MHz</span>
              <span>2450 MHz</span>
              <span>2499 MHz</span>
            </div>
            <div className="flex gap-4 text-xs mt-1">
              <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-sm bg-green-500"/> Milight ch — nothing detected</span>
              <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-sm bg-red-500"/> Milight ch — interference</span>
              <span className="flex items-center gap-1"><span className="inline-block w-2 h-2 rounded-sm bg-orange-400"/> Other interference</span>
            </div>
            <p className="text-xs text-muted-foreground mt-1">
              Channels with activity: {scanData.hits.filter((v) => v > 0).length} / {scanData.hits.length}
            </p>
          </div>
        )}
      </div>
    </div>
  );
};

export const SystemSettings: React.FC<NavChildProps<"system">> = () => {
  const { about, isLoadingAbout, reloadAbout } = useSettings();

  return (
    <FieldSections>
      <FieldSection title="🖥️ System Information" fields={[]}>
        <SystemInfoSection systemInfo={about} isLoading={isLoadingAbout} />
      </FieldSection>
      <FieldSection title="📡 Radio & WiFi Diagnostics" fields={[]}>
        <DiagnosticsSection systemInfo={about} isLoading={isLoadingAbout} onRefresh={reloadAbout} />
      </FieldSection>
      <FieldSection title="🔧 Firmware" fields={[]}>
        <FirmwareSection
          currentVersion={about?.version ?? null}
          variant={about?.variant ?? null}
        />
      </FieldSection>
      <FieldSection title="💾 Backups" fields={[]}>
        <BackupsSection />
      </FieldSection>
      <FieldSection title="🔄 Reboot" fields={["auto_restart_period"]}>
        <ActionSection />
      </FieldSection>
    </FieldSections>
  );
};
