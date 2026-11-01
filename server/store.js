'use strict';
// Speichert den Spielstand als JSON, damit ein Neustart des Servers die Show nicht verliert.
const fs = require('fs');
const path = require('path');

function createStore(file) {
  let timer = null, pending = null;
  const dir = path.dirname(file);
  function load() {
    try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return null; }
  }
  function flush() {
    if (!pending) return;
    const data = JSON.stringify(pending);
    pending = null; timer = null;
    try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(file + '.tmp', data); fs.renameSync(file + '.tmp', file); }
    catch (e) { console.error('Spielstand konnte nicht gespeichert werden:', e.message); }
  }
  function save(state) { pending = state; if (!timer) timer = setTimeout(flush, 300); }
  return { load, save, flush };
}

module.exports = { createStore };
