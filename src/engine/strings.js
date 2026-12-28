/**
 * strings.js — 文字列の空白と正規表現（台帳 XR-069）
 *
 * JS の trim・\s は、NBSP（U+00A0）・BOM も空白に数え、本物の Java とは範囲が違う。Java には空白の決め方が 3 つある：
 *
 * | 使うところ | 空白に数えるもの |
 * |---|---|
 * | Character.isWhitespace・strip・isBlank・Scanner の区切り・テキストブロック | isJavaWhitespace（全角の空白 U+3000 なども。NBSP の仲間は数えない） |
 * | trim・Double.parseDouble | U+0020 以下の文字 |
 * | 正規表現の \s | ASCII の 6 文字（空白・タブ・改行・垂直タブ・改ページ・復帰） |
 */

/** Character.isWhitespace：Unicode の空白（Zs・Zl・Zp）から、改行しない空白（U+00A0・U+2007・U+202F）を除き、制御文字の区切りを足したもの */
const WS = '\\t-\\r\\x1c-\\x20\\u1680\\u2000-\\u2006\\u2008-\\u200a\\u2028\\u2029\\u205f\\u3000';
const WS_CHAR = new RegExp(`^[${WS}]$`);
const LEADING = new RegExp(`^[${WS}]+`);
const TRAILING = new RegExp(`[${WS}]+$`);

/** Character.isWhitespace(c)（c は 1 文字の文字列） */
export const isJavaWhitespace = (c) => WS_CHAR.test(c);
export const stripLeading = (s) => s.replace(LEADING, '');
export const stripTrailing = (s) => s.replace(TRAILING, '');
export const strip = (s) => stripTrailing(stripLeading(s));
export const isBlank = (s) => stripLeading(s) === '';
/** String.trim()：U+0020 以下の文字を両端から除く */
export const trim = (s) => s.replace(/^[\0-\x20]+/, '').replace(/[\0-\x20]+$/, '');

/** Java の正規表現で、JS と意味が違う（か、JS にない）文字の種類 → JS の [ ] の中身。どれも ASCII だけ（\h・\v を除く） */
const CLASSES = {
  s: ' \\t-\\r', h: ' \\t\\xa0\\u1680\\u180e\\u2000-\\u200a\\u202f\\u205f\\u3000', v: '\\n-\\r\\x85\\u2028\\u2029',
};
const NOT_SPACE = '\\0-\\x08\\x0e-\\x1f!-\\uffff';
const POSIX = {
  Lower: 'a-z', Upper: 'A-Z', Alpha: 'a-zA-Z', Digit: '0-9', Alnum: 'a-zA-Z0-9', Punct: '!-\\/:-@\\[-`{-~', Space: ' \\t-\\r', Blank: ' \\t',
};

/**
 * Java の正規表現を JS の RegExp にする。JS と同じ書き方はそのまま渡し、違うものだけを置き換える。
 * まだ置き換えられない書き方（\p{IsHan}・\G・[a-z&&[^b]] など）なら null（呼ぶ側が「まだ対応していない」にする）
 * @param {string} src
 * @returns {RegExp|null}
 */
export function javaRegExp(src) {
  let flags = 'g';
  let out = '';
  let i = 0;
  if (src.startsWith('(?i)')) { flags += 'i'; i = 4; }
  let inClass = false;
  while (i < src.length) {
    const c = src[i];
    if (c !== '\\') {
      if (c === '[') { if (inClass) return null; inClass = true; }   // [a[b]] の入れ子は、JS では別の意味
      else if (c === ']') inClass = false;
      else if (inClass && src.startsWith('&&', i)) return null;
      out += c;
      i++;
      continue;
    }
    const e = src[i + 1];
    i += 2;
    if (e === 'Q') {
      const end = src.indexOf('\\E', i);
      out += src.slice(i, end < 0 ? src.length : end).replace(/[\\^$.*+?()[\]{}|/-]/g, '\\$&');
      i = end < 0 ? src.length : end + 2;
    } else if (CLASSES[e]) out += inClass ? CLASSES[e] : `[${CLASSES[e]}]`;
    else if (e === 'S') out += inClass ? NOT_SPACE : `[${NOT_SPACE}]`;
    else if (e === 'R' && !inClass) out += '(?:\\r\\n|[\\n-\\r\\x85\\u2028\\u2029])';
    else if (e === 'p') {
      const m = src.slice(i).match(/^\{(\w+)\}/);
      if (!m || !POSIX[m[1]]) return null;
      out += inClass ? POSIX[m[1]] : `[${POSIX[m[1]]}]`;
      i += m[0].length;
    } else if (e === undefined || /[PAZzGXNHVEae]/.test(e)) return null;
    else out += `\\${e}`;
  }
  try { return new RegExp(out, flags); } catch { return null; }
}

/**
 * String.split(正規表現, 上限) の本体（java.util.regex.Pattern.split と同じ手順）。
 * 終わりの空の文字列は、上限が 0（省いたとき）ならすべて捨てる（",,".split(",") は長さ 0）。1 回も当てはまらなければ元の文字列だけ（"".split(",") は長さ 1）
 */
export function splitJava(s, re, limit = 0) {
  const out = [];
  let index = 0;
  for (const m of s.matchAll(re)) {
    const end = m.index + m[0].length;
    if (limit <= 0 || out.length < limit - 1) {
      if (index === 0 && end === 0) continue;   // 先頭の幅 0 の一致では、空の文字列を作らない
      out.push(s.slice(index, m.index));
      index = end;
    } else {
      out.push(s.slice(index));
      return out;
    }
  }
  if (index === 0) return [s];
  out.push(s.slice(index));
  if (limit === 0) while (out.length && out.at(-1) === '') out.pop();
  return out;
}
