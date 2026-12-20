'use strict';

// セクション付き INI のロスレス読み書き。変更した行以外はバイト単位で温存する。
// BOM が UTF-16LE なら utf16le、それ以外は latin1（1バイト=1文字）で扱うため、
// 既存の UTF-8 / ANSI の内容は変化しない。書き込む値は呼び出し側で ASCII に限定する。
const fs = require('fs');
const path = require('path');

function parse(buf) {
  let encoding = 'latin1';
  let bom = Buffer.alloc(0);
  if (buf[0] === 0xff && buf[1] === 0xfe) {
    encoding = 'utf16le';
    bom = buf.subarray(0, 2);
  } else if (buf[0] === 0xef && buf[1] === 0xbb && buf[2] === 0xbf) {
    bom = buf.subarray(0, 3);
  }
  const text = buf.subarray(bom.length).toString(encoding);
  return {
    encoding,
    bom,
    eol: text.includes('\r\n') || !text.includes('\n') ? '\r\n' : '\n',
    lines: text.split(/(?<=\n)/).filter((l) => l !== ''),
  };
}

function load(file) {
  let buf = Buffer.alloc(0);
  try {
    buf = fs.readFileSync(file);
  } catch (e) {
    if (e.code !== 'ENOENT') throw e;
  }
  return parse(buf);
}

const serialize = (doc) => Buffer.concat([doc.bom, Buffer.from(doc.lines.join(''), doc.encoding)]);

const sectionName = (line) => {
  const m = /^\s*\[(.+)\]\s*$/.exec(line);
  return m && m[1];
};

// section 内の key の行番号（UE は大文字小文字を区別しない）と、追記位置
function locate(doc, section, key) {
  let current = '';
  const hits = [];
  let insertAt = null;
  doc.lines.forEach((line, i) => {
    const name = sectionName(line);
    if (name !== null) current = name;
    if (current.toLowerCase() !== section.toLowerCase()) return;
    if (line.trim() !== '') insertAt = i + 1;
    const eq = line.indexOf('=');
    if (name === null && eq > 0 && line.slice(0, eq).trim().toLowerCase() === key.toLowerCase()) hits.push(i);
  });
  return { hits, insertAt };
}

// 戻り値: 値の文字列。キーが無ければ null。重複していれば undefined。
function get(doc, section, key) {
  const { hits } = locate(doc, section, key);
  if (hits.length === 0) return null;
  if (hits.length > 1) return undefined;
  const line = doc.lines[hits[0]];
  return line.slice(line.indexOf('=') + 1).replace(/\r?\n$/, '').trim();
}

function set(doc, section, key, value) {
  if (/[\r\n]/.test(value)) throw new Error('値に改行は使えません');
  const { hits, insertAt } = locate(doc, section, key);
  if (hits.length > 1) throw new Error(`[${section}] の ${key} が複数行あるため編集できません`);
  if (hits.length === 1) {
    const line = doc.lines[hits[0]];
    const end = /\r?\n$/.exec(line);
    doc.lines[hits[0]] = `${line.slice(0, line.indexOf('=') + 1)}${value}${end ? end[0] : ''}`;
    return;
  }
  const endWithEol = (i) => {
    if (i >= 0 && !doc.lines[i].endsWith('\n')) doc.lines[i] += doc.eol;
  };
  if (insertAt !== null) {
    endWithEol(insertAt - 1);
    doc.lines.splice(insertAt, 0, `${key}=${value}${doc.eol}`);
    return;
  }
  endWithEol(doc.lines.length - 1);
  if (doc.lines.length && doc.lines[doc.lines.length - 1].trim() !== '') doc.lines.push(doc.eol);
  doc.lines.push(`[${section}]${doc.eol}`, `${key}=${value}${doc.eol}`);
}

// 一時ファイルに書いてから rename する
function writeAtomic(file, buf) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const tmp = `${file}.webui_tmp_${process.pid}`;
  fs.writeFileSync(tmp, buf);
  try {
    fs.renameSync(tmp, file);
  } catch (e) {
    fs.rmSync(tmp, { force: true });
    throw e;
  }
}

module.exports = { parse, load, serialize, get, set, writeAtomic };
