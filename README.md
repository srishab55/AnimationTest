# For Yashi 🌸

A little website where thousands of flowers drift in from all around the screen
and settle into place to form her photo. Move the cursor through them and they
scatter like petals in the wind; tap to watch it bloom again.

## Open it

Just **double-click `index.html`** — it opens in your browser and works offline.
(The photo is embedded inside `assets/image-data.js`, so nothing else is needed.)

For the smoothest experience, open it full-screen.

## Make it yours

Open `main.js` and edit the `CONFIG` block at the very top:

```js
const CONFIG = {
  eyebrow:  "for you",
  headline: "Happy Birthday, Yashi",
  subline:  "every one of these little flowers is a reason I love you",
  ...
};
```

## Add music (optional)

Drop a song named `music.mp3` into the `assets/` folder. A small ♪ button
appears once the photo forms — click it to play.

## Swap the photo

1. Put your new photo in `assets/` (e.g. `assets/new.jpg`).
2. From inside the project folder, run:

   ```sh
   python3 assets/rebuild-image.py assets/new.jpg
   ```

   This bakes in the correct orientation, strips metadata, resizes, and
   rebuilds `assets/image-data.js`. If the photo still comes out turned, add a
   rotation (degrees, counter-clockwise), e.g. `... assets/new.jpg 90`.

   Needs Python with Pillow: `pip3 install Pillow`.

## Files

- `index.html` — page + message + buttons
- `style.css` — the romantic styling
- `main.js` — the flower-particle engine (edit `CONFIG` here)
- `assets/image-data.js` — the embedded photo (auto-generated)
- `assets/yashi_cw.jpg` — the orientation-corrected photo
- `assets/original.jpg` — the untouched original
