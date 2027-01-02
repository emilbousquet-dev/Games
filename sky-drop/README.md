# SKY DROP 🪂

A **3D open world skydiving game** that runs in your web browser.
Jump out of a plane, **dive through the rings** as fast as you can, open your **parachute** and land on the **target**.

> **New in 0.11: PARIS IS ALIVE!** 🚇
> - The **metro** drives over its real iron bridges, and trains drive on the real train tracks. They brake when you stand on the tracks.
> - **Traffic lights** really work. Cars stop on red, people walk on green. Press the yellow **button** (`B`) to get the green man!
> - People go somewhere: they walk on the sidewalk, cross at the zebra crossing, open doors and go inside. Some stand on their balcony and wave.
> - **Voices!** The pilot asks "You ready?", your fans shout, and people say "Excuse me!" when you stand in their way.
> - A new plane with a side door and a pilot. Jump when it says **JUMP!** and you fall right through the first ring.
> - Every house looks different now: real 3D balconies, shop covers, front doors, different chimneys, and lines between the roofs.
> - Trees have brown oak trunks with branches. Crash into one and you fall out: **OOF!** But you live.
> - Crash, and there is a hole shaped like your body, in the ground or in the car. And every time there is another joke.
> - Every car has its own number plate (random ones). Birds fly around the houses. The targets are painted flat on the ground.

> **New in 0.10: a much better PARIS!** 🇫🇷 An airplane measured the real city with a laser, and now we use that:
> - Grass only grows where it really grows. No more random grass on the streets!
> - Every house has its real height, and 245,000 trees stand in their real places with their real size.
> - The famous buildings have their real shapes: the Louvre (it stands straight now!), Sacré-Cœur, the Opéra, the Grand Palais, the Panthéon, Les Invalides, more than 100 churches...
> - New: the Centre Pompidou with its colored pipes, the obelisk, the columns of Bastille and Vendôme, and the Grande Arche with a hole you can fly through.
> - Cars never touch each other any more.

> **Test version 0.9: LONDON!** 🇬🇧 The real city of London, with the Gherkin, Tower Bridge, Big Ben and the London Eye. This is the first version: real shapes, but simple colors.
> And in Paris the cars behind you don't fall asleep any more: when the first car of a line goes, the others follow.
> The version with the simple low poly graphics is saved in `sky-drop-low-poly`.

## How to play

1. Open **`sky-drop/index.html`** in Chrome, Edge or Firefox (just double-click it).
2. Click **Play**, or pick one of the 21 jumps.
3. Wait for **3, 2, 1, Jump!** and press **Space**.

## The places

- **Paris** 🗼: the **whole city**, taken from a real map! Every street, park and bridge is in the right place, with more than 100 000 trees.
  Fly far with your parachute, and you can visit Notre-Dame, the Louvre, Sacré-Cœur, the Arc de Triomphe or the skyscrapers of La Défense.
  Land on the lawn (**Champ de Mars**), fly between the tower's legs (**Under the Tower**), or land on **The Very Top**.
  New: **Trocadéro**, **Golden Dome**, **Louvre Pyramid**, **Notre-Dame**, **Sacré-Cœur** and the roof of the **Arc de Triomphe**.
- **London** 🎡: every house has its **real shape**, from a real map. Land on top of **The Gherkin** (the target is small!), next to **Tower Bridge**, in front of **Big Ben**, or next to the **London Eye**, a giant wheel that turns.
  You can also see the Shard, St Paul's and the Tower of London. There are no cars and people here yet.
- **The island** 🏝️: 8 jumps with a volcano, a canyon, a giant arch and a floating island.

## The two parts of a jump

| | 1. FREE DROP (gold rings) | 2. PARACHUTE (pink rings) |
|---|---|---|
| `A` `D` | turn | turn |
| `W` | fly far forward | fast and steep |
| `S` | brake | float further, and land softly |
| `Shift` | **DIVE!** (360 km/h) | |
| `Space` | open the parachute | |

