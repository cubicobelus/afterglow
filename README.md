# Afterglow

A puzzle platformer in your browser. You are a wick-spirit climbing a drowned lighthouse to relight its lamp,
and the only help you have is your own past: record a run, and it comes back as an **echo** that replays
your path and then holds the spot where you stopped. Echoes press plates, carry light, melt crystal, bend
gravity, bounce you, ferry you and blow you across gaps. Plain HTML and JavaScript on a canvas, no build step,
no dependencies. Every picture and sound is drawn or synthesized in code.

![Afterglow title screen: a lighthouse at night over dark water.](preview.jpg)

## Play

**[▶ Play in your browser](https://cubicobelus.github.io/afterglow/)**: nothing to download or install. It works on a
computer with a keyboard, and on phones and tablets held sideways with on-screen touch controls.

To run it offline, download the repo and open `index.html` from a local web server (for example
`python -m http.server` in the folder). Progress and settings are saved in your browser only.

## How it works

Press **E** to start recording and **E** again to stop. You go back to the start and your echo walks the path you
just took, then stays wherever you stopped, even in mid-jump, so a frozen jump makes a stepping stone in the air.
Each slot along the bottom of the screen holds one echo, and an echo's power switches on once it comes to rest. While you record, a dashed ring shows how far that power will reach where you stop. Slots always appear in the same order (shade, glow, phase, flip, tide, spring, gust, and so on), so the numbers never tell you what to record first.
Later levels give you several slots, sometimes two or three of the same kind. An echo does not care about walls or
glass, so one you no longer need can be recorded again somewhere else.

The game has 110 levels. The first 100 are in ten tiers on two pages: The Tower climbs to the lamp, The Reflection goes down through the drowned half of it. Each tier has its own scenery, teaches two new echoes (or one and an ability), and ends with a bonus level that opens once you have 20 stars in that tier. After the ending a third page, The Afterglow, opens: big rooms drawn at a smaller scale that need many echoes at once, ending with a tower that needs one of every echo. Every echo gets one or two easy levels, then the
tiers mix them and climb to levels where the order matters, an echo has to be recorded again halfway through, and
what you recorded earlier can carry you or lead you through doors.

| Echo | What it does |
|---|---|
| Shade | Holds down plates, and you can stand on it. |
| Glow | Carries light. Dark planks and light gates hold in it, and thorns wither. |
| Phase | Crystal fades away around it. |
| Flip | Reverses gravity in a zone around it, so you can fall upward and walk on ceilings. |
| Tide | Replays its path back and forth forever, waiting where you waited. Ride it like a ferry or a lift. |
| Spring | Bounces you high when you land on it. Hold jump for a bigger bounce. |
| Gust | Blows a wind the way it was facing, which carries a jump much farther. |
| Calm | Silences every other echo power, and the wind vents, inside its ring. |
| Mirror | Replays your path flipped left to right, starting on the other side of the room. |
| Beam | Shoots a ray of light the way it faced: it opens gates, withers thorns and lights planks along its whole length. |
| Reflector | Turns a beam round a corner, from an echo or from a turret in the wall. |
| Pull | Draws you in and holds you, like a well, even in mid-air. |
| Swing | Hangs a rope below itself. Swing on it and let go to be thrown far. |
| Vine | Grows a column up from its feet. Hold jump to climb. |
| Branch | Grows a bough sideways from its feet, the way it faced. |
| Fork | One recording makes two echoes: the first, and a twin that follows a few seconds later. |
| Slow | Time crawls inside its ring: other echoes, blades, clock doors and cargo platforms. |
| Shift | Inside its ring gold blocks vanish and dark blocks appear. |
| Portal | Portals come in pairs: walk into one and you come out of the other, still moving. A portal holds no plate. |

**Swap** is an ability, not an echo. Press **Q** to trade places with the picked echo, whatever kind it is: you appear where it was, and it stays where you were. It is switched on in every level of the fifth tier, The Mirror, and in a few later levels. Those levels show a swap sign beside the level name and on the level select. A small clock beside the level name starts with your first move.

Every level also scores up to three stars: finishing it, beating its par time, and using no more recordings than
its par. A few levels hide a lantern worth finding.

Stuck? **H** shows the level's hint, and the pause menu has a solution map for every level that shows where each
echo ends up, in order. If you spend a long time on one level, the game points you to both.

## Controls

| Action | Keys |
|---|---|
| Move | Arrow keys or A and D |
| Jump | Space, Up or W |
| Record, stop | E, K or a mouse click |
| Pick an echo slot | Number keys (0 is the tenth slot); Tab steps to the next slot |
| Swap places with the picked echo (The Mirror) | Q |
| Restart the attempt | R |
| Clear the picked echo | X |
| Hint | H |
| Fullscreen on or off | F (Play, Continue and Levels on the title screen also go fullscreen) |
| Pause | Esc or P |

Every key above can be changed in Settings, which also has music and effects volume, a screen-shake switch, and a
reset button that erases all saved times, stars, lanterns and settings.

On a phone or tablet: hold the left half of the screen to walk (left or right of the ring) and tap or hold the right
half to jump. The buttons in the corners are the menu, restart, view (zoom in or out), record and, where it is on,
swap. Tap a slot at the bottom to pick it, or hold it to clear that echo. Hold your phone sideways.

## Checking the levels

`tests/index.html` runs, through the real game engine, small checks of each mechanic, a layout check on every
level, and a scripted solution for every level that must reach the exit (and pick up the level's lantern, if it
has one). `tests/shortcuts.html` makes sure no level can be won by a bot that only runs right and jumps. Open them
from a local web server. Adding or changing a level means writing or re-running its solution in `tests/solutions.js`
or `tests/solutions2.js`, then opening `tests/solmap.html` and saving its text as `js/solmap.js` (the solution maps
shown in the game); the tests fail on a level whose map is out of date.

`tests/cheese.html` is a cheese hunt: a random player records a few random echoes and plays a random final run, and the page lists any level it manages to win (open it with `?only=3,5&secs=10`, and `?trial=SEED&only=3` replays one trial). A win in fewer recordings than the level's par is a candidate shortcut to look at.

`demos/` holds the three small mechanic demos the game grew out of.

## Privacy

Everything runs in your browser. The game makes no network requests and sends nothing anywhere. It keeps your
progress and settings in your browser's local storage.

## License

PolyForm Noncommercial 1.0.0, see `LICENSE`. You are welcome to play it, read the code, learn from it, fork it
and share it for any noncommercial purpose. Commercial use, such as hosting it with ads or selling it, needs my
permission.

Versions up to and including the `last-mit` tag were released under the MIT License, and those versions stay MIT.
Everything after it is under PolyForm Noncommercial, from 2026-12-13.
