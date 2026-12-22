<template>
  <svg viewBox="0 0 500 500" fill="none" aria-hidden="true" focusable="false">
    <defs>
      <pattern id="ip-land" width="6" height="6" patternUnits="userSpaceOnUse">
        <rect x="1" y="1" width="4" height="4" fill="currentColor" />
      </pattern>
      <clipPath id="ip-horizon"><circle cx="250" cy="250" r="196" /></clipPath>
    </defs>
    <g stroke="currentColor">
      <circle cx="250" cy="250" r="218" stroke-dasharray="1 6.135" stroke-width="5" opacity=".55" />
      <path d="M250 17v30m0 406v30M17 250h30m406 0h30" />
      <circle cx="250" cy="250" r="196" />
      <g clip-path="url(#ip-horizon)" opacity=".24">
        <ellipse v-for="radius in [51, 98, 139, 170, 189]" :key="radius" cx="250" cy="250" :rx="radius" ry="196" />
        <path d="M250 54v392M54 250h392M54 200h392M54 151h392M54 111h392M54 80h392M54 300h392M54 349h392M54 389h392M54 420h392" />
      </g>
    </g>

    <g clip-path="url(#ip-horizon)" fill="url(#ip-land)">
      <path d="M39 161l41-63 71-36 29 9-19 24-24 9-17 27-19-2-14 26-16-4-5 21-19 4z
        M145 132l19-7 8 11-19 6zM174 169l7-16 8 14-5 10-13 1zM194 174l-2-14 8-12-6-15 10 5 5 20 7 11z
        M222 143l-9-12 8-15 30-23 19 4 13 12-14 10-1 13-12 8-4-11 5-11-11 4-8 24-9 3z
        M182 208l6-18 16-2 4-9 19-10 2-13 14-2 5 6 13-10 11 1 2-19 18-11-12-15 16-16 10 9 14-16 37-12 25 20 34-1 51 72-4 86-15 1-8-24-12 3-6 17-18-3-11 17 10 21-10 10-18-20-12-22-9 3-12 29-8-7-10-31-21-11-22-1-15-19-6-9 7-8-17-4-3 9-16-3-4-12-14-10-12 3 1 17-10 11z
        M228 193l10 8 9 13-4 6-7-14-13-7zM253 205l10 11-3 6-8-10z
        M172 257l12-24 14-14 27-2 12 12 16 2 9-5 21 4 7 19 20 24 17-3-10 18-16 15-4 23-14 16-2 16-24 28-12 2-9-21-6-28 2-24-12-18-2-13-14-4-22 2-12-14z
        M293 236l15 6 19 17-16 9zM307 333l12-12-5 27-10 8-3-11z
        M381 283l15 14 5 17-11-7zM405 301l12-12 6 17-11 7zM395 319l37 4-17 6zM362 363l21-17 16 1 10-10 10 12 9-4-13 42-37 12-2-15-15-3z
        M33 214l38 5 13 22 27 6 10 13 22 9-4 22-15 8-12 29-15 9-7 29-20-20-1-35-17-20z" />
    </g>

    <g stroke="var(--ag-good-ink)" stroke-width="2" stroke-linecap="round">
      <path d="M100 270Q102 110 219 182Q370 69 402 229Q268 362 100 270" />
      <path d="M219 182Q327 191 270 330Q211 300 100 270" stroke-dasharray="5 6" />
      <g v-for="point in ['100 270', '219 182', '402 229', '270 330']" :key="point" :transform="'translate(' + point + ')'">
        <circle r="10" fill="var(--ag-paper)" />
        <circle r="4" fill="var(--ag-good-ink)" />
      </g>
    </g>
  </svg>
</template>
