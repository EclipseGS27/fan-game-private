# Dead Encore

A pixel-art rhythm game for the browser. You and up to seven friends play guitar, bass, drums, vocals and keys in a band of skeletons. "Dead Encore" is a working title.

## Play

```
npm install
npm start
```

Open http://localhost:4666. The server also prints an address that friends on the same wifi can open. Press **Start a band** and share the four-letter code, or the link.

To play over the internet, run it on any host that can run Node (it reads `PORT`). Microphone singing needs an `https` address, or `localhost`.

| | Keyboard | Gamepad | Touch |
|---|---|---|---|
| Lanes | D F J K | D-pad left, D-pad up/down, A/X, B/RB | tap the lanes |
| Kick drum | Space | triggers | tap any lane |
| Overdrive | Enter or Shift | Y or Back | tap the sky |
| Shout to the band | 1 2 3 4 | | |

Keys can be changed in Settings. Settings also measures the delay of wireless headphones.

## How it works

- **Timing.** Every hit is judged on the player's own machine against the audio clock (`public/js/audio/engine.js`, `public/js/game/judge.js`). The network never affects whether a hit counts.
- **Multiplayer.** Each player owns one small state object that the rest of the room can see (`public/js/net/net.js`). The leader's clock sets the start time (`public/js/net/session.js`). Players can join mid-song, reconnect, and take over if the leader leaves.
- **Band play.** When everyone nails the same beat, the band is "locked in" and scores a bonus. Overlapping Overdrives multiply. Someone who falls is lifted back up by bandmates' hits.
- **Songs.** The four built-in songs are original. They are written as notes in `public/js/audio/songs.js` and played by the instruments in `synth.js`, one track per part, so missing a note mutes your instrument.
- **Uploads.** `public/js/chart/analyze.js` finds the tempo, beats, drums and melodies in any audio file. `chart.js` turns them into charts for five parts and four difficulties. The file is stored in the browser, and goes to the game server only when you play it with a band. The server keeps it in memory while the room is open.
- **Art.** Everything is drawn in code under `public/js/gfx`. `worlds.js` holds the four worlds; `skeleton.js` holds the band.

## Known limits

- Charts for uploaded songs come from the finished mix, not from separated instruments. The rhythm is dependable, but a part can pick up notes that another instrument played. Songs built on off-beat guitar, such as ska and reggae, can be read half a beat out.
- For an uploaded song, a miss dips your instrument's part of the sound instead of muting it.

## Tests

`npm test`

Fonts: Jersey 10, Jersey 15 and Jacquard 24, under the SIL Open Font License (see `public/fonts`).
