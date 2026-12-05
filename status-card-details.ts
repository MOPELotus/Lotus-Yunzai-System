import { statusCpuModel } from "./status-cpu-model.ts";
import { createTranslator as createTextTranslator } from "../../packages/i18n/index.ts";
import messageCatalog from "./i18n/zh-CN.json";
const $t = createTextTranslator("system", messageCatalog.messages);
import { execFile } from "node:child_process";
import { readFile, readdir, statfs } from "node:fs/promises";
import { arch, availableParallelism, cpus, release, totalmem } from "node:os";
import { basename } from "node:path";
import { promisify } from "node:util";
import { setTimeout } from "node:timers/promises";
import { readStatusIoCounters, statusNetworkInterface, statusIoRates, statusDiskDeviceRates, type StatusIoCounters } from "./status-monitor-io.ts";
import type { RuntimeStatusRedis, StatusResource } from "./status-card-data.ts";

export interface StatusDetailSection {
  readonly title: string;
  readonly icon: "磁盘" | "网络" | "redis" | "进程负载" | "系统";
  readonly rows: readonly (readonly [string, string, number?])[];
}

const execute = promisify(execFile);
const diskTypes = new Set(["apfs", "btrfs", "exfat", "ext2", "ext3", "ext4", "f2fs", "fuseblk", "jfs", "ntfs", "ntfs3",
  "reiserfs", "vfat", "xfs", "zfs"]);

function label(value: string) {
  return value.replace(/[\p{Cc}\p{Cf}]/gu, "").trim().slice(0, 96);
}

