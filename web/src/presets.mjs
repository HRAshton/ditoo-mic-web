/** User-facing device presets. IDs are wire values, not display order. */
// Both DitooMic models use the same horizontal game list. Pixel Puzzle is
// not part of this list; the first selectable game is Pixel Slot.
export const GAMES=Object.freeze([
  [1,"Pixel Slot"],[2,"Pixel Dice"],[3,"Magic 8 Box"],[4,"Astro Battle"],
  [5,"Flappy Wings"],[6,"Pixel Snake"],[7,"Pixel Race"],[8,"Block Eliminator"],
  [9,"PixelFrog"],[10,"Gomoku"],[11,"Pixel Match"],[12,"Pixel Crush"],
  [13,"Pixel Fighter"],[14,"Pixel Bee"],[15,"Pixel Battle"]
]);
// Descriptive labels for the fourteen visual designs, not vendor titles.
export const CLOCKS=Object.freeze([
  [0,"Classic dots"],[1,"Block digits"],[2,"Green side accents"],
  [3,"Rainbow side bars"],[4,"Rainbow corners"],[5,"Rainbow frame"],
  [6,"Green falling lights"],[7,"Spectrum bars"],[8,"Waveform"],
  [9,"Colored corner bars"],[10,"Rainbow top and bottom"],
  [11,"Warm pixel pattern"],[12,"Analog hands"],[13,"Green analog face"]
]);
// DitooMic / DitooMic5 use the non-FM variant: Midnight at index 1.
export const SLEEP_SOUNDS=Object.freeze([
  [0,"Music"],[1,"Midnight"],[2,"Crystal"],[3,"Seashore"],
  [4,"Water Drop"],[5,"Music Box"],[6,"Campfire"],[7,"Meditate"],
  [8,"Thunder"],[9,"Evening"],[10,"Countryside"],[11,"Creek"],
  [12,"Under Water"],[13,"Relaxation"],[14,"Bird"],[15,"Frog"],
  [16,"Lullaby"],[17,"City Rain"],[18,"Silence"],[19,"Garden"],
  [20,"White Noise"],[21,"Whisper"],[22,"Snowstorm"],[23,"Summer"]
]);
/** Unknown firmware values are retained, never implicitly converted to zero. */
export function withCurrent(options,value){
  if(value===undefined||value===null||options.some(([id])=>String(id)===String(value)))return options;
  return [[value,"Current device setting"],...options];
}
