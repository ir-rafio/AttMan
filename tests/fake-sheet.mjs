import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
export const KEY = 'test-admin-key-0123456789';
export const tok = (n) => `test-token-${String(n).padStart(8, '0')}`;

const SAMPLE = {
  course: [
    ['ID', 'Name', 'Description'],
    ['CSE101', 'Introduction to Programming', 'Example course'],
    ['MAT110', 'Calculus I', 'Example course'],
  ],
  student: [
    ['ID', 'Name'],
    ['001234001', 'Example'],
    ['001234002', 'Sample'],
    ['001234003', 'Placeholder'],
    ['210045004', 'Testcase'],
  ],
  enrollment: [
    ['Student ID', 'Course ID'],
    ['001234001', 'CSE101'],
    ['001234002', 'CSE101'],
    ['001234003', 'CSE101'],
    ['001234001', 'MAT110'],
    ['210045004', 'MAT110'],
  ],
  class: [
    ['ID', 'Name', 'Course ID', 'Date'],
    ['CSE101-01', 'Variables and types', 'CSE101', '2026-12-20'],
    ['CSE101-02', 'Conditions', 'CSE101', '2026-12-22'],
    ['CSE101-03', 'Loops', 'CSE101', '2026-12-27'],
    ['CSE101-04', 'Functions', 'CSE101', '2027-01-03'],
    ['MAT110-01', 'Limits', 'MAT110', '2026-12-21'],
  ],
  attendance: [
    ['Token', 'Class ID', 'Type', 'Expires At', 'Student ID', 'Claimed At'],
  ],
};

export function setup({ now = '2026-12-22T10:00:00Z', key = KEY } = {}) {
  const sheets = structuredClone(SAMPLE);
  const clock = { now };
  const lock = { held: false, free: true };
  const makeSheet = (name) => {
    const rows = sheets[name];
    const range = (r, c, h, w) => ({
      getValues: () => rows.slice(r - 1, r - 1 + h).map((x) => x.slice(c - 1, c - 1 + w)),
      getDisplayValues() { return this.getValues().map((x) => x.map(String)); },
      setNumberFormat() { return this; },
      setValues(values) {
        assert.ok(lock.held, 'the Sheet must only be written while locked');
        values.forEach((row, i) => {
          rows[r - 1 + i] ??= Array((rows[0] ?? row).length).fill('');
          row.forEach((value, j) => { rows[r - 1 + i][c - 1 + j] = value; });
        });
        return this;
      },
    });
    return {
      getDataRange: () => range(1, 1, rows.length, rows[0].length),
      getRange: range,
      getLastRow: () => rows.length,
      getLastColumn: () => rows[0].length,
      getMaxRows: () => 1000,
      getMaxColumns: () => 26,
      setFrozenRows() {},
      insertRowsAfter() {},
      deleteRows(first, count) {
        assert.ok(lock.held, 'rows must only be deleted while locked');
        assert.ok(first > 1 && first + count - 1 <= rows.length);
        rows.splice(first - 1, count);
      },
      getName: () => name,
    };
  };
  class FakeDate extends Date {
    constructor(...args) { super(...(args.length ? args : [clock.now])); }
  }
  const context = vm.createContext({
    Date: FakeDate,
    console: { error() {}, log() {} },
    SpreadsheetApp: {
      flush() { assert.ok(lock.held, 'flush must happen before the lock is released'); },
      getActiveSpreadsheet: () => ({
        getSheetByName: (name) => (sheets[name] ? makeSheet(name) : null),
        getSpreadsheetTimeZone: () => 'UTC',
        getSheets: () => Object.keys(sheets).map(makeSheet),
        insertSheet: (name) => { sheets[name] = []; return makeSheet(name); },
        deleteSheet: (sheet) => { delete sheets[sheet.getName()]; },
      }),
    },
    Utilities: {
      formatDate: (date, zone, pattern) =>
        date.toISOString().replace('T', ' ').slice(0, pattern.length),
    },
    PropertiesService: { getScriptProperties: () => ({ getProperty: () => key }) },
    LockService: {
      getScriptLock: () => ({
        tryLock() {
          lock.beforeLock?.();
          lock.held = lock.free;
          return lock.free;
        },
        releaseLock() { lock.held = false; },
      }),
    },
    ContentService: {
      MimeType: { JSON: 'json' },
      createTextOutput: (text) => ({ setMimeType: () => text }),
    },
  });
  vm.runInContext(read('apps-script/Code.gs'), context);
  const post = (contents) => JSON.parse(context.doPost({ postData: { contents } }));
  const call = (action, params) => post(JSON.stringify({ ...params, action }));
  const admin = (action, params) => call(action, { ...params, adminKey: KEY });
  const data = (reply) => { assert.ok(reply.ok, JSON.stringify(reply)); return reply.data; };
  const fails = (reply, code) => assert.equal(reply.error?.code, code, JSON.stringify(reply));
  const add = (classId, type, tokens, expiresAt) =>
    data(admin('addTokens', { classId, type, tokens, expiresAt }));
  return { setupSheet: context.setupSheet, sheets, clock, lock, post, call, admin, data, fails, add };
}