The arrow keys work too. `R` = jump again, `N` = next jump, `P` = menu, `M` = sound, `B` = the button at a traffic light.

**The camera** 🎥: drag the mouse (or press `Q` and `E`) to turn it. It stays where you put it! `C` = back behind you.
**First person** 👀: press `V`. You only see your own arms, and when you look around your whole body turns. Press `V` again to go back.

On a phone: left thumb steers, buttons on the right, **Eyes** = first person.

**With a controller** 🎮 (plug it in and press any button on it):

| Button | What it does |
|---|---|
| Left stick | move: turn, fly far, brake |
| `A` | jump out of the plane, then open the parachute |
| `RT` | **DIVE!** |
| Right stick | turn the camera (press the stick = behind you) |
| `View` | first person |
| `Y` / `X` / `Start` | jump again / next jump / menu |
| `B` | the button at a traffic light |

In the menu, choose with the left stick and pick with `A`.

Open your parachute in the **pink part** of the bar on the left. Too late = **WASTED!** and you lose your points.
There are five different crashes: head first, on your tummy, in the water, against a wall, and on a car (the car gets flat, with you inside!). Press `Space` to try again.
Watch out for the people on the street: if you crash on top of somebody, they don't survive.

**Trees save you** 🌳: crash into a tree and you fall out of it. **OOF!** But you are alive! Press `Space` to get up.

## Points

- **Ring**: 50 points. Don't miss any and it goes x2, x3, x4, x5!
- **Perfect ring**: fly through the exact middle for 50 extra.
- **Landing**: 300 on the target, 600 near the middle, 1000 for a **bullseye**.
- **In a tree**: 150.
- **On the Eiffel Tower**: 500 if you land on one of its floors.
- **Soft landing**: 200 extra. Go fast with `W`, then hold `S` just before you touch the ground.

**Stars**: ★ land on the right target, ★★ and get half of the rings, ★★★ get 12 rings and land near the middle.

## Secrets

- Fall into the volcano. 🌋
- Land on a hot air balloon. 🎈
- Find the Arc de Triomphe, Notre-Dame, the Opéra with its green dome and the glass pyramid of the Louvre in Paris.
- Walk off the roof of the tower and open your parachute.
- Run at the pigeons. 🐦
- Land on the metro bridge, and stand in front of the metro. 🚇
- Stand in front of somebody who walks. 🗣️
- Every jump has one cloud right next to the rings. Fly through it! ☁️
- Look up at the sun.

## Change the game yourself!

Open **`js/settings.js`**. It's full of numbers you can change: how fast you dive, how you turn, how many points you get...
Try `dive: { down: 200, forward: 14 }` and see what happens!

## Files

