/**
 * Share card for a comparison: one PNG made on the phone with a canvas (no server, no extra service).
 * It only draws numbers that are already on the comparison screen.
 */

export interface ShareCardSide {
  name: string;
  club: string | null;
  /** One line such as "مهاجم · 38 سنة". */
  detail: string | null;
  image: string | null;
}

export interface ShareCardRow {
  label: string;
  a: string;
  b: string;
  ratioA: number;
  ratioB: number;
  leader: "a" | "b" | "tie";
}

export interface ShareCardInput {
  a: ShareCardSide;
  b: ShareCardSide;
  /** At most five rows are drawn. */
  rows: readonly ShareCardRow[];
  /** Where the numbers come from (drawn small at the bottom). */
  note: string;
  /** Address shown under the card. */
  site: string;
}

export type ShareOutcome = "shared" | "downloaded" | "copied" | "cancelled" | "unsupported";

const W = 1080;
const H = 1350;
const COLOR_A = "#78c6f5";
const COLOR_B = "#ecc974";
const INK = "#e6eefb";
const MUTED = "#9db3d1";
const FONT = `"Cairo", "Rubik", system-ui, sans-serif`;

function loadImage(src: string, timeoutMs = 7000): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    // Wikimedia answers with CORS headers, which keeps the canvas exportable.
    img.crossOrigin = "anonymous";
    img.referrerPolicy = "no-referrer";
    let timer = 0;
    const finish = (value: HTMLImageElement | null) => {
      window.clearTimeout(timer);
      resolve(value);
    };
    timer = window.setTimeout(() => finish(null), timeoutMs);
    img.onload = () => finish(img);
    img.onerror = () => finish(null);
    img.src = src;
  });
}

function setFont(ctx: CanvasRenderingContext2D, weight: number, size: number) {
  ctx.font = `${weight} ${size}px ${FONT}`;
}

/** Shrinks the font until the text fits; cuts it with "…" only as a last resort. */
function fitText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  size: number,
  min: number,
  weight = 700,
) {
  let current = size;
  setFont(ctx, weight, current);
  while (ctx.measureText(text).width > maxWidth && current > min) {
    current -= 2;
    setFont(ctx, weight, current);
  }
  let out = text;
  while (ctx.measureText(out).width > maxWidth && out.length > 2) out = out.slice(0, -1);
  return out === text ? text : `${out.trimEnd()}…`;
}

function wrap(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number,
): string[] {
  const words = text.split(/\s+/);
  const lines: string[] = [];
  let line = "";
  for (const word of words) {
    const next = line ? `${line} ${word}` : word;
    if (ctx.measureText(next).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = next;
    }
  }
  if (line) lines.push(line);
  return lines.slice(0, maxLines);
}

function initialsOf(name: string): string {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0] ?? "")
    .join("")
    .toUpperCase();
}

function roundRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function drawPortrait(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement | null,
  side: ShareCardSide,
  cx: number,
  cy: number,
  r: number,
  color: string,
) {
  ctx.save();
  ctx.shadowColor = color;
  ctx.shadowBlur = 44;
  ctx.beginPath();
  ctx.arc(cx, cy, r + 9, 0, Math.PI * 2);
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (img && img.width > 0 && img.height > 0) {
    const scale = Math.max((2 * r) / img.width, (2 * r) / img.height);
    const w = img.width * scale;
    const h = img.height * scale;
    ctx.drawImage(img, cx - w / 2, cy - r, w, h);
  } else {
    const g = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    g.addColorStop(0, "#1d3a66");
    g.addColorStop(1, "#102447");
    ctx.fillStyle = g;
    ctx.fillRect(cx - r, cy - r, 2 * r, 2 * r);
    ctx.fillStyle = INK;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    setFont(ctx, 700, 84);
    ctx.fillText(initialsOf(side.name), cx, cy);
  }
  ctx.restore();

  // glass edge
  ctx.save();
  ctx.beginPath();
  ctx.arc(cx, cy, r - 1.5, 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.restore();
}

/** Draws the card and returns it as a PNG, or null when the browser cannot export the canvas. */
export async function renderShareCard(input: ShareCardInput): Promise<Blob | null> {
  if (typeof document === "undefined") return null;
  try {
    await document.fonts?.load(`700 40px Cairo`, "ابجد");
  } catch {
    /* the fallback font is fine */
  }
  const [imgA, imgB] = await Promise.all([
    input.a.image ? loadImage(input.a.image) : Promise.resolve(null),
    input.b.image ? loadImage(input.b.image) : Promise.resolve(null),
  ]);

  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d");
  if (!ctx) return null;
  ctx.direction = "rtl";

  // ----- background -----
  const bg = ctx.createLinearGradient(0, 0, 0, H);
  bg.addColorStop(0, "#09142b");
  bg.addColorStop(1, "#0d2549");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  for (const [x, color] of [
    [W * 0.76, COLOR_A],
    [W * 0.24, COLOR_B],
  ] as const) {
    const glow = ctx.createRadialGradient(x, 370, 0, x, 370, 430);
    glow.addColorStop(0, `${color}38`);
    glow.addColorStop(1, `${color}00`);
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, W, 900);
  }
  roundRect(ctx, 28, 28, W - 56, H - 56, 44);
  ctx.strokeStyle = "rgba(255,255,255,0.14)";
  ctx.lineWidth = 2;
  ctx.stroke();

  // ----- header -----
  ctx.textAlign = "center";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = MUTED;
  setFont(ctx, 700, 30);
  if ("letterSpacing" in ctx)
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "9px";
  ctx.direction = "ltr";
  ctx.fillText("FOOTBALL BUBBLES", W / 2, 108);
  if ("letterSpacing" in ctx)
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "0px";
  ctx.direction = "rtl";
  ctx.fillStyle = "#ffffff";
  setFont(ctx, 700, 66);
  ctx.fillText("من الأقوى؟", W / 2, 186);

  // ----- the two players: first on the right, second on the left -----
  const portraitY = 392;
  const radius = 140;
  const xA = W * 0.745;
  const xB = W * 0.255;
  drawPortrait(ctx, imgA, input.a, xA, portraitY, radius, COLOR_A);
  drawPortrait(ctx, imgB, input.b, xB, portraitY, radius, COLOR_B);

  // VS medallion
  ctx.save();
  const vs = ctx.createRadialGradient(W / 2 - 14, portraitY - 16, 4, W / 2, portraitY, 58);
  vs.addColorStop(0, "rgba(255,255,255,0.4)");
  vs.addColorStop(1, "rgba(18,40,78,0.92)");
  ctx.beginPath();
  ctx.arc(W / 2, portraitY, 56, 0, Math.PI * 2);
  ctx.fillStyle = vs;
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.4)";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.direction = "ltr";
  ctx.textBaseline = "middle";
  setFont(ctx, 700, 38);
  ctx.fillText("VS", W / 2, portraitY + 2);
  ctx.restore();

  ctx.textBaseline = "alphabetic";
  ctx.textAlign = "center";
  ctx.direction = "rtl";
  for (const [side, x, color] of [
    [input.a, xA, COLOR_A],
    [input.b, xB, COLOR_B],
  ] as const) {
    ctx.fillStyle = "#ffffff";
    ctx.fillText(fitText(ctx, side.name, 450, 48, 28), x, 612);
    ctx.fillStyle = color;
    ctx.fillText(side.club ? fitText(ctx, side.club, 450, 30, 22, 600) : "", x, 658);
    ctx.fillStyle = MUTED;
    ctx.fillText(side.detail ? fitText(ctx, side.detail, 450, 26, 20, 400) : "", x, 698);
  }

  // ----- numbers -----
  const rows = input.rows.slice(0, 5);
  const top = 760;
  const rowH = 88;
  const half = 310;
  rows.forEach((row, i) => {
    const y = top + i * rowH;
    ctx.textAlign = "center";
    ctx.fillStyle = "#d3e0f4";
    ctx.direction = "rtl";
    ctx.fillText(fitText(ctx, row.label, 760, 27, 20, 600), W / 2, y + 22);

    const barY = y + 40;
    const barH = 22;
    for (const [x0, ratio, color, flip] of [
      [W / 2 - 4 - half, row.ratioB, COLOR_B, true],
      [W / 2 + 4, row.ratioA, COLOR_A, false],
    ] as const) {
      ctx.fillStyle = "rgba(255,255,255,0.1)";
      roundRect(ctx, x0, barY, half, barH, 11);
      ctx.fill();
      const w = Math.max(ratio * half, ratio > 0 ? 8 : 0);
      if (w > 0) {
        const fx = flip ? x0 + half - w : x0;
        const g = ctx.createLinearGradient(fx, 0, fx + w, 0);
        g.addColorStop(0, flip ? color : `${color}66`);
        g.addColorStop(1, flip ? `${color}66` : color);
        ctx.fillStyle = g;
        roundRect(ctx, fx, barY, w, barH, 11);
        ctx.fill();
      }
    }

    ctx.direction = "ltr";
    ctx.textBaseline = "middle";
    setFont(ctx, 700, 42);
    ctx.textAlign = "left";
    ctx.fillStyle = row.leader === "b" ? COLOR_B : INK;
    ctx.fillText(row.b, 62, barY + barH / 2 + 2);
    ctx.textAlign = "right";
    ctx.fillStyle = row.leader === "a" ? COLOR_A : INK;
    ctx.fillText(row.a, W - 62, barY + barH / 2 + 2);
    ctx.textBaseline = "alphabetic";
    ctx.direction = "rtl";
  });

  // ----- footer -----
  ctx.textAlign = "center";
  ctx.fillStyle = MUTED;
  setFont(ctx, 400, 22);
  wrap(ctx, input.note, 900, 2).forEach((line, i) => ctx.fillText(line, W / 2, 1228 + i * 30));
  ctx.fillStyle = INK;
  ctx.direction = "ltr";
  setFont(ctx, 600, 26);
  if ("letterSpacing" in ctx)
    (ctx as CanvasRenderingContext2D & { letterSpacing: string }).letterSpacing = "2px";
  ctx.fillText(input.site, W / 2, 1300);

  try {
    return await new Promise<Blob | null>((resolve) =>
      canvas.toBlob((blob) => resolve(blob), "image/png"),
    );
  } catch {
    return null;
  }
}

export interface ShareMessage {
  title: string;
  text: string;
  url: string;
}

/** Native share sheet with the image when the phone supports it; otherwise text, a download, or a copied link. */
export async function shareComparisonBlob(
  blob: Blob | null,
  message: ShareMessage,
): Promise<ShareOutcome> {
  if (typeof navigator === "undefined" || typeof window === "undefined") return "unsupported";
  const full = `${message.text}\n${message.url}`;
  try {
    if (blob) {
      const file = new File([blob], "football-bubbles-compare.png", { type: "image/png" });
      if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
        await navigator.share({ files: [file], title: message.title, text: full });
        return "shared";
      }
    }
    if (typeof navigator.share === "function") {
      await navigator.share({ title: message.title, text: message.text, url: message.url });
      return "shared";
    }
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") return "cancelled";
  }
  if (blob) {
    const href = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = href;
    link.download = "football-bubbles-compare.png";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(href), 10_000);
    return "downloaded";
  }
  try {
    await navigator.clipboard.writeText(full);
    return "copied";
  } catch {
    return "unsupported";
  }
}
