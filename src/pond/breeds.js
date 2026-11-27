export const KOI_BREEDS = [
    // patches: several colour patches; each = { segs:[consecutive segment numbers], color, pw: relative body width (0–0.72) }
    //   A single patch looks like a sticker; two or three patches of different
    //   sizes and slightly different colours are what make it read as a koi.
    // net   scale-net strength (ajime / matsuba — the biggest texture differentiator)
    // sheen metallic lustre (bright-skinned varieties such as Ogon / Kujaku)
    // kuchi red lips (common on Kohaku)   edge red rim along the belly (the Asagi signature)
    { name: 'Kohaku', body: '#f6f3ea', w: 0.25, net: 0.055, kuchi: '#e0562a',
      patches: [ { segs: [1, 2],    color: '#e0562a', pw: 0.60 },
                 { segs: [6, 7],    color: '#e34f24', pw: 0.46 } ] },

    { name: 'Taisho Sanke', body: '#f6f3ea', w: 0.15, net: 0.055,
      patches: [ { segs: [2, 3],    color: '#dc4a20', pw: 0.58 },
                 { segs: [4, 5],    color: '#2a241c', pw: 0.28 },
                 { segs: [7, 8],    color: '#2a241c', pw: 0.22 } ] },

    { name: 'Showa Sanke', body: '#3b352b', w: 0.09, net: 0.075, sheen: 0.14,
      patches: [ { segs: [1, 2, 3], color: '#eae5d8', pw: 0.60 },
                 { segs: [5, 6],    color: '#d8441c', pw: 0.50 } ] },

    { name: 'Shiro Bekko', body: '#f6f3ea', w: 0.11, net: 0.060,
      patches: [ { segs: [2, 3],    color: '#2a241c', pw: 0.40 },
                 { segs: [6, 7],    color: '#2a241c', pw: 0.34 } ] },

    { name: 'Ogon', body: '#eab842', w: 0.14, net: 0.10, sheen: 0.30,
      patches: [] },

    { name: 'Kujaku', body: '#e0a83c', w: 0.08, net: 0.17, sheen: 0.26,
      patches: [ { segs: [3, 4, 5], color: '#d2571e', pw: 0.48 } ] },

    { name: 'Asagi', body: '#9db8c8', w: 0.08, net: 0.15, edge: '#c0483a',
      patches: [] },

    { name: 'Hi', body: '#dd5322', w: 0.10, net: 0.05, sheen: 0.15,
      patches: [] }
];

const ids=['kohaku','taisho-sanke','showa-sanke','shiro-bekko','ogon','kujaku','asagi','hi'];
KOI_BREEDS.forEach((b,i)=>{b.id=ids[i];});
