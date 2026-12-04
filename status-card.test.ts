import { expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createModule } from "./index.ts";
import { loadStatusCardTheme } from "./status-card-renderer.ts";

test("默认状态和 Pro 别名向所有普通会话提供完整来源，缺素材时保留文字诊断", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lotus-status-missing-"));
  const previous = process.env.LOTUS_SYSTEM_STATUS_THEME_DIR;
  process.env.LOTUS_SYSTEM_STATUS_THEME_DIR = directory;
  try {
    const calls: boolean[] = [];
    const { commands, aliases, fallback } = createModule({
      runtimeStatus(_context, pro) { calls.push(pro); return { accounts: [] }; },
      async messageStatistics(args) { return `统计：${args}`; },
    });
    for (const message_type of ["group", "private", "terminal"] as const) {
      const context = { message_type, isMaster: false, self_id: 41, user_id: 42 };
      expect(await commands["#状态"]("", context)).toContain("运行诊断");
      expect(await commands["#状态Pro"]("", context)).toContain("运行诊断");
    }
    expect(calls).toEqual(Array(6).fill(true));
    expect(await commands["#状态"]("", { message_type: "private", isMaster: false, isDelegated: true })).toBeUndefined();
    expect(calls).toHaveLength(6);
    expect(aliases["#状态pro"]).toBe("#状态Pro");
    expect(await commands["#状态"]("用户 42", { message_type: "group", isMaster: false })).toBe("统计：用户 42");
    expect(await fallback("帮助", { message_type: "group", isMaster: false })).toBe(commands["#帮助"]());
  } finally {
    if (previous === undefined) delete process.env.LOTUS_SYSTEM_STATUS_THEME_DIR; else process.env.LOTUS_SYSTEM_STATUS_THEME_DIR = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test("本地状态卡主题引用不得通过符号链接读取主题目录外的资产", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lotus-status-theme-"));
  try {
    const theme = join(directory, "theme");
    await mkdir(join(theme, "state/img/bg"), { recursive: true });
    const outside = join(directory, "outside.jpg");
    await writeFile(outside, "outside file");
    await symlink(outside, join(theme, "state/img/bg/1.jpg"));
    expect(await loadStatusCardTheme(theme)).toBeUndefined();
  } finally {
    await rm(directory, { recursive: true, force: true });
  }
});

test("状态账号头像与在线图标读取原主题，缺失或越界时保留该状态卡主题", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lotus-status-portrait-"));
  const theme = join(directory, "theme");
  const config = join(directory, "state.yaml");
  const previous = process.env.LOTUS_SYSTEM_STATUS_CONFIG;
  process.env.LOTUS_SYSTEM_STATUS_CONFIG = config;
  try {
    await mkdir(join(theme, "state/img/bg"), { recursive: true });
    await mkdir(join(theme, "state/icon"), { recursive: true });
    await writeFile(config, "style: {backdropDefault: 1.png}\n");
    const pixel = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+a88YAAAAASUVORK5CYII=", "base64");
    const avatar = join(theme, "state/img/default_avatar.jpg");
    const online = join(theme, "state/icon/11.png");
    await writeFile(join(theme, "state/img/bg/1.png"), pixel);
    expect((await loadStatusCardTheme(theme))?.photo.name).toBe("1.png");
    expect((await loadStatusCardTheme(theme))?.avatar).toBeUndefined();
    expect((await loadStatusCardTheme(theme))?.online).toBeUndefined();

    await writeFile(avatar, pixel);
    await writeFile(online, pixel);
    const original = await loadStatusCardTheme(theme);
    expect(original?.avatar?.width).toBe(1);
    expect(original?.online?.width).toBe(1);

    await rm(avatar);
    await rm(online);
    const outside = join(directory, "outside.png");
    await writeFile(outside, pixel);
    await symlink(outside, avatar);
    await symlink(outside, online);
    const fallback = await loadStatusCardTheme(theme);
    expect(fallback?.photo.name).toBe("1.png");
    expect(fallback?.avatar).toBeUndefined();
    expect(fallback?.online).toBeUndefined();

    await rm(avatar);
    await rm(online);
    await writeFile(avatar, "corrupted image");
    await writeFile(online, "corrupted image");
    const corrupted = await loadStatusCardTheme(theme);
    expect(corrupted?.photo.name).toBe("1.png");
    expect(corrupted?.avatar).toBeUndefined();
    expect(corrupted?.online).toBeUndefined();
  } finally {
    if (previous === undefined) delete process.env.LOTUS_SYSTEM_STATUS_CONFIG;
    else process.env.LOTUS_SYSTEM_STATUS_CONFIG = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test("裸旧状态按全局 defaultState 分流，核心状态统计和其它消息保留原路由", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lotus-status-config-"));
  const config = join(directory, "state.yaml");
  const previous = process.env.LOTUS_SYSTEM_STATUS_CONFIG;
  process.env.LOTUS_SYSTEM_STATUS_CONFIG = config;
  try {
    const { commands, fallback } = createModule({
      async messageStatistics(args) { return `统计：${args}`; },
    });
    const group = { message_type: "group", isMaster: false } as const;
    expect(await fallback("状态", group)).toBeUndefined();
    expect(await fallback("椰奶状态", group)).toBeUndefined();
    await writeFile(config, "defaultState: false\n");
    expect(await fallback("状态", group)).toBeUndefined();
    await writeFile(config, "defaultState: 'true'\n");
    expect(await fallback("状态", group)).toBeUndefined();
    await writeFile(config, "defaultState: true\n");
    expect(await fallback("状态", group)).toContain("Lotus-Yunzai 正在运行");
    expect(await fallback("状态 用户 42", group)).toBeUndefined();
    expect(await fallback("#状态帮助", group)).toBeUndefined();
    expect(await commands["#状态"]("用户 42", group)).toBe("统计：用户 42");
  } finally {
    if (previous === undefined) delete process.env.LOTUS_SYSTEM_STATUS_CONFIG;
    else process.env.LOTUS_SYSTEM_STATUS_CONFIG = previous;
    await rm(directory, { recursive: true, force: true });
  }
});

test("裸状态仍受 defaultState 控制，旧 noPro 不会切断完整状态及 Pro 别名", async () => {
  const directory = await mkdtemp(join(tmpdir(), "lotus-status-alias-"));
  const config = join(directory, "state.yaml");
  const previousConfig = process.env.LOTUS_SYSTEM_STATUS_CONFIG, previousTheme = process.env.LOTUS_SYSTEM_STATUS_THEME_DIR;
  process.env.LOTUS_SYSTEM_STATUS_CONFIG = config; process.env.LOTUS_SYSTEM_STATUS_THEME_DIR = directory;
  try {
    const full: boolean[] = [];
    const { commands, fallback } = createModule({ runtimeStatus(_context, pro) { full.push(pro); return { accounts: [] }; } });
    const group = { message_type: "group", isMaster: false, self_id: 51, user_id: 52 } as const;
    await writeFile(config, "defaultState: false\nnoPro: true\n");
    expect(await fallback("状态Pro", group)).toBeUndefined();
    expect(await commands["#状态"]("", group)).toContain("运行诊断");
    expect(await commands["#状态Pro"]("", group)).toContain("运行诊断");
    await writeFile(config, "defaultState: true\nnoPro: true\n");
    for (const alias of ["状态", "状态Pro", "状态pro"]) expect(await fallback(alias, group)).toContain("运行诊断");
    expect(full).toEqual(Array(5).fill(true));
    expect(await fallback("状态prodebug", group)).toBeUndefined();
  } finally {
    if (previousConfig === undefined) delete process.env.LOTUS_SYSTEM_STATUS_CONFIG; else process.env.LOTUS_SYSTEM_STATUS_CONFIG = previousConfig;
    if (previousTheme === undefined) delete process.env.LOTUS_SYSTEM_STATUS_THEME_DIR; else process.env.LOTUS_SYSTEM_STATUS_THEME_DIR = previousTheme;
    await rm(directory, { recursive: true, force: true });
  }
});
