'use strict';
// Raum-Code: jede Show läuft in ihrem eigenen Raum (?r=CODE), ohne Code im Raum "main" wie bisher.
// Gleiche Regel im Node-Server, im Cloudflare-Worker und im Browser (public/js/common.js).
const MAIN = 'main';
function roomCode(v) {
  const r = String(v || '').toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 24);
  return r || MAIN;
}
// Adresse mit Raum-Code; der Hauptraum behält die alten, kurzen Adressen
function roomPath(path, room) {
  return room && room !== MAIN ? path + (path.includes('?') ? '&' : '?') + 'r=' + room : path;
}
module.exports = { MAIN, roomCode, roomPath };
