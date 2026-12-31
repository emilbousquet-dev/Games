# SKY DROP 🪂

A **3D open world skydiving game** that runs in your web browser.
Jump out of a plane, **dive through the rings** as fast as you can, open your **parachute** and land on the **target**.

> **Test version 0.1.** The graphics are simple shapes on purpose: first we make it FUN, then we make it pretty.

## How to play

1. Open **`sky-drop/index.html`** in Chrome, Edge or Firefox (just double-click it).
2. Click **Play**, or pick one of the 8 jumps.
3. Wait for **3, 2, 1, Jump!** and press **Space**.

## The two parts of a jump

| | 1. FREE DROP (gold rings) | 2. PARACHUTE (pink rings) |
|---|---|---|
| `A` `D` | turn | turn |
| `W` | fly far forward | fast and steep |
| `S` | brake | float further, and land softly |
| `Shift` | **DIVE!** (360 km/h) | |
| `Space` | open the parachute | |

The arrow keys work too. `R` = jump again, `N` = next jump, `P` = menu, `M` = sound. Drag the mouse to look around.
On a phone: left thumb steers, buttons on the right.

Open your parachute in the **pink part** of the bar on the left. Too late = **SPLAT!** and you lose your points.

## Points

- **Ring**: 50 points. Don't miss any and it goes x2, x3, x4, x5!
- **Perfect ring**: fly through the exact middle for 50 extra.
- **Landing**: 300 on the target, 600 near the middle, 1000 for a **bullseye**.
- **Soft landing**: 200 extra. Go fast with `W`, then hold `S` just before you touch the ground.

**Stars**: ★ land on the right target, ★★ and get half of the rings, ★★★ get 12 rings and land near the middle.

## Secrets

- Fall into the volcano. 🌋
- Land on a hot air balloon. 🎈
- Walk off the roof of the tower and open your parachute.

## Change the game yourself!

Open **`js/settings.js`**. It's full of numbers you can change: how fast you dive, how you turn, how many points you get...
Try `dive: { down: 200, forward: 14 }` and see what happens!

## Files

| File | What's inside |
|---|---|
| `index.html` | the page, the menu and everything on the screen |
| `js/settings.js` | the numbers and the 8 jumps (edit me!) |
| `js/world.js` | the island, the town, the rings and the targets |
| `js/player.js` | the skydiver: how you fall, fly and land |
| `js/sound.js` | the sounds (made with math, no sound files!) |
| `js/game.js` | keys, camera, points and the main loop |
