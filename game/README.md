# Nobody Saw Anything — the game

A live, interactive criminal-law thriller for the Introduction to Law class.
The **projector** tells the story (scene images, narrator + character voices, music, sound effects),
**students** vote on their phones, and **you** drive it from your phone.

## The 4 pages

| Page | Who opens it | What it does |
|---|---|---|
| `/` | you | Create a game: gives you the 3 links below |
| `/screen?g=CODE&k=KEY` | the projector laptop | Runs the game, shows everything, plays all audio |
| `/remote?g=CODE&k=KEY` | your phone | Big **Next** button, presenter notes, vote progress, test bots |
| `/play?g=CODE` | students (QR code on screen) | Join with name + selfie, vote, points, charge sheet |

Slide by slide, like PowerPoint: every **Next** shows the next line and plays its voice, **Back** goes to the previous line (the remote shows the current line and the next one). Back stops at a vote that's already closed.
Projector shortcuts: **→ / Space / Enter / PageDown** = Next · **← / PageUp** = Back (clickers work) · **R** = replay the line · **F** = full screen.
Click the projector once at the start: browsers only allow sound after a click.

## Run it on this computer

```powershell
cd game
npm install
npm run dev
```
Open http://localhost:5173 → **Create a new game** → open the projector link.
Without Supabase keys the game runs in **local mode**: everything works, but only in tabs of the same browser on this computer
(open the player link in other tabs to test). Perfect for rehearsing:
open the remote → *Setup & rehearsal* → **Add 24 test bots**, then press Next through the whole story.

## ✅ Supabase is set up

Project **facproject** (`ofmkajwbdxcffrfxlzue`, eu-west-1). `.env.local` holds the URL + **publishable** key (safe in browsers),
so `npm run dev` already runs **online**: phones on any network can join. Tested: projector and a phone in two different
browsers, join + vote + result over Supabase Realtime, payloads up to 240 KB.
The secret key, JWT secret and DB password are kept in `.secrets.env` — the game does NOT use them, Vite never reads that file,
and `.gitignore` keeps both env files out of git. Never put those three in a `VITE_` variable (it would publish them to every phone).

## Go online (phones on any network) — Supabase, 5 minutes, free (already done for this project)

1. Create a free project at https://supabase.com (any name/region; wait until it's ready).
2. Project **Settings → API**: copy the **Project URL** and the **anon public** key.
3. In this folder, create a file named `.env.local`:
   ```
   VITE_SUPABASE_URL=https://xxxxxxxx.supabase.co
   VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
   ```
4. Restart `npm run dev`. The home page no longer says "Local mode".

No tables, no SQL: the game only uses Supabase **Realtime broadcast** (on by default).

## Deploy on Vercel

Already set up: the Vercel project is connected to this GitHub repo with **Root Directory `game`**, so every push
to `main` deploys automatically. `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` are set in the Vercel project
(Production, Preview, Development). `vercel.json` routes `/screen`, `/play` and `/remote` to the app.

To set it up from scratch: Vercel → **New Project** → import the repo → Root Directory `game`, preset **Vite** →
add the two `VITE_` variables above → Deploy.

## Security ("auth")

- **Students** don't need passwords. Each phone silently creates its own **key pair** when they join (name + selfie).
  Their private screen (points, hot seat, the secret leak, charge sheet) is **encrypted for that phone only**, and their
  votes are encrypted too: nobody can read another student's screen, vote for someone else, or rename them.
- **The teacher** is identified by the presenter key in the projector/remote links (20 random characters).
  It disappears from the address bar as soon as the page opens and is never sent over the network:
  remote commands are sealed with a key derived from it, with replay protection.
