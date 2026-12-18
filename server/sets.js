'use strict';
// Eigene Fragen-Sets: eine Ablage für alle Shows (alle Show-Codes), als JSON-Datei neben den Spielständen.
const { createStore } = require('./store');
const { memSets } = require('./game');

function createSetLib(file) {
  const store = createStore(file);
  const saved = store.load();
  const lib = memSets(Array.isArray(saved) ? saved.filter(x => x && x.id && x.name && Array.isArray(x.games)) : []);
  return {
    list: lib.list,
    put(x) { lib.put(x); store.save(lib.list()); },
    del(id) { lib.del(id); store.save(lib.list()); },
    flush: store.flush
  };
}

module.exports = { createSetLib };
