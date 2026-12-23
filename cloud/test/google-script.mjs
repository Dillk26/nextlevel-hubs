// Runs a Google Apps Script file the way its Sheet would, with stand-ins for Sheets, Gmail and Drive.
import vm from 'node:vm';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

class Sheet {
  constructor(name, headers = []) { this.name = name; this.rows = [headers.slice()]; }
  getName() { return this.name; }
  getLastRow() { return this.rows.length; }
  getLastColumn() { return Math.max(...this.rows.map((r) => r.length)); }
  getRange(row, col, rows = 1, cols = 1) {
    const at = (r) => (this.rows[r - 1] ||= []);
    const range = {
      getSheet: () => this,
      getRow: () => row,
      getValues: () => Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => at(row + i)[col - 1 + j] ?? '')),
      getValue: () => at(row)[col - 1] ?? '',
      setValue: (v) => { at(row)[col - 1] = v; return range; },
      setValues: (all) => { all.forEach((r, i) => r.forEach((v, j) => { at(row + i)[col - 1 + j] = v; })); return range; },
      setFontWeight: () => range,
    };
    return range;
  }
  appendRow(row) { this.rows.push(row.slice()); }
  setFrozenRows() {}
  // The last row, by column name.
  last() { return Object.fromEntries(this.rows[0].map((h, i) => [h, this.rows.at(-1)[i] ?? ''])); }
}

// Apps Script waits for each web request, so this does too.
function fetchNow(url, o) {
  const headers = Object.entries({ ...o.headers, 'Content-Type': o.contentType }).flatMap(([k, v]) => ['-H', `${k}: ${v}`]);
  const out = execFileSync('curl', ['-sS', '-X', o.method.toUpperCase(), ...headers, '--data-binary', '@-', '-w', '\n%{http_code}', url], { input: o.payload, encoding: 'utf8' });
  const cut = out.lastIndexOf('\n');
  return { getResponseCode: () => Number(out.slice(cut + 1)), getContentText: () => out.slice(0, cut) };
}

export function loadScript(code, { properties, tab, headers, files }) {
  const sheets = [new Sheet(tab, headers)];
  const mails = [];
  const book = {
    getSheetByName: (n) => sheets.find((s) => s.name === n) || null,
    insertSheet: (n) => { const s = new Sheet(n); s.rows = []; sheets.push(s); return s; },
    getSheets: () => sheets,
  };
  const user = { getEmail: () => properties.REVIEW_EMAIL };
  const page = { setTitle: () => page };
  const script = vm.createContext({
    SpreadsheetApp: { getActiveSpreadsheet: () => book, flush() {} },
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k) => properties[k] ?? null }) },
    MailApp: { sendEmail: (a, subject, body) => mails.push(typeof a === 'object' ? a : { to: a, subject, body }), getRemainingDailyQuota: () => 90 },
    UrlFetchApp: { fetch: fetchNow },
    Utilities: { getUuid: () => crypto.randomUUID(), base64Encode: (b) => Buffer.from(b).toString('base64'), formatDate: () => '1223-0900' },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: (text) => ({ text, setMimeType() { return this; } }) },
    HtmlService: { createHtmlOutput: () => page },
    Session: { getActiveUser: () => user, getEffectiveUser: () => user },
    DriveApp: { getFileById: (id) => ({ getName: () => files[id].name, getBlob: () => ({ getContentType: () => files[id].type, getBytes: () => files[id].bytes }) }) },
    Logger: { log() {} },
  });
  vm.runInContext(code, script);
  return {
    mails,
    sheet: sheets[0],
    get: (parameter) => script.doGet({ parameter }).text,
    post: (contents) => script.doPost({ postData: { contents } }).text,
    // A tutor sends the form: Google adds the row, then runs the script.
    submit(answers) {
      const row = sheets[0].getLastRow() + 1;
      headers.forEach((h, i) => sheets[0].getRange(row, i + 1).setValue(answers[h] ?? ''));
      script.onFormSubmit({ range: sheets[0].getRange(row, 1), namedValues: Object.fromEntries(Object.entries(answers).map(([k, v]) => [k, [v]])) });
    },
  };
}
