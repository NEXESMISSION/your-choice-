# Nobody Saw Anything

A live, interactive criminal-law thriller for an Introduction to Law class. The projector tells the story,
students join on their phones (QR code, name + selfie), vote, play mini-games, and find out at the end that
the class was covering for the killer all along.

- `game/`: the web app (Vite + React + TypeScript, Supabase Realtime). See [game/README.md](game/README.md)
  for running, rehearsing, deploying and how a session plays.
- `images/`: the image prompt packs (`scenes/*.json`) and the cast reference sheets (`refs/jpg`).
- `nobody-saw-anything-explainer.html`: the original story explainer and script.

Pushing to `main` deploys to Vercel automatically.
