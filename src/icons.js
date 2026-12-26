const symbols = {
  export: '<path d="M12 2v13m-5-5 5 5 5-5M4 15v5a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-5"/>',
  console:
    '<rect x="3" y="3" width="7" height="9" rx="2"/><rect x="14" y="3" width="7" height="5" rx="2"/><rect x="3" y="16" width="7" height="5" rx="2"/><rect x="14" y="12" width="7" height="9" rx="2"/>',
  wave: '<path d="M2 12h4l3-9 5 18 3-9h5"/>',
  map: '<rect x="5" y="5" width="14" height="14" rx="3"/><path d="M9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3"/><rect x="9" y="9" width="6" height="6" rx="1"/>',
  device:
    '<rect x="3" y="3" width="18" height="13" rx="3"/><path d="M8 21h8m-4-5v5M7 8h.1m3 0h.1M7 12h10"/>',
  moon: '<path d="M21 13A9 9 0 1 1 11 3a7 7 0 0 0 10 10Z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/>',
  down: '<path d="m6 9 6 6 6-6"/>',
  right: '<path d="m9 6 6 6-6 6"/>',
  expand:
    '<path d="M4 9V5a1 1 0 0 1 1-1h4m6 0h4a1 1 0 0 1 1 1v4M4 15v4a1 1 0 0 0 1 1h4m6 0h4a1 1 0 0 0 1-1v-4"/>',
  reset: '<path d="M3 5v6h6m-6 0a9 9 0 1 1 2 7"/>',
  close: '<path d="m6 6 12 12M6 18 18 6"/>',
  stop: '<rect fill="currentColor" x="5" y="5" width="14" height="14" rx="3"/>',
  plus: '<path d="M5 12h14M12 5v14"/>',
  minus: '<path d="M5 12h14"/>',
  tune: '<path d="M3 7h4m5 0h9M3 17h9m5 0h4"/><circle cx="9.5" cy="7" r="2.5"/><circle cx="14.5" cy="17" r="2.5"/>',
  stick:
    '<path d="M12 9v6m-4-3-5 3v4l9 3 9-3v-4l-5-3M3 15l9 3 9-3"/><circle cx="12" cy="5.5" r="3.5"/>',
  check: '<path d="m4 12 5 5L20 6"/>',
  play: '<path fill="currentColor" d="M6 4v16l14-8Z"/>',
  pause: '<path stroke-width="4" d="M8 5v14m8-14v14"/>',
  wifi: '<path d="M2 9a16 16 0 0 1 20 0M5.5 13a10 10 0 0 1 13 0M9 17a5 5 0 0 1 6 0M12 20h.1"/>',
  ble: '<path d="m5 7 13 10-6 5V2l6 5L5 17"/>',
  cube: '<path d="m12 2 9 5v10l-9 5-9-5V7Zm9 5-9 5-9-5m9 5v10"/>',
  cross:
    '<circle cx="12" cy="12" r="7.5"/><circle cx="12" cy="12" r="2.5"/><path d="M2 12h3m14 0h3M12 2v3m0 14v3"/>',
  orbit: '<path d="M5 9c-7 4-2 8 7 8s14-4 7-8M8 5l-3 4 5 1"/><circle cx="12" cy="10" r="2"/>',
  lock: '<rect x="5" y="10" width="14" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3m-4 5v2"/>',
  copy: '<rect x="8" y="8" width="13" height="13" rx="2"/><path d="M4 15a2 2 0 0 1-1-2V5a2 2 0 0 1 2-2h8a2 2 0 0 1 2 1"/>',
}
export const icon = (id, size = 20) =>
  '<svg aria-hidden="true" width="' +
  size +
  '" height="' +
  size +
  '" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round">' +
  symbols[id] +
  '</svg>'
export const logo =
  '<svg width="31" height="33" viewBox="0 0 32 34" aria-hidden="true"><path fill="#1769fc" d="M3 9 16 1l13 7.6v15L16 31v-8l6-3.5v-7L16 9l-6 3.5v16L3 24z"/><path fill="#65beff" d="m3 9 13-8 13 7.6-7 3.9L16 9l-6 3.5z"/><path fill="#094ec4" d="m3 9 7 3.5v16l-7-4.5z"/><path fill="#2f8cff" d="m12 14 4-2.3 4 2.3v4.3l-4 2.3-4-2.3z"/></svg>'
