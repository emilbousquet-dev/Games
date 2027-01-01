// ============================================================
//  SKY DROP: THE NUMBERS YOU CAN CHANGE!
//  Change a number, save, reload the page, and see what happens.
//  Speeds are in meters per second (10 = running fast, 50 = race car).
// ============================================================
window.SD = window.SD || {};

SD.S = {
  jumpHeight: 1500,    // how high above the target the plane flies
  planeSpeed: 60,

  // PHASE 1: FREE DROP.  down = falling speed, forward = how fast you slide forward
  drop:  { down: 55, forward: 22 },   // no keys
  track: { down: 60, forward: 52 },   // holding W: fly far
  brake: { down: 40, forward: 3 },    // holding S: slow down
  dive:  { down: 100, forward: 14 },  // holding SHIFT: super fast!
  dropPull: 20,        // how quickly you speed up when you fall (real life is 9.8)
  dropGrip: 2.6,       // bigger = you change direction faster
  dropTurn: 1.8,       // how fast you turn

  // PHASE 2: PARACHUTE
  chute:      { down: 7.5, forward: 18 },
  chuteFast:  { down: 20, forward: 34 },  // holding W: fast and steep
  chuteBrake: { down: 3.6, forward: 11 }, // holding S: float far
  chuteTurn: 1.35,
  chuteOpenTime: 0.9,  // seconds to open

  // ON THE GROUND
  runSpeed: 13,
  jumpPower: 10,

  // CAMERA: how wide you see when slow and when super fast
  viewSlow: 62, viewFast: 98,

  // FUN STUFF
  volcanoPower: 120,   // how hard the volcano shoots you up
  balloonPower: 60,    // how hard you bounce on balloons

  // POINTS
  ringPoints: 50,      // x2, x3, x4, x5 if you don't miss any!
  perfectRing: 50,     // extra points for the exact middle of a ring
  bullseye: 1000, nearMiddle: 600, onTarget: 300, almost: 100,
  softLanding: 200, towerLanding: 500, treeLanding: 150,
};

// The 21 jumps. x and z = where on the map (0,0 is the middle). r = how big the target is, y = how high it is.
// from = which side you come from (0 to 360), wiggle = how curvy the rings are (bigger = harder)
SD.PLACES = [
  // PARIS: the Eiffel Tower is at 0,0
  { id: 'champ',   name: 'Champ de Mars',   map: 'paris', color: '#2f9e44', from: 0,   wiggle: 12 },
  { id: 'legs',    name: 'Under the Tower', map: 'paris', color: '#8a5cff', from: 180, wiggle: 28 },
  { id: 'top',     name: 'The Very Top',    map: 'paris', color: '#ff5a4f', from: 60,  wiggle: 40 },
  { id: 'troc',    name: 'Trocadéro',       map: 'paris', x: -20,  z: -590,  r: 22, color: '#00a6a6', from: 180, wiggle: 10 },      // between the two halves of the palace, and then look at the tower!
  { id: 'dome',    name: 'Golden Dome',     map: 'paris', x: 885,  z: 985,   r: 32, color: '#e0a100', from: 135, wiggle: 18 },      // the garden of the Invalides
  { id: 'louvre',  name: 'Louvre Pyramid',  map: 'paris', x: 2321, z: 1877,  r: 30, color: '#3d9be9', from: 207, wiggle: 20 },
  { id: 'notre',   name: 'Notre-Dame',      map: 'paris', x: 2414, z: 3196,  r: 28, color: '#b0623a', from: 200, wiggle: 24 },
  { id: 'sacre',   name: 'Sacré-Cœur',      map: 'paris', x: 4624, z: 414,   r: 32, color: '#ff4fa3', from: 315, wiggle: 30 },
  { id: 'arc',     name: 'Arc de Triomphe', map: 'paris', x: 1230, z: -1175, y: 50.5, r: 15, color: '#d1432b', from: 13, wiggle: 36 },      // on the roof! It is small
  // LONDON: the Gherkin is at 0,0
  { id: 'gherkin', name: 'The Gherkin',     map: 'london', x: 0,     z: 0,    y: 181, r: 15, color: '#1f8f6f', from: 95, wiggle: 30 },      // on the very top! It is small
  { id: 'tbridge', name: 'Tower Bridge',    map: 'london', x: 193,   z: 1105, r: 26, color: '#3d6bff', from: 250, wiggle: 16 },            // in the park next to the bridge
  { id: 'bigben',  name: 'Big Ben',         map: 'london', x: -3217, z: 1519, r: 24, color: '#e0a100', from: 270, wiggle: 22 },            // the grass in front of the parliament
  { id: 'eye',     name: 'London Eye',      map: 'london', x: -2635, z: 1193, r: 26, color: '#ff4fa3', from: 215, wiggle: 20 },            // next to the giant wheel
  // THE ISLAND
  { id: 'town',    name: 'Sunny Town',      x: 0,     z: 1000,  color: '#ff5a4f', from: 0,   wiggle: 10 },
  { id: 'lake',    name: 'Blue Lake',       x: -1350, z: 500,   color: '#00b3c7', from: 80,  wiggle: 20 },
  { id: 'pirate',  name: 'Treasure Island', x: 2300,  z: 2150,  color: '#f2b200', from: 235, wiggle: 26 },
  { id: 'arch',    name: 'Giant Arch',      x: -250,  z: -160,  color: '#8a5cff', from: 180, wiggle: 30 },
  { id: 'volcano', name: 'Boom Volcano',    x: 1450,  z: -620,  color: '#ff7a1a', from: 290, wiggle: 36 },
  { id: 'canyon',  name: 'Red Canyon',      x: 1500,  z: -160,  color: '#d1432b', from: 0,   wiggle: 32 },
  { id: 'peak',    name: 'Snow Peak',       x: -1200, z: -1200, color: '#3d6bff', from: 45,  wiggle: 44 },
  { id: 'sky',     name: 'Floating Island', x: 200,   z: -1900, color: '#ff4fa3', from: 320, wiggle: 50 },
];
