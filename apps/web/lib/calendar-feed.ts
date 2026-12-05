import crypto from 'crypto';

/**
 * 夢→カレンダーの「購読用ICSフィード」トークン。
 * userId を AUTH_SECRET(またはMCP_TOKEN_SECRET) でHMAC署名するだけなので、
 * DB保存＝スキーマ変更＝マイグレーションが不要。
 *
 * MCPトークン(dmcp_)とは別の名前空間(dcal_／署名payloadにcal:接頭辞)にして、
 * 片方のトークンをもう片方に流用できないようにする（権限分離）。
 *
 * 形式: dcal_<base64url(userId)>.<base64url(hmac-sha256("cal:"+payload))>
 */
const PREFIX = 'dcal_';

function getSecret(): string | null {
  return process.env.MCP_TOKEN_SECRET || process.env.AUTH_SECRET || null;
}

function sign(payload: string, key: string): string {
  return crypto.createHmac('sha256', key).update(`cal:${payload}`).digest('base64url');
}

export function isCalendarFeedConfigured(): boolean {
  return getSecret() !== null;
}

export function createCalendarToken(userId: string): string | null {
  const key = getSecret();
  if (!key) return null;
  const payload = Buffer.from(userId, 'utf8').toString('base64url');
  return `${PREFIX}${payload}.${sign(payload, key)}`;
}

/** トークンを検証して userId を返す。無効なら null。 */
export function verifyCalendarToken(token: string | null | undefined): string | null {
  if (!token) return null;
  const key = getSecret();
  if (!key) return null;

  let t = token.trim();
  if (!t.startsWith(PREFIX)) return null;
  t = t.slice(PREFIX.length);

  const dot = t.indexOf('.');
  if (dot === -1) return null;
  const payload = t.slice(0, dot);
  const sig = t.slice(dot + 1);

  const expected = sign(payload, key);
  const a = Buffer.from(sig);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;

  try {
    return Buffer.from(payload, 'base64url').toString('utf8');
  } catch {
    return null;
  }
}

// ---- ICS 生成 ----

export interface IcsDream {
  id: string;
  title: string;
  date: Date;
  moodLabel?: string | null;
  dreamerName?: string | null;
}

function esc(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\r?\n/g, '\\n');
}

/** RFC5545 の 75オクテット行折り返し（UTF-8バイト長で判定、継続行は先頭に空白）。 */
function foldLine(line: string): string {
  const out: string[] = [];
  let cur = '';
  let curBytes = 0;
  for (const ch of line) {
    const b = Buffer.byteLength(ch, 'utf8');
    const limit = out.length === 0 ? 75 : 74;
    if (curBytes + b > limit) {
      out.push(cur);
      cur = ch;
      curBytes = b;
    } else {
      cur += ch;
      curBytes += b;
    }
  }
  if (cur) out.push(cur);
  return out.join('\r\n ');
}

function ymdInJst(d: Date): string {
  const jst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
  const y = jst.getUTCFullYear();
  const m = String(jst.getUTCMonth() + 1).padStart(2, '0');
  const day = String(jst.getUTCDate()).padStart(2, '0');
  return `${y}${m}${day}`;
}

function nextYmdInJst(d: Date): string {
  return ymdInJst(new Date(d.getTime() + 24 * 60 * 60 * 1000));
}

function dtstampUtc(d: Date): string {
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

export interface BuildIcsOptions {
  calendarName: string;
  origin: string;
  dreams: IcsDream[];
}

/** 夢の一覧を「終日イベント」の購読用ICS(VCALENDAR)文字列にする。 */
export function buildDreamsIcs({ calendarName, origin, dreams }: BuildIcsOptions): string {
  const now = new Date();
  const lines: string[] = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//dream-analyzer//dream calendar//JP',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    foldLine(`X-WR-CALNAME:${esc(calendarName)}`),
    'X-PUBLISHED-TTL:PT3H',
  ];

  for (const d of dreams) {
    const descParts: string[] = [];
    if (d.dreamerName) descParts.push(`見た人: ${d.dreamerName}`);
    if (d.moodLabel) descParts.push(`気分: ${d.moodLabel}`);
    descParts.push(`アプリで見る: ${origin}/dreams/${d.id}`);

    lines.push('BEGIN:VEVENT');
    lines.push(`UID:dream-${d.id}@dream-analyzer`);
    lines.push(`DTSTAMP:${dtstampUtc(now)}`);
    lines.push(`DTSTART;VALUE=DATE:${ymdInJst(d.date)}`);
    lines.push(`DTEND;VALUE=DATE:${nextYmdInJst(d.date)}`);
    lines.push(foldLine(`SUMMARY:${esc(`🌙 ${d.title}`)}`));
    lines.push(foldLine(`DESCRIPTION:${esc(descParts.join('\n'))}`));
    lines.push(foldLine(`URL:${origin}/dreams/${d.id}`));
    lines.push('TRANSP:TRANSPARENT');
    lines.push('END:VEVENT');
  }

  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}
