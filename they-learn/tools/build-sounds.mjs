// Turns the sounds we picked into small mp3 files. Source: github.com/Robj1925/free-sfx-library (all CC0, see CREDITS.md).
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
const run = promisify(execFile), SRC = process.env.SOUNDS || '/home/user/robj1925/free-sfx-library/sounds', OUT = new URL('../assets/sounds/', import.meta.url).pathname, L = 'lavender-cc0-sounds/';
const rpg = L + '80-CC0-RPG-SFX/', c1 = L + '80-CC0-creature-SFX/', c2 = L + '80-CC0-creature-sfx-2/', kn = L + 'kenney_impactsounds/Audio/', kr = L + 'kenney_rpgaudio/Audio/', fx = 'plinkfx/hit/', vo = L + 'MMRetroArcadeSoundsPack1_0_5/Vocal/ogg/', wf = L + 'warfork-cc0/sounds/weapons/', nums = (a, b, f) => Array.from({ length: b - a + 1 }, (_, i) => f(a + i));
const PICK = {
  swing: [...nums(1, 3, i => rpg + `blade_0${i}.ogg`), ...nums(1, 3, i => wf + `blade_strike${i}.ogg`)], whoosh: ['sfx-kit/whooshes/whoosh-medium-hard.wav', 'sfx-kit/whooshes/whoosh-fast-hard.wav', 'sfx-kit/whooshes/whoosh-medium-medium.wav'],
  clash: nums(1, 4, i => fx + `sword-clash-${i}.ogg`), armor: [...nums(1, 4, i => fx + `sword-hit-${i}.ogg`), ...nums(0, 2, i => kn + `impactPlate_heavy_00${i}.ogg`)], bell: [kn + 'impactBell_heavy_000.ogg', kn + 'impactBell_heavy_001.ogg'],
  cut: [kr + 'chop.ogg', ...nums(1, 4, i => fx + `squish-${i}.ogg`)], punch: nums(1, 4, i => fx + `punch-${i}.ogg`), thud: nums(0, 2, i => kn + `impactSoft_heavy_00${i}.ogg`), fall: nums(1, 3, i => fx + `body-fall-${i}.ogg`),
  grass: nums(0, 4, i => kn + `footstep_grass_00${i}.ogg`), chain: nums(1, 3, i => rpg + `chain_0${i}.ogg`), stomp: [c2 + 'stomp_01.ogg'], stone: nums(1, 3, i => rpg + `stones_0${i}.ogg`), cloth: nums(1, 3, i => kr + `cloth${i}.ogg`),
  ghoul: [c1 + 'monster_04.ogg', c1 + 'monster_07.ogg', vo + 'InhumanGrowl5.ogg', vo + 'InhumanGrowl6.ogg'], ghoulhit: [c2 + 'monster_08.ogg', c2 + 'monster_09.ogg', c2 + 'monster_12.ogg'], ghouldie: [c2 + 'die_03.ogg', rpg + 'creature_die_01.ogg'],
  man: [c2 + 'grunt_06.ogg', c2 + 'grunt_08.ogg', c2 + 'grunt_09.ogg', c1 + 'grunt_02.ogg'], mandie: nums(1, 3, i => vo + `InhumanDeath${i}.ogg`), roar: [...nums(4, 6, i => c2 + `roar_0${i}.ogg`), rpg + 'creature_roar_02.ogg', rpg + 'creature_roar_03.ogg'],
  draw: [fx + 'sword-draw-1.ogg'], heart: ['plinkfx/alert/heartbeat-1.ogg'], thunder: [L + '100-cc0-sfx-2/sfx100v2_thunder_01.ogg'], flame: [rpg + 'spell_fire_01.ogg', rpg + 'spell_fire_03.ogg'],
  wind: ['redeclipse-ambience/eerie_wind.ogg'], night: ['redeclipse-ambience/eerie_ambience.ogg'], fire: ['redeclipse-ambience/fire_loop.ogg'], danger: ['redeclipse-ambience/ominous.ogg'],
};
const LOOPS = /^(wind|night|fire|danger)$/;
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(OUT, { recursive: true });
const jobs = Object.entries(PICK).flatMap(([name, list]) => list.map((f, i) => async () => {
  const from = path.join(SRC, f), loop = LOOPS.test(name), report = (await run('ffmpeg', ['-i', from, '-af', 'volumedetect', '-f', 'null', '-'])).stderr, peak = +report.match(/max_volume: (-?[\d.]+)/)[1];
  const af = [`volume=${(-1.5 - peak).toFixed(1)}dB`, ...(loop ? [] : ['silenceremove=start_periods=1:start_threshold=-40dB'])].join(',');
  await run('ffmpeg', ['-v', 'error', '-y', '-i', from, '-t', loop ? '40' : '5', '-af', af, '-ac', '1', '-ar', '44100', '-b:a', loop ? '56k' : '80k', '-map_metadata', '-1', path.join(OUT, `${name}-${i}.mp3`)]);
}));
await Promise.all(Array.from({ length: 4 }, async () => { while (jobs.length) await jobs.pop()(); }));
const files = fs.readdirSync(OUT); console.log(files.length, 'sounds,', (files.reduce((s, f) => s + fs.statSync(OUT + f).size, 0) / 1000).toFixed(0), 'KB');
