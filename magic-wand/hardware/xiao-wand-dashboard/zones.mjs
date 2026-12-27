// Keep the entire route here. Literal imports let the offline package check
// follow every path without loading every exhibit on startup. — GPT-6.3 Astra
export const zones=[
  {title:'Deep Space',hint:'Throw one planet into another',accent:'#efc887'},
  {title:'Kelp Sky',hint:'Drag to make the wind blow',
    accent:'#ff9d7a',load:()=>import('./zone-kelp-sky.mjs')},
  {title:'The Daylight Cave',hint:'Drag the sunbeam from pool to pool',
    accent:'#f2c14e',load:()=>import('./zone-daylight-cave.mjs')},
  {title:'Rain Canopy',hint:'Press a leaf to tip out its rain',
    accent:'#3fc75a',load:()=>import('./zone-rain-canopy.mjs')},
  {title:'Tide Moon',hint:'Drag the giant planet to crack the ice',
    accent:'#a9dcf5',load:()=>import('./zone-tide-moon.mjs')},
  {title:'The Living Dark',hint:'Hold to look, then let go and wait',
    accent:'#1fd6c8',load:()=>import('./zone-living-dark.mjs')},
  {title:'The Broken Viaduct',hint:'Hold over the rubble to rebuild the bridge',
    accent:'#d9673b',load:()=>import('./zone-broken-viaduct.mjs')},
  {title:'Hungry Star',hint:'Drag gas from the red star to the little one and hold',
    accent:'#ff4d5e',load:()=>import('./zone-hungry-star.mjs')},
  {title:'One Drop',hint:'Nudge the creatures, or cut the drop',
    accent:'#c2347a',load:()=>import('./zone-one-drop.mjs')},
  {title:'Cooling River',hint:'Hold to cool the lava and raise stone',
    accent:'#ff5a1f',load:()=>import('./zone-cooling-river.mjs')},
  {title:'Inside-Out Country',hint:'Drag the night across the land',
    accent:'#5aa9e6',load:()=>import('./zone-inside-out-country.mjs')},
  {title:'The Held Sea',hint:'Hold to pull back the sea, then let go',
    accent:'#2f9e7f',load:()=>import('./zone-held-sea.mjs')},
  {title:'The Builders',hint:'Hold a light where they should build',
    accent:'#2b4bd6',load:()=>import('./zone-the-builders.mjs')},
  {title:'Shepherd Moon',hint:'Drag the moon through the rocks',
    accent:'#c9a27c',load:()=>import('./zone-shepherd-moon.mjs')},
  {title:'The Buried Machine',hint:'Drag to blow the sand away',
    accent:'#f2a65a',load:()=>import('./zone-buried-machine.mjs')},
  {title:'Two-Sided Lake',hint:'Throw things through the water',
    accent:'#f4e27a',load:()=>import('./zone-two-sided-lake.mjs')},
  {title:'Glass Storm',hint:'Draw a path for the lightning',
    accent:'#9b6bff',load:()=>import('./zone-glass-storm.mjs')},
  {title:'Mirror Harbour',hint:'Aim the mirrors and hold to focus',
    accent:'#6fe3ff',load:()=>import('./zone-mirror-harbour.mjs')},
  {title:'The Hillside',hint:'Stroke the hill slowly',
    accent:'#f79ab0',load:()=>import('./zone-the-hillside.mjs')},
  {title:'Orchard of Worlds',hint:'Pick a fruit and drop it',
    accent:'#8fb3ff',load:()=>import('./zone-orchard-of-worlds.mjs')},
];

// The white space beyond the numbered tour is also reachable directly.
// Use the same liquid material as the update screen, without any update UI.
export const outside={title:'Outside the universe',hint:'Drag a black drop to stretch it',
  accent:'#c5deff',load:()=>import('./update-room.mjs')};
export const destinations=[...zones,outside];
