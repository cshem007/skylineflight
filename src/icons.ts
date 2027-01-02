// One icon set for the menus: 24 px grid, 1.8 px round strokes, takes the colour of the text around it.
const P = {
  target: '<circle cx="12" cy="12" r="8.500"/><circle cx="12" cy="12" r="4"/><path d="M12 1.500v4M12 18.500v4M1.500 12h4M18.500 12h4"/>',
  runway: '<path d="M8 3.500L3.500 21M16 3.500L20.500 21M12 4v2.500M12 10v3M12 16.500v4"/>', form: '<path d="M12 3l2.700 7h-5.400zM5.500 13l2.700 7H2.800zM18.500 13l2.700 7h-5.400z"/>', friends: '<circle cx="8.500" cy="8" r="3.500"/><path d="M2 20c0-3.800 2.900-6 6.500-6s6.500 2.200 6.500 6"/><path d="M15.500 4.800a3.500 3.500 0 0 1 0 6.400M17.500 14.400c2.700.7 4.500 2.700 4.500 5.600"/>',
  tag: '<circle cx="7" cy="14.500" r="4"/><circle cx="17.500" cy="7" r="3"/><path d="M10.500 11.500l3.500-2.500M15 19.500a8 8 0 0 0 5.500-6M18.300 15l2.300-1.700 1.400 2.500"/>',
  check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>', day: '<rect x="3.500" y="5" width="17" height="15.500" rx="2.500"/><path d="M3.500 10h17M8 2.500v4M16 2.500v4M8.500 15l2.500 2.500 4.500-4.500"/>',
  chat: '<path d="M4 4.500h16a1.500 1.500 0 0 1 1.500 1.500v9.500A1.500 1.500 0 0 1 20 17h-8.500L6.500 21v-4H4a1.500 1.500 0 0 1-1.500-1.500V6A1.500 1.500 0 0 1 4 4.500z"/><path d="M7.500 10.800h.01M12 10.800h.01M16.500 10.800h.01"/>',
  guns: '<path d="M4 8.500V4h4.500M15.500 4H20v4.500M20 15.500V20h-4.500M8.500 20H4v-4.500"/><circle cx="12" cy="12" r="3"/><path d="M12 6.500v2.500M12 15v2.500M6.500 12H9M15 12h2.500"/>',
  missions: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><path d="M12 1.5v4M12 18.5v4M1.5 12h4M18.5 12h4"/>',
  race: '<path d="M5 22V3"/><path d="M5 4h14l-3 4.5 3 4.5H5"/><path d="M9.7 4v9M14.4 4v9M5 8.5h11"/>',
  plane: '<path d="M10.2 9.3V4.6a1.8 1.8 0 0 1 3.6 0v4.7l7.7 4.6v2.3l-7.7-2.2v4.3l2.2 1.6v1.6L12 20.4l-4 1.1v-1.6l2.2-1.6V14l-7.7 2.2v-2.3z"/>',
  options: '<path d="M3 7h9M18 7h3M3 17h3M12 17h9"/><circle cx="15" cy="7" r="2.6"/><circle cx="9" cy="17" r="2.6"/>',
  alert: '<path d="M12 3.500L22 20.500H2z"/><path d="M12 10v5M12 17.800h.01"/>', again: '<path d="M4.500 8.500A8.500 8.500 0 1 1 3.500 12"/><path d="M3.500 3.500v5h5"/>', drone: '<path d="M2.500 6.500h7M14.500 6.500h7M6 6.500v2l4 3M18 6.500v2l-4 3"/><circle cx="12" cy="14" r="4"/>', home: '<path d="M3.500 11.500L12 4l8.500 7.500M6 9.500V20h12V9.500"/>',
  phone: '<rect x="6.500" y="2" width="11" height="20" rx="2.500"/><path d="M12 7v7M9 11.200l3 3 3-3M10.500 18.500h3"/>',
  menu: '<path d="M4 7h16M4 12h16M4 17h16"/>', pin: '<path d="M12 21.5s7-6.2 7-11.6a7 7 0 0 0-14 0c0 5.4 7 11.6 7 11.6z"/><circle cx="12" cy="9.8" r="2.4"/>',
  book: '<path d="M12 6.2C10 4.700 7 4.200 3 4.500v14c4-.3 7 .2 9 1.700 2-1.500 5-2 9-1.700v-14c-4-.3-7 .2-9 1.700zM12 6.200v14"/>', log: '<path d="M6 2.500h12v19H6zM9.500 7.500h5M9.500 11.500h5M9.500 15.500h3"/>',
  pad: '<path d="M7.500 6.500h9a5.500 5.500 0 0 1 5.300 6.800l-.7 2.800a2.700 2.700 0 0 1-4.800 1L14.500 15h-5l-1.800 2.100a2.700 2.700 0 0 1-4.800-1l-.7-2.800a5.500 5.500 0 0 1 5.300-6.800z"/><path d="M8 9.300v3.400M6.300 11h3.400M15 11h.01M17.500 11h.01"/>',
  headset: '<path d="M4.500 7h15A1.500 1.500 0 0 1 21 8.500v7a1.500 1.500 0 0 1-1.500 1.500h-4.300L13.500 14.700a2 2 0 0 0-3 0L8.800 17H4.500A1.500 1.500 0 0 1 3 15.500v-7A1.500 1.500 0 0 1 4.500 7z"/>',
  gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.500v3M12 18.500v3M2.500 12h3M18.500 12h3M5.300 5.300l2.100 2.100M16.600 16.600l2.100 2.100M18.700 5.300l-2.100 2.100M7.400 16.600l-2.100 2.100"/><circle cx="12" cy="12" r="6.500"/>',
  full: '<path d="M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5"/>', close: '<path d="M6 6l12 12M18 6L6 18"/>', left: '<path d="M14.500 5.500L8 12l6.500 6.500"/>', right: '<path d="M9.500 5.500L16 12l-6.500 6.500"/>',
  gates: '<circle cx="14" cy="9.500" r="7.500"/><path d="M14 17v5M10.500 22h7"/><path d="M1.500 9.500H13M9.800 6.300L13 9.500l-3.200 3.200"/>', photo: '<path d="M3 7.500h4L8.700 5h6.600L17 7.500h4V19H3z"/><circle cx="12" cy="13" r="3.500"/>',
  los: '<path d="M2 12s3.600-6.500 10-6.500S22 12 22 12s-3.600 6.500-10 6.500S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>', last10: '<path d="M3 8h15v8H3zM21 11v2"/><path d="M6.300 10.800v2.400"/>',
  route: '<circle cx="5.500" cy="18.500" r="2.500"/><circle cx="18.500" cy="5.500" r="2.500"/><path d="M8 18.500h7.500a3.300 3.300 0 0 0 0-6.500h-7a3.300 3.300 0 0 1 0-6.500H16"/>', freestyle: '<path d="M19.500 8.500A8.500 8.500 0 1 0 20.500 12"/><path d="M20.500 3.500v5h-5"/><path d="M12 8.500v7M8.500 12h7"/>',
};
export type IconName = keyof typeof P;
export const icon = (n: string, size = 24) => `<svg class="ic" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${P[n as IconName] ?? ''}</svg>`;
/** The mark: a U that is also a flight: down, then up again. Same drawing as public/icon.svg, without the tile. */
export const mark = (size = 30) => `<svg class="mark" width="${size}" height="${size}" viewBox="2 2 60 60" aria-hidden="true"><path d="M10 14c1 21 6 37 17 37 12 0 16-15 21.500-28" fill="none" stroke="#ffb020" stroke-width="8.500" stroke-linecap="round"/><path d="M54.300 9.400L57.100 27.200 38.900 18.800z" fill="#ffb020" stroke="#ffb020" stroke-width="4" stroke-linejoin="round"/></svg>`;