| File | What's inside |
|---|---|
| `index.html` | the page, the menu and everything on the screen |
| `js/settings.js` | the numbers and the 17 jumps (edit me!) |
| `js/hd.js` | the sun, shadows, sky, haze, water and leaves |
| `js/sky.js` | the clouds, their shadows on the ground, and the lens flare |
| `js/birds.js` | the geese, seagulls and pigeons |
| `js/you.js` | YOU: the body, helmet, goggles and backpack of the skydiver, and all the poses |
| `js/people.js`, `js/people/` | the people in the streets, and how they walk and cheer |
| `js/photos/` | the photos of Paris from the air, and the pictures of the walls and clouds |
| `js/world.js` | the island, the town, the rings and the targets |
| `js/paris.js` | Paris: streets, houses, bridges, boats, trees and the shape of the tower |
| `js/paris-map.js` | the real map of Paris, as numbers |
| `js/monuments.js` | builds the famous buildings of Paris with their real roofs, the Centre Pompidou and the columns |
| `js/ground-map.js` | small pictures that say where the real grass is |
| `js/london.js` | London: houses, bridges, the Gherkin and the London Eye |
| `js/london-map.js` | the real map of London, as numbers, and the models of Big Ben, Tower Bridge, St Paul's and the White Tower |
| `js/street-map.js` | the real streets of Paris, as numbers: roads, crossings, lamps, benches |
| `js/street-models.js` | the shapes of the cars, lamps, benches and boats |
| `js/streets.js` | paints the roads and the zebra crossings, and puts the lamps, benches and parked cars there |
| `js/traffic.js` | drives the cars and makes the people walk |
| `js/lights.js` | the traffic lights: who has green, and the button |
| `js/walkers.js` | where the people walk, and the doors they go through |
| `js/facade.js` | the fronts of the houses: windows, doors, balconies and shop covers in 3D |
| `js/rails.js`, `js/rails-map.js` | the train tracks, the metro bridges and the trains |
| `js/plane.js` | the plane, its door and its pilot |
| `js/voices.js` | the voices of the pilot, of you and of the people |
| `js/jokes.js` | what the game says when you crash |
| `js/crash.js` | holes, dust, cracks, stars, splashes and bubbles when you crash |
| `js/landmarks.js` | the Eiffel Tower, Arc de Triomphe and Notre-Dame models |
| `js/player.js` | the skydiver: how you fall, fly and land |
| `js/sound.js` | the sounds (made with math!), and it plays the voices |
| `js/game.js` | keys, camera, points and the main loop |
| `tools/get-photos.py`, `tools/make-photos.py`, `tools/make-wall.html` | the programs that made the photos (you don't need them to play) |
| `tools/make-clouds.py`, `tools/make-people.js`, `tools/make-people.py`, `tools/make-you.py` | the programs that made the cloud pictures and the people (you don't need them to play) |
| `tools/get-ground.py`, `tools/make-ground.py`, `tools/walls.py`, `tools/tidy-yards.py` | the programs for the laser heights and the grass (you don't need them to play) |
| `tools/make-rails.py`, `tools/make-voices.py` | the programs that made the train tracks and the voices (you don't need them to play) |
| `tools/make-paris.py`, `tools/make-streets.py`, `tools/clean-trees.py`, `tools/make-london.py` | the programs that made the map files (you don't need them to play) |

## Thank you to

- **Maps of Paris and London**: © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [Overture Maps Foundation](https://overturemaps.org).
  `js/paris-map.js`, `js/street-map.js` and the map in `js/london-map.js` are under the [Open Database License (ODbL)](https://opendatacommons.org/licenses/odbl/1-0/).
- **Photos of Paris from the air**: BD ORTHO 2021, © [IGN](https://geoservices.ign.fr/bdortho), French Open Licence ([Licence Ouverte 2.0](https://www.etalab.gouv.fr/licence-ouverte-open-licence/)). We changed the colors and cut them in pieces.
- **Heights of houses, roofs and trees**: [LiDAR HD](https://geoservices.ign.fr/lidarhd), and **where the grass is**: [CoSIA](https://geoservices.ign.fr/cosia), both © IGN, French Open Licence (Licence Ouverte 2.0). We turned them into numbers for `js/paris-map.js` and `js/ground-map.js`.
- **Train, tram and metro tracks**: [BD TOPO](https://geoservices.ign.fr/bdtopo), © IGN, French Open Licence (Licence Ouverte 2.0). We turned them into numbers for `js/rails-map.js`.
- **Voices**: computer voices made with [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M), Apache License 2.0.
- **Grass, gravel and asphalt**: [Poly Haven](https://polyhaven.com), CC0 (free for everyone).
- **Eiffel Tower, Arc de Triomphe, Notre-Dame, Big Ben, Tower Bridge, St Paul's and White Tower models**: © 2026 [EveryLandmark contributors](https://github.com/AlbertAZ1992/every-landmark), MIT License (the full text is in `js/landmarks.js` and `js/london-map.js`).
- **The people**: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox), © 2020 Microsoft, MIT License (the full text is in `js/people/LICENSE.txt`). We painted the jumpsuit and changed the colors of some clothes.
- **[three.js](https://threejs.org)**: the 3D library, MIT License.
