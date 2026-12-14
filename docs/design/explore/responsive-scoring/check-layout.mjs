// Programmatic layout self-check for responsive-scoring prototypes.
// Usage: node check-layout.mjs  (run from docs/design/explore/responsive-scoring/)
import { chromium } from "playwright";
import { pathToFileURL } from "url";
import path from "path";

const dir = path.resolve(process.cwd(), "../docs/design/explore/responsive-scoring");
const viewports = [
  { name: "portrait", width: 390, height: 844 },
  { name: "landscape", width: 844, height: 390 },
];
const files = ["01-slim-sheet.html", "02-inline-expand.html", "03-landscape-split.html"];
let failures = 0;

const browser = await chromium.launch();
for (const file of files) {
  for (const vp of viewports) {
    for (const hash of file.startsWith("01") ? ["", "#open"] : [""]) {
      const page = await browser.newPage({ viewport: { width: vp.width, height: vp.height } });
      await page.goto(pathToFileURL(path.join(dir, file)).href + hash);
      await page.waitForTimeout(700); // let transitions settle
      const report = await page.evaluate(() => {
        const out = { hOverflow: document.documentElement.scrollWidth - window.innerWidth, small: [], sheet: null };
        for (const el of document.querySelectorAll("button, input, a")) {
          const r = el.getBoundingClientRect();
          if (r.width === 0 && r.height === 0) continue; // hidden
          if (r.height < 44 || r.width < 44)
            out.small.push(`${el.className || el.tagName} ${Math.round(r.width)}x${Math.round(r.height)}`);
        }
        const sheet = document.querySelector(".sheet, .expand-zone, .dock");
        if (sheet) {
          const r = sheet.getBoundingClientRect();
          const vis = getComputedStyle(sheet).visibility !== "hidden" && r.width > 0 && r.height > 0;
          out.sheet = { visible: vis, x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height),
            right: Math.round(window.innerWidth - r.right), bottom: Math.round(window.innerHeight - r.bottom) };
          // closed sheets are parked offscreen by design; only flag panels that
          // are supposed to be visible (open sheet, dock, expand-zone)
          const shouldShow = !sheet.classList.contains("sheet") || sheet.classList.contains("open");
          if (vis && shouldShow && (r.right > window.innerWidth + 1 || r.bottom > window.innerHeight + 1 || r.x < -1 || r.y < -1))
            out.sheetOffscreen = true;
        }
        return out;
      });
      const tag = `${file} @${vp.name}${hash}`;
      const problems = [];
      if (report.hOverflow > 0) problems.push(`horizontal overflow ${report.hOverflow}px`);
      if (report.small.length) problems.push(`tap targets <44px: ${report.small.join("; ")}`);
      if (report.sheetOffscreen) problems.push(`panel offscreen: ${JSON.stringify(report.sheet)}`);
      if (problems.length) { failures++; console.log(`FAIL ${tag}: ${problems.join(" | ")}`); }
      else console.log(`ok   ${tag}  sheet=${JSON.stringify(report.sheet)}`);
      await page.close();
    }
  }
}
await browser.close();
console.log(failures ? `\n${failures} FAILURES` : "\nAll checks passed");
process.exit(failures ? 1 : 0);