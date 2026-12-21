/** Contrast audit of chat colour pairs across dark/light x all/blinkit/zepto/zomato. Run: npx tsx scripts/contrast-check.ts */
import { getThemeColors, ThemeMode, PlatformTheme } from '../../mobile/src/theme/colors';

const lum = (hex: string) => {
  const h = hex.replace('#', '');
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a: string, b: string) => {
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const mix = (fg: string, bg: string, a: number) => {
  const f = fg.replace('#', ''), g = bg.replace('#', '');
  return '#' + [0, 2, 4].map((i) => Math.round(parseInt(f.slice(i, i + 2), 16) * a + parseInt(g.slice(i, i + 2), 16) * (1 - a)).toString(16).padStart(2, '0')).join('');
};
/** Composite an rgba() token over a hex background. */
const over = (rgba: string, bg: string) => {
  const m = rgba.match(/rgba?\(([^)]+)\)/);
  if (!m) return rgba;
  const [r, g, b, a = '1'] = m[1].split(',').map((x) => x.trim());
  const hex = '#' + [r, g, b].map((x) => Number(x).toString(16).padStart(2, '0')).join('');
  return mix(hex, bg, Number(a));
};
let bad = 0;
const row = (label: string, r: number, min: number) => {
  const ok = r >= min;
  if (!ok) bad++;
  return `${ok ? 'ok  ' : 'LOW '}${label} ${r.toFixed(2)} (>=${min})`;
};
const bgs = new Set<string>();
for (const mode of ['dark', 'light'] as ThemeMode[]) {
  for (const p of ['all', 'blinkit', 'zepto', 'zomato'] as PlatformTheme[]) {
    const c = getThemeColors(mode, p);
    if (mode === 'light') bgs.add(c.background + c.surface + c.surfaceBorder + c.textPrimary);
    console.log(`\n${mode}/${p}`);
    console.log(' ', row('own text on bubbleOwn', ratio(c.buttonText, c.bubbleOwn), 4.5));
    console.log(' ', row('partner text on surface', ratio(c.textPrimary, c.surface), 4.5));
    console.log(' ', row('muted text on background', ratio(c.textMuted, c.background), 4.5));
    console.log(' ', row('accentText on surface', ratio(c.accentText, c.surface), 4.5));
    console.log(' ', row('read tick on bubble', ratio(c.tickRead, c.bubbleOwn), 3));
    console.log(' ', row('sent/delivered tick on bubble', ratio(mix(c.buttonText, c.bubbleOwn, 0.8), c.bubbleOwn), 3));
    console.log(' ', row('read tick on card', ratio(c.tickReadCard, c.surface), 3));
    console.log(' ', row('grey tick on card', ratio(c.textMuted, c.surface), 3));
    console.log(' ', row('online green on background', ratio(c.online, c.background), 3));
    // order flow (cards, tiles, chips, buttons)
    const tile = over(c.sageSurface, c.surface);
    console.log(' ', row('order: textPrimary on selected tile (sageSurface over surface)', ratio(c.textPrimary, tile), 4.5));
    console.log(' ', row('order: textSecondary on selected tile', ratio(c.textSecondary, tile), 4.5));
    console.log(' ', row('order: accentText on card (chips, expand links)', ratio(c.accentText, c.surface), 4.5));
    console.log(' ', row('order: buttonText on bubbleOwn (solid button, avatar, step tick)', ratio(c.buttonText, c.bubbleOwn), 4.5));
    console.log(' ', row('order: online green text on card (guaranteed chip)', ratio(c.online, c.surface), 4.5));
    console.log(' ', row('order: online green icon on selected tile', ratio(c.online, tile), 3));
    console.log(' ', row('order: amber (status.pending) icon on card', ratio(c.status.pending, c.surface), 3));
    console.log(' ', row('order: declined red text on card', ratio(c.status.declined, c.surface), 4.5));
    console.log(' ', row('order: textSecondary on card', ratio(c.textSecondary, c.surface), 4.5));
    console.log(' ', row('order: textMuted on card', ratio(c.textMuted, c.surface), 4.5));
    console.log(' ', row('order: online green text on the sage tint (bar, protected row)', ratio(c.online, tile), 3));
    // profile: rating bars, stars, badges, tags
    console.log(' ', row('profile: star-bar fill (accentText) on its track (surfaceLight)', ratio(c.accentText, c.surfaceLight), 3));
    console.log(' ', row('profile: badge icon (accentText) on the sage tint', ratio(c.accentText, tile), 3));
    console.log(' ', row('profile: textPrimary on tag / badge pill (sage tint)', ratio(c.textPrimary, tile), 4.5));
    console.log(' ', row('profile: textMuted on card (counts, dates)', ratio(c.textMuted, c.surface), 4.5));
  }
}
console.log(`\nlight-mode neutral backgrounds identical across platforms: ${bgs.size === 1}`);
console.log(bad ? `${bad} pairs below target` : 'all pairs pass');
