# Royo Studio

Steel building design studio by Royo MetalFab and Infrastructure Private Limited.
One source for the web, Windows and Android.

This repository is public. Never commit signing keys, passwords, client projects or private settings.

## Use on Windows
1. Open your Studio web address in Microsoft Edge or Google Chrome and sign in.
2. Edge: menu (…) → Apps → Install this site as an app. Chrome: the install button in the address bar.
3. Open Royo Studio from the Start menu. It also opens without internet.

Mouse wheel zooms, drag moves, Ctrl+Z undoes, Ctrl+Y redoes.

## Use on Android
Open the address in Chrome → menu → Add to Home screen → Install.
Projects in the old APK are separate: back them up there and restore them in the web version.

## Build
    npm ci
    node build.mjs          # web version in dist/, single page in out/

## Put it online (Cloudflare, free plan)
    npx wrangler login
    npx wrangler d1 create royo-studio      # paste the id into wrangler.toml
    npx wrangler d1 execute royo-studio --remote --file=server/schema.sql
    node build.mjs && npx wrangler deploy
Then add a Cloudflare Access application for the address, allowing only your email,
and set the three secrets listed in wrangler.toml. Until they are set, the site refuses everyone.

## Test
    node test/signin.mjs
