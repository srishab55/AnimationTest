# For Yashi 🌸

A little website where thousands of flowers drift in from all around the screen
and settle into place to form her photo.

**Things to try:**
- **Move the cursor** — a trail of petals follows, and the flowers part around it
- **Click / tap anywhere** — a burst of hearts
- **📷 photo** — morph between the two photos
- **♡ heart** — the whole portrait gathers into a glowing heart
- **✿ flowers / ● particles** — switch the style of the marks
- **✿ again** — replay the bloom
- The line under her name gently rotates through several love notes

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
  loveNotes: [                       // these rotate under her name
    "every petal here is a little piece of my heart",
    "you are my favourite hello and my hardest goodbye",
    // ...add your own
  ],
  ...
};
```

## Add music (optional)

Drop a song named `music.mp3` into the `assets/` folder. A small ♪ button
appears once the photo forms — click it to play.

## Swap / add a photo

There are two photo "slots" (slot 1 and slot 2 — the 📷 button toggles between
them). To replace one:

```sh
python3 assets/rebuild-image.py <your-photo> 0 <slot>
# e.g. slot 1:  python3 assets/rebuild-image.py assets/new.jpg 0 1
# e.g. slot 2:  python3 assets/rebuild-image.py assets/new.jpg 0 2
```

This bakes in the correct orientation, strips metadata, resizes, and rebuilds
that slot's `image-data*.js`. If the photo still comes out turned, replace the
`0` with a rotation in degrees (counter-clockwise), e.g. `... 90 2`.

Needs Python with Pillow: `pip3 install Pillow`.

## Files

- `index.html` — page + message + buttons
- `style.css` — the romantic styling
- `main.js` — the flower-particle engine (edit `CONFIG` here)
- `assets/image-data.js`   — embedded photo 1 (auto-generated)
- `assets/image-data-2.js` — embedded photo 2 (auto-generated)
- `assets/yashi_cw.jpg`, `assets/yashi2.jpg` — the orientation-corrected photos
- `assets/original.jpg` — the untouched original (slot 1)