- Names and selfies are sanitized on the projector (no HTML/script injection, images only; broken images fall back to initials).
- Remote → **Class list**: see who is connected, **Hide photo** (inappropriate selfie), **Remove** (the phone shows
  "removed by the teacher" and can't rejoin).
- Presence: phones ping every 25 s; a student whose phone died stops blocking votes after ~70 s.
- A double tap on Next is ignored (900 ms), so you can't skip a step by accident.
- On https (Vercel) the projector refuses anything unencrypted. On http://localhost (testing) it also accepts plain messages.

## Load / security test

With a projector open at `/screen?g=CODE&k=KEY`:
```powershell
node scripts/loadtest.mjs CODE KEY 25
```
25 simulated phones + the presenter remote join over Supabase, play the whole game with encrypted votes,
and try the attacks (read another phone, rename a student, inject HTML, guess the presenter key). It prints timings and results.

## Presentation day checklist

- Projector laptop: Edge or Chrome, sound on, open the **projector** link, press **F**, click once.
- Your phone: open the **remote** link (QR on the home page).
- Students scan the QR on the lobby screen. Start when everyone's face is up.
- If the projector page is reloaded, the game resumes where it was (saved in that browser).

## How the game plays (v3)

Short story beats + **something for the class to do every ~2 minutes** (23 interactions, about 27 min of content,
30–40 min live; the remote's *Short version* skips 4 of them, about 24 min). Every vote lasts **30 seconds**
and closes early once everyone has answered.

| Interaction | What the phones do | Scoring |
|---|---|---|
| 🗳 Story choice (7 + the last choice) | pick what Meriem does; majority decides | bold option points + speed bonus (hidden: complicity) |
| 🔥 Hot seat (Ch 4) | one random student decides for everyone | double points for them |
| 🔍 Tap the clue (practice + 3) | tap the right spot on the picture; live dots on the projector | 250 + speed (🧠 detective) |
| ⚡ Fastest finger | one right answer | 200 + speed (🧠) |
| ⚔️ Duel | two random students face off, everyone answers | winner +300 (🧠) |
| 🔴🔵 Team battle | teams Red/Blue (assigned at join) | winning team +200 each (🧠) |
| 🕵️ "Who did it?" ×2 | secret prediction | after the twist: +500 if your first guess was Meriem (Sherlock), +200 if your last one was |
| 🤫 Secret leak | 3 random phones get “M.” | keep it = +300 (complicity) |
| 🎉 Party polls, ⚖️ jury votes | fun / discussion | no points |

Two scores per student: **🔍 points** (shown all game = detective skill + bold choices) and the hidden
**⛓ complicity** (only the points earned helping Meriem). Ending: 🧠 *Best detectives* board → the **flip** to
*Top accomplices* → awards (Best Detective, Sherlock, Main Accomplice, Whistleblower…) → charge sheets on every phone.

Rehearse without a class: remote → *Setup & rehearsal* → **+ Add 24 test bots** (bots vote, tap and answer quizzes).
Check the whole game logic in one second: `node scripts/simulate.mts` (or `… short`).

## Content

- **Running order (v3)**: `src/story/script.js` — every scene, its lines and pictures, every mini-game
  (questions, right answers, tap areas), in order. Chapter choices, outcomes and the finale text are in
  `src/story/story.js`; reusable beat builders in `src/story/beats.js`; the engine is `src/engine/engine.ts`.
- **Voices**: `public/vo/*.mp3`, generated with Microsoft neural voices. After editing story text run
  `npm run voices` (only missing lines are generated). Lines that have no file (e.g. a student's name)
  are spoken live by the browser's voice.
  Cast: narrator `en-GB-RyanNeural`, Meriem `en-US-AvaNeural`, Nour `en-US-EmmaNeural`, Sami `en-US-BrianNeural`,
  Inspector `en-GB-SoniaNeural`, Yassine `en-US-AndrewNeural`, medical examiner `en-GB-ThomasNeural` (`src/story/voice.js`).
- **Music & sound effects**: synthesized live in the browser (`src/audio/audio.ts`) — no files, no licences.
- **Scene images**: put ChatGPT PNGs in `../images/scenes/<ID>.png`, then run `npm run assets`
  (converts to small WebP files in `public/images/v`, 1920px for the projector and 1280px for phones, with a content hash in the name so browsers cache them for good; the projector downloads them all during the lobby). A picture that isn't made yet is replaced by the
  previous one, so the game always works.

## Scene images status

- 37 original scenes: done (`../images/scenes/scenes.json`).
- v3 adds **50 one-per-line shots** (`N_*` IDs): prompts in `../images/scenes/v3-shots.json`
  (27 priority-1 story lines, 23 priority-2 outcome pictures). **All 50 done**, so every story line has its own picture.
  Source PNGs aren't in git (too big); the game uses the WebP copies in `public/images/v`.
- Outfit-dependent pictures: the cake (`P3a–d`), the stairs (`PR3a–d`) and the CCTV push (`F2a–d`) have one version per party outfit, picked from the class's vote. All 12 versions exist; Meriem is no longer visible in the kitchen fight (`PR1`) or the wind shot (`N_WIND`), so no shared picture shows her in a fixed outfit.
- How they're made: a ChatGPT Free chat with R1, R4, R5, R6, R7 uploaded first (Meriem, Nour, Sami, Inspector,
  villa; Yassine described in text), then one prompt per message. A free account gives about 25 images per day.
  Run `npm run assets` after adding PNGs.
- Reference sheets: `../images/refs` (JPEG copies for uploading in `../images/refs/jpg`).
