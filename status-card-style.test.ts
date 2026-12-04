import { expect, test } from "bun:test";
import { statusPanelLayout } from "./status-card-renderer.ts";
import { mergeLegacyStatusConfig } from "./status-background.ts";
import { parseStatusGradient, statusCardStyle } from "./status-card-style.ts";

test("普通与 Pro 沿用旧昵称渐变、状态徽标、圆环阈值和图表配色", () => {
  const settings = mergeLegacyStatusConfig({
    style: { progressBarColor: { high: "#ff4000" }, botInfoColor: { platform: "#aabbcc" } },
  }, {
    style: { startColumn: false, BotNameColor: "gradient:271.14deg,#001bff 0.98%,rgba(255,240,0,0.8) 95%",
      progressBarColor: { low: ["#123456", "bad"], high: "#fff", medium: "#ff0" },
      redisInfoValColor: "#030405", botInfoColor: { botVersion: "#ffeedd", contacts: ["#faffff"] },
      backdrop: "https://never.invalid/" },
    chartsCfg: { color: ["#012345", "#6789ab"] },
  });
  const result = statusCardStyle(settings);
  expect(result.startColumn).toBe(false);
  expect(result.nameGradient).toEqual({ angle: 271.14, stops: [
    { color: "#001bff", position: 0.0098 }, { color: "rgba(255,240,0,0.8)", position: 0.95 },
  ] });
  expect(result.progressLow).toEqual(["#123456"]);
  expect(result.progressMedium).toBe("#ff0");
  expect(result.progressHigh).toBe("#ff4000");
  expect(result.redisValueColor).toBe("#030405");
  expect(result.botVersionColor).toBe("#ffeedd");
  expect(result.botPlatformColor).toBe("#aabbcc");
  expect(result.contactColors).toEqual(["#faffff"]);
  expect(result.chartColors).toEqual(["#012345", "#6789ab"]);
  expect(settings.style).not.toHaveProperty("backdrop");
  expect(parseStatusGradient("gradient:90deg, rgb(,,), #fff")).toBeUndefined();
  expect(parseStatusGradient("gradient:90deg, #000 70%, #fff 40%")).toBeUndefined();
});

test("按实际高度每四千像素分列，上限四列且单面板不截断", () => {
  expect(statusPanelLayout([500, 500, 650], true).columns).toBe(1);
  expect(statusPanelLayout([1800, 1800, 1800], true).columns).toBe(2);
  expect(statusPanelLayout([2900, 2900, 2900], true).columns).toBe(3);
  expect(statusPanelLayout([4000, 4000, 4000, 4000, 4000], true).columns).toBe(4);
  expect(statusPanelLayout([4000, 4000, 4000, 4000], false).columns).toBe(1);
  for (const heights of [[1800,1800,1800],[2900,2900,2900],[4000,4000,4000,4000,4000]]) {
    const layout=statusPanelLayout(heights,true);
    expect(layout.placements).toHaveLength(heights.length);
    for (const [i,p] of layout.placements.entries()) expect(p.y+heights[i]!).toBeLessThanOrEqual(layout.footerY);
  }
});

test('status detail wrapping preserves full content and grapheme clusters instead of ellipsizing',async()=>{
 const {statusWrappedLines}=await import('./status-card-renderer.ts');
 const input='GPU NVIDIA RTX A4000 · 显存 7.0 GiB / 16.0 GiB 👨‍👩‍👧‍👦';
 const lines=statusWrappedLines(input,12,s=>[...new Intl.Segmenter(undefined,{granularity:'grapheme'}).segment(s)].length);
 expect(lines.join('')).toBe(input);expect(lines.length).toBeGreaterThan(1);expect(lines.at(-1)).toContain('👨‍👩‍👧‍👦');
 expect(lines.some(s=>s.includes('…'))).toBe(false);
 expect(statusWrappedLines('显存 8.5 GiB / 16.0 GiB',15,s=>s.length).some(line=>line.includes('16.0'))).toBe(true);
 expect(statusWrappedLines('A\nB',20,s=>s.length)).toEqual(['A','B']);
});
