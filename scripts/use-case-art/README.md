# Use-case art

The four night scenes in the landing page's "Who it's for" section, and the GNOT coin that flies out of them. Everything
is modelled and lit in Python with Blender; there are no stock assets and no generated images.

| File | What it makes |
|---|---|
| `hackathon.py`, `team.py`, `oss.py`, `dao.py` | One scene each, rendered to a multilayer EXR with every light in its own group |
| `coin.py` | The turning GNOT coin (`gnot-coin.webp`, 24 frames) |
| `kit.py`, `gnome.py`, `env.py`, `props.py` | Shared modelling: materials, the gnome, the forest, the props |
| `post.py` | Denoise each light, then mix, bloom, mist and tone-map |
| `export.py` | Web layers: the moonlit base, then one picture per light |

## Why layers

Light is the money. Each lantern is one approval, and the prize, jar, tree or hall lights up when the template's rule is
met. The page stacks the layers with `mix-blend-mode: screen`, and `export.py` stores each one as the exact difference to
the state before it, so every step on the page matches the render of that step.

Eyes are not in the render. `components/landing/use-case-scene.tsx` draws them, because they blink, smile and follow the
pointer.

## Render again

Needs Python 3.13, `ffmpeg` with libaom, and about 45 minutes on two CPU cores. On a headless Linux server, Blender also
needs `libsm6` and `libice6`.

```bash
python3.13 -m venv .venv
.venv/bin/pip install bpy==5.3.1 OpenEXR scipy pillow
mkdir -p out
for scene in hackathon team oss dao; do
  .venv/bin/python scripts/use-case-art/$scene.py out/$scene.exr 100 96   # size in percent, samples
done
.venv/bin/python scripts/use-case-art/export.py out public/landing/scenes
.venv/bin/python scripts/use-case-art/coin.py out public/landing/scenes/gnot-coin.webp
```

`export.py` prints a `blur` string and the `cast` eye positions for each scene. If a scene changed, paste them into
`SCENES` in `components/landing/use-case-scene.tsx`.
