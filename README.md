# Lake Hook Pro: FSM Fishing

An upgraded browser fishing game built with **HTML5 Canvas** and **vanilla JavaScript** for a **Finite State Machine** assignment.

This improved version focuses on:
- more professional visuals
- cleaner HUD and menus
- smarter fish behavior
- stronger presentation value for school submission
- a cleaner FSM diagram for explaining the logic

## How to run

1. Open the folder in **Visual Studio Code**.
2. Start it with **Live Server**.
3. Open `index.html` in the browser.

## Controls

- **WASD / Arrow keys** — move the boat
- **Mouse move** — aim the rod
- **Click / Space** — cast
- **Hold left mouse / hold Space** — reel
- **Mouse wheel** — switch bait
- **E** — open / close shop
- **M** — mute / unmute
- **ESC** — pause
- **Right click** — sonar ping

## Main improvements

### Visual improvements
- redesigned boat with better styling
- improved fish colors and silhouettes
- richer lake background with sky, mountains, dock, reeds, ripples, and bubbles
- cleaner menu, pause, game over, and HUD panels
- floating feedback text for catches and events

### Gameplay improvements
- fixed input reference so the fish FSM can correctly detect reeling
- fish now react differently depending on the selected bait
- better feedback when hooking, catching, or breaking the line
- improved tension presentation and progression feeling
- shop items are clearer and more useful during the run

## Fish FSM

Each fish is controlled by a reusable `FSM` class.

### States
- `WANDER`
- `NOTICE_BAIT`
- `APPROACH_BAIT`
- `BITE`
- `HOOKED`
- `ESCAPE`
- `CAUGHT`

### Transition summary

| Current State | Condition | Next State |
|---|---|---|
| WANDER | bait enters sight radius | NOTICE_BAIT |
| NOTICE_BAIT | fish gets close enough | APPROACH_BAIT |
| APPROACH_BAIT | fish reaches the lure | BITE |
| BITE | player reels at the right moment | HOOKED |
| BITE | timer runs out | ESCAPE |
| HOOKED | stamina reaches 0 | CAUGHT |
| HOOKED | tension reaches maximum | ESCAPE |
| ESCAPE | escape timer ends | WANDER |
| CAUGHT | catch animation finishes | new fish respawns |

## Game flow FSM

The overall game also uses a simple outer state flow:
- `MENU`
- `PLAY`
- `PAUSE`
- `GAMEOVER`

This makes it easy to explain both:
1. the **fish AI logic**, and
2. the **main game flow logic**.

## Included diagram files

- `fsm-diagram.png`
- `fsm-diagram-upgraded.png`

Both point to the upgraded state diagram version.

## Project files

- `index.html`
- `css/style.css`
- `js/main.js`
- `js/player.js`
- `js/fish.js`
- `js/fsm.js`
- `fsm-diagram.png`
- `fsm-diagram-upgraded.png`

## Pro version changes

- fixed fish movement and FSM startup
- longer bite window so catching feels fair
- clearer BITE warning with ripple and floating text
- better tension logic: holding reel catches faster, releasing lowers tension
- more fish on the lake
- built-in controls overlay with H
- updated HUD tip so the catch mechanic is easier to understand

## Controls in short

- WASD / Arrow keys: move boat
- Mouse: aim
- Click / Space / C: cast
- Hold Click / Hold Space: hook and reel
- Release Click / Space: reduce line tension
- Mouse wheel: change bait
- E: shop
- H: controls overlay
- M: mute/unmute
- ESC: pause
