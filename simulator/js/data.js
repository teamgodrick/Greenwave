// The map and the settings. Change numbers here to experiment.
var COLS = 5, ROWS = 3;   // 5 x 3 = 15 junctions
var BLOCK = 120;          // length of one road between two junctions
var AMBER = 3, ALL_RED = 2, START_DELAY = 3, SAFETY = 4;   // seconds
var EXTRA_GREEN = 10;     // bonus time for the side road after the ambulance passes

// rate = new vehicles per second on each road, gap = seconds for one car to leave
var PRESETS = {
  normal: { rate: 0.05, gap: 2, speed: 10, startCars: 3 },
  rush:   { rate: 0.10, gap: 2, speed: 10, startCars: 6 },
  rain:   { rate: 0.07, gap: 3, speed: 8,  startCars: 5 }
};
var START = 0;                  // crash site: top-left junction
var HOSPITAL = COLS * ROWS - 1; // bottom-right junction
var SIDES = ["N", "S", "E", "W"];