function bytes(value: number | bigint) {
  const units = ["B", "KiB", "MiB", "GiB", "TiB", "PiB"];
  let amount = Number(value);
  let unit = 0;
  while (amount >= 1024 && unit < units.length - 1) {
    amount /= 1024;
    unit++;
  }
  return `${amount.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

export function parseStatusMounts(raw: string) {
  const all = new Map<string, string>();
  for (const row of raw.split("\n")) {
    const [mount, fileSystem] = row.split(" - ", 2);
    const fields = mount?.split(" ");
    if (!fields || !diskTypes.has(fileSystem?.split(" ")[0] ?? "") || !fields[2] || !fields[4]) continue;
    const path = fields[4].replace(/\\(040|011|012|134)/gu, (_, code: string) => String.fromCharCode(parseInt(code, 8)));
    if (!path.startsWith("/") || path.includes("\x00") || path.split("/").some(part => part.startsWith("."))) continue;
    if (path === "/" || !all.has(fields[2])) all.set(fields[2], path);
  }
  const paths = [...all.values()];
  return ["/", ...paths.filter(path => path !== "/")].slice(0, 16);
}

async function filesystemRows() {
  const mounts = process.platform === "linux"
    ? await readFile("/proc/self/mountinfo", "utf8").then(parseStatusMounts, () => ["/"])
    : [process.platform === "win32" ? process.cwd().slice(0, 3) : process.platform === "darwin" ? "/System/Volumes/Data" : "/"];
  const sampled = await Promise.all(mounts.map(async (path, i) => {
    const info = await statfs(path, { bigint: true }).catch(() => undefined);
    if (!info || info.bsize <= 0n || info.blocks <= 0n || info.bfree < 0n || info.bfree > info.blocks ||
        info.bavail < 0n || info.bavail > info.blocks) return;
    const used = (info.blocks - info.bfree) * info.bsize;
    const total = info.blocks * info.bsize;
    const percentage = Number(used * 100n / total);
    return [i === 0 ? $t("status-card-details.text_42ee2863b6") : $t("status-card-details.text_070b144e86", { "i": i }),
      $t("status-card-details.text_e1af2af03d", { "value1": bytes(used), "value2": bytes(total), "percentage": percentage, "value4": bytes(info.bavail * info.bsize) }), percentage] as const;
  }));
  return sampled.filter(row => row !== undefined);
}

export function parseStatusGpu(raw: string): StatusResource[] {
  return raw.trim().split("\n").flatMap(row => {
    const fields = row.split(",").map(value => value.trim());
    if (fields.length !== 4) return [];
    const [name, load, used, total] = fields;
    if (!name || !load || !used || !total || ![load, used, total].every(value => /^\d+(?:\.\d+)?$/u.test(value))) return [];
    const [percent, usedMib, capacityMib] = [Number(load), Number(used), Number(total)];
    if (percent > 100 || capacityMib <= 0 || usedMib > capacityMib || !Number.isFinite(capacityMib)) return [];
    return [{ title: "GPU", percent, detail: label(name),
      info: [$t("status-card-details.text_d606fcd461", { "value1": bytes(usedMib * 1024 ** 2), "value2": bytes(capacityMib * 1024 ** 2) })] }];
  }).slice(0, 8);
}

async function gpuResources() {
  const command = Bun.which("nvidia-smi");
  if (!command) return [];
  return execute(command, ["--query-gpu=name,utilization.gpu,memory.used,memory.total", "--format=csv,noheader,nounits"],
    { timeout: 700, maxBuffer: 16 * 1024, windowsHide: true }).then(({ stdout }) => parseStatusGpu(stdout), () => []);
}

interface ProcessReading {
  readonly name: string;
  readonly state: string;
  readonly ticks: number;
  readonly started: number;
  readonly memory: number;
}

export function parseStatusProcess(stat: string, status: string): ProcessReading | undefined {
  const begin = stat.indexOf("(");
  const end = stat.lastIndexOf(")");
  if (begin < 0 || end <= begin) return;
  const values = stat.slice(end + 1).trim().split(/\s+/u);
  const ticks = Number(values[11]) + Number(values[12]);
  const started = Number(values[19]);
  const memory = Number(/^VmRSS:\s+(\d+) kB$/mu.exec(status)?.[1] ?? 0) * 1024;
  if (!values[0] || !Number.isSafeInteger(ticks) || ticks < 0 || !Number.isSafeInteger(started) ||
      started < 0 || !Number.isSafeInteger(memory)) return;
  return { name: label(stat.slice(begin + 1, end)), state: values[0], ticks, started, memory };
}

async function statusProcesses(directory = "/proc") {
  const entries = await readdir(directory).catch(() => []);
  const pids = entries.filter(entry => /^\d{1,9}$/u.test(entry)).slice(0, 2048);
  const rows = new Map<string, ProcessReading>();
  for (let index = 0; index < pids.length; index += 64) {
    await Promise.all(pids.slice(index, index + 64).map(async pid => {
      const statFile = directory + "/" + pid + "/stat";
      const [stat, status] = await Promise.all([
        readFile(statFile, "utf8").catch(() => ""), readFile(directory + "/" + pid + "/status", "utf8").catch(() => ""),
      ]);
      const row = parseStatusProcess(stat, status);
      if (row) rows.set(pid, row);
    }));
  }
  return rows;
}

async function cpuTicks() {
  const raw = await readFile("/proc/stat", "utf8").catch(() => "");
  const line = /^cpu\s+(\d+(?:\s+\d+){3,})/mu.exec(raw)?.[1];
  return line ? line.split(/\s+/u).slice(0, 8).reduce((sum, value) => sum + Number(value), 0) : 0;
}

function processRows(previous: ReadonlyMap<string, ProcessReading>, current: ReadonlyMap<string, ProcessReading>,
  elapsedTicks: number, config?: Record<string, unknown>): StatusDetailSection["rows"] {
  const filter = literalNames(config?.filterList);
  const counts = { running: 0, sleeping: 0, blocked: 0, other: 0 };
  const full = [...current].flatMap(([pid, process]) => {
    if (filter.includes(process.name)) return [];
    if (process.state === "R") counts.running++;
    else if (process.state === "D") counts.blocked++;
    else if (process.state === "S" || process.state === "I") counts.sleeping++;
    else counts.other++;
    const before = previous.get(pid);
    const cpu = before?.started === process.started && elapsedTicks > 0 && process.ticks >= before.ticks
      ? (process.ticks - before.ticks) / elapsedTicks * availableParallelism() * 100 : undefined;
    return [{ pid, cpu, ...process }];
  });
  if (!full.length) return [];
  const top = object(config?.showMax);
  const order = top?.order;
  const limit = typeof top?.showNum === "number" && Number.isSafeInteger(top.showNum)
    ? Math.max(0, Math.min(16, top.showNum)) : 6;
  const byCpu = [...full].sort((a, b) => (b.cpu ?? -1) - (a.cpu ?? -1));
  const byMemory = [...full].sort((a, b) => b.memory - a.memory);
  const selected = top?.show === false ? [] : order === "cpu" ? byCpu.slice(0, limit)
    : order === "cpu_mem" ? [...byCpu.slice(0, Math.ceil(limit / 2)), ...byMemory.slice(0, Math.floor(limit / 2))]
      : byMemory.slice(0, limit);
  const names = processNames(config?.list);
  const observed = [...new Map([...selected, ...full.filter(row => names.includes(row.name))].map(row => [row.pid, row])).values()];
  return [
    [$t("status-card-details.text_2b1548cd60"), $t("status-card-details.text_b3c5c0e4ae", { "length": full.length, "running": counts.running, "sleeping": counts.sleeping, "blocked": counts.blocked, "other": counts.other })],
    ...observed.slice(0, 20).map(row => [row.name || $t("status-card-details.text_9bfb43ada1"), `CPU ${row.cpu === undefined ? "—" : row.cpu.toFixed(1) + "%"}　RAM ${bytes(row.memory)}`] as const),
  ];
}

function literalNames(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((name): name is string => typeof name === "string" && name.length <= 96).slice(0, 64) : [];
}

function shellName() {
  const shell = process.env.SHELL ?? process.env.COMSPEC ?? process.env.ComSpec ?? "";
  return label(basename(shell.replaceAll("\\", "/")));
}

function processNames(value: unknown) {
  const ownTitle = "$process.title";
  const shellExpression = "$(process.env.SHELL || process.env.COMSPEC || 'sh').split(/\\/|\\\\/).at(-1)";
  return literalNames(value).flatMap(name => {
    if (name === ownTitle) return label(process.title);
    if (name === shellExpression) return shellName() || "sh";
    if (!name.startsWith("$")) return name;
    return [];
  });
}

function object(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === "object" && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}

function totalTraffic(snapshot: StatusIoCounters["network"]) {
  if (!snapshot) return;
  let sent = 0n;
  let received = 0n;
  for (const [tx, rx] of snapshot.counters.values()) {
    sent += tx;
    received += rx;
  }
  return [sent, received] as const;
}

function redisRows(redis: RuntimeStatusRedis): StatusDetailSection["rows"] {
  const value = (key: keyof RuntimeStatusRedis) => redis[key] ?? "—";
  const capacity = redis.maxMemory || totalmem();
  const used = redis.usedMemory;
  const percentage = used !== undefined && capacity > 0 ? `（${(used / capacity * 100).toFixed(2)}%）` : "";
  return [
    [$t("status-card-details.text_5f76b2bf82"), $t("status-card-details.text_84cb5350f1", { "value1": value("version"), "value2": value("uptime") })],
    [$t("status-card-details.text_7d8f8c37ec"), $t("status-card-details.text_7252c30a04", { "value1": used === undefined ? "—" : bytes(used), "percentage": percentage, "value3": redis.peakMemory === undefined ? "—" : bytes(redis.peakMemory), "value4": redis.maxMemory ? $t("status-card-details.text_84bd004d86") + bytes(redis.maxMemory) : "" })],
    [$t("status-card-details.text_a5574109f0"), $t("status-card-details.text_01c7744ff5", { "value1": value("clients"), "value2": value("blocked"), "value3": value("connections") })],
    [$t("status-card-details.text_5f99b7a110"), redis.commands !== undefined ? new Intl.NumberFormat("en-US").format(redis.commands) : "—"],
    ...redis.databases.map(db => [`db${db.index}`, $t("status-card-details.text_2f517a7f21", { "keys": db.keys, "expires": db.expires, "averageTtl": db.averageTtl })] as const),
  ];
}

async function readBoundedText(file: string, maximum: number) {
  const source = Bun.file(file);
  if (!await source.exists() || source.size > maximum) return "";
  return source.slice(0, maximum).text().catch(() => "");
}

async function linuxPackageCounts() {
  const [debian, alpine, arc, flatpak] = await Promise.all([
    readBoundedText("/var/lib/dpkg/status", 16 * 1024 * 1024),
    readBoundedText("/lib/apk/db/installed", 16 * 1024 * 1024),
    readdir("/var/lib/pacman/local", { withFileTypes: true }).catch(() => []),
    readdir("/var/lib/flatpak/app", { withFileTypes: true }).catch(() => []),
  ]);
  const counts = [
    ["dpkg", [...debian.matchAll(/^Status: install ok installed$/gmu)].length],
    ["apk", [...alpine.matchAll(/^P:.+/gmu)].length],
    ["pacman", arc.filter(dir => dir.isDirectory()).length],
    ["flatpak", flatpak.filter(dir => dir.isDirectory()).length],
  ] as const;
  return counts.filter(([, count]) => count > 0).map(([name, count]) => `${count} (${name})`).join(" · ");
}

export function parseStatusDisplayModes(value: string) {
  return [...new Set([...value.matchAll(/^([1-9]\d{2,4}x[1-9]\d{2,4})$/gmu)].map(([, mode]) => mode!))].slice(0, 4);
}

async function linuxDisplayModes() {
  const root = "/sys/class/drm";
  const entries = await readdir(root).catch(() => []);
  const connectors = entries.filter(name => /^card\d+-[\w-]{1,40}$/u.test(name)).slice(0, 24);
  const modes = await Promise.all(connectors.map(async name => {
    const connector = root + "/" + name;
    const status = await readFile(connector + "/status", "utf8").catch(() => "");
    if (status.trim() !== "connected") return [];
    return parseStatusDisplayModes(await readFile(connector + "/modes", "utf8").catch(() => ""));
  }));
  return [...new Set(modes.flat())].slice(0, 8).join(" · ");
}

async function systemDetails(gpu: readonly StatusResource[]) {
  const localAttribute = (file: string) => process.platform === "linux"
    ? readFile(file, "utf8").then(label, () => "") : Promise.resolve("");
  const linux = process.platform === "linux";
  const [os, board, bios, biosDate, vendor, product, packages, displays] = await Promise.all([
    process.platform === "linux"
      ? readFile("/etc/os-release", "utf8").then(raw => label(/^PRETTY_NAME="?([^"\n]+)"?$/mu.exec(raw)?.[1] ?? ""), () => "")
      : "",
    localAttribute("/sys/class/dmi/id/board_name"),
    localAttribute("/sys/class/dmi/id/bios_version"),
    localAttribute("/sys/class/dmi/id/bios_date"),
    localAttribute("/sys/class/dmi/id/sys_vendor"),
    localAttribute("/sys/class/dmi/id/product_name"),
    linux ? linuxPackageCounts() : "",
    linux ? linuxDisplayModes() : "",
  ]);
  const cpu = label(statusCpuModel(cpus()[0]?.model ?? ""));
  const shell = shellName();
  const host = [...new Set([vendor, product].filter(Boolean))].join(" · ");
  return { title: "FastFetch", icon: "系统", rows: [
    [$t("status-card-details.text_5b50d7c4b5"), os || process.platform], [$t("status-card-details.text_416baf7ad2"), release()], [$t("status-card-details.text_8b784b6288"), arch()],
    [$t("status-card-details.text_43b8de30fe"), [cpu, $t("status-card-details.text_b98e46cb02", { "value1": availableParallelism() })].filter(Boolean).join(" · ")],
    ...gpu.flatMap(item => item.detail ? [["GPU", item.detail] as const] : []),
    [$t("status-card-details.text_ddc00e6620"), bytes(totalmem())],
    ...(board ? [[$t("status-card-details.text_0c8c71a8c4"), board] as const] : []),
    ...(bios ? [["BIOS", [bios, biosDate].filter(Boolean).join(" · ")] as const] : []),
    ...(packages ? [[$t("status-card-details.text_26b9c4d244"), packages] as const] : []),
    ...(host ? [[$t("status-card-details.text_e87d9f23a3"), host] as const] : []),
    ...(shell ? [[$t("status-card-details.text_e2a76ef1f1"), shell] as const] : []),
    ...(displays ? [[$t("status-card-details.text_a157197299"), displays] as const] : []),
  ] } as const satisfies StatusDetailSection;
}

export async function collectStatusDetails(config: Record<string, unknown>, redis?: RuntimeStatusRedis) {
  const processConfig = object(config.processLoad);
  const includeProcess = process.platform === "linux" && processConfig?.show !== false;
  const readIo = () => readStatusIoCounters(statusNetworkInterface(config));
  const first = await readIo();
  const [last, volumes, gpu, processes] = await Promise.all([
    setTimeout(160).then(readIo),
    filesystemRows(),
    gpuResources(),
    includeProcess ? (async () => {
      const [previous, before] = await Promise.all([statusProcesses(), cpuTicks()]);
      await setTimeout(160);
      const [current, after] = await Promise.all([statusProcesses(), cpuTicks()]);
      return processRows(previous, current, after - before, processConfig);
    })() : [],
  ]);
  const disks = statusDiskDeviceRates(first.disk, last.disk, config.hideIdleDiskIo !== false);
  const network = statusIoRates(first.network, last.network);
  const traffic = totalTraffic(last.network);
  const sections: StatusDetailSection[] = [];
  if (volumes.length || disks.length) sections.push({ title: $t("status-card-details.text_f1a586cb6b"), icon: "磁盘", rows: [...volumes,
    ...disks.map(({name, rates}) => [[$t("status-card-details.text_6acb471003"), label(name)].join(" · "), rates ? $t("status-card-details.text_a6880fdafb", { "value1": bytes(rates[0]), "value2": bytes(rates[1]) }) : "—"] as const)] });
  if (network || traffic) sections.push({ title: $t("status-card-details.text_a4e0c07e95"), icon: "网络", rows: [
    ...(last.network?.interfaces?.length ? [[$t("status-card-details.network-interface.label"), label(last.network.interfaces.join(", "))] as const] : []),
    ...(network ? [[$t("status-card-details.text_c6252615ab"), $t("status-card-details.text_d3de1e9672", { "value1": bytes(network[0]), "value2": bytes(network[1]) })] as const] : []),
    ...(traffic ? [[$t("status-card-details.text_d5834c7625"), $t("status-card-details.text_c554419494", { "value1": bytes(traffic[0]), "value2": bytes(traffic[1]) })] as const] : []),
  ] });
  if (redis && config.showRedisInfo !== false) sections.push({ title: $t("status-card-details.text_1150037c93"), icon: "redis", rows: redisRows(redis) });
  if (processes.length) sections.push({ title: $t("status-card-details.text_663e388486"), icon: "进程负载", rows: processes });
  if (config.showFastFetch !== false) sections.push(await systemDetails(gpu));
  return { gpu, sections };
}
