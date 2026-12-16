# Промпт рубашки карты верса

Рубашки карт для каждого верса: героини верса тенями (контровой свет, без лиц) в полноценной сцене своего мира, мягкая розовая гамма бота, секси-энергия через позы и силуэты. Генерируем в Codex: общий блок «Стиль» + блок своего верса. Картинки-референсы НЕ прикладывать — с ними модель тянет золотую филигрань пакетов.

Запуск из PowerShell (картинка появится в `~\.codex\generated_images\<id сессии>\`):

```powershell
$codex = (Get-AppxPackage -Name OpenAI.Codex).InstallLocation + '\app\resources\codex.exe'
Get-Content prompt.txt -Raw | & $codex exec --skip-git-repo-check -s read-only -c model_reasoning_effort='"low"' -
```

## Стиль (общий для всех версов, не менять)

```
Generate ONE image with your image generation tool. Do nothing else: no files, no code, no shell commands.

Portrait image 1024x1536: the BACK of an anime trading card for the game UWU, flat and print-ready, filling the whole image edge to edge (no mockup, no table, no hands holding it, no perspective).

PALETTE — the soft UWU bot palette: soft pink #ffafd2 and rose #ed5d9c, lilac #c5afca, warm blush light, deep plum shadows #211629 / #170f20, creamy highlights #fcf2fa; a touch of warm gold sunlight. Soft and dreamy, not neon, not harsh magenta.

ART DIRECTION — a full painted anime key-visual scene (like a premium anime movie poster), sensual and confident:
- the heroines are BACKLIT figures: dark plum silhouettes against the bright sky, their faces in shadow (no facial details), but with a warm soft-pink rim light that traces their curves, hair strands and the folds of their clothes, so the outfits and body language read clearly;
- they stand firmly on a real, clearly drawn place from their world (described below), with a real painted background: sky, light, depth, atmosphere — the scene must make sense;
- sexy, flirty, self-confident energy carried by the poses: long legs, hips, flowing hair, wind in the clothes, looking over a shoulder, a hand in the hair; glamorous like a fashion shoot at golden hour — fully clothed, tasteful, nothing explicit; all characters are adults;
- painterly but clean: soft gradients in the sky, crisp edges on the figures, gentle atmospheric haze only in the far distance, a few drifting petals at most;
- a thin soft-pink single-line border with a small inset.
AVOID (these make it look AI-generated): gold filigree, ornate corners, symmetrical ornaments, wax seals, ropes, treasure chests, lens flares, bokeh balls, sparkle/particle spam, over-saturated neon, plastic shine, over-detailed noise textures, extra limbs, warped hands.
NO text, NO letters, NO numbers, NO logos, NO watermarks.
```

## Блок верса (подставить после стиля)

```
VERSE: <название>
Where they stand: <конкретное место мира верса, на чём стоят, что вокруг>.
Heroines (left → centre → right), each recognisable by silhouette:
- <героиня 1>: <причёска, силуэт одежды, предмет/способность, поза>;
- <героиня 2>: ...;
- <героиня 3>: ....
Sky and light: <время суток, что в небе, откуда свет>.
```

### Ван-Пис

```
VERSE: One Piece
Where they stand: on the wide wooden main deck of a big pirate ship sailing on open sea — polished deck planks under their heels, a carved wooden railing beside them, the tall main mast with a huge billowing cream sail and rigging ropes rising behind them, the ship's wake and sparkling sea around; far in the distance a tropical island with tall jungle cliffs and a palace on top.
Heroines (left → centre → right), each recognisable by silhouette:
- the navigator: long wavy hair blowing in the wind, short crop top and low-rise jeans, heels; leaning her back against the railing with one hip out, a slim staff resting across her shoulders, a tiny storm cloud with a little lightning bolt floating above her raised palm;
- the Pirate Empress (centre, tallest, a step forward): perfectly straight hair falling to her knees, a long open cape-coat flaring in the wind, high heels, leaning back with her chin up and one hand on her hip in a haughty "everyone falls for me" pose; a big serpent coils lazily around her and rests its head on her shoulder;
- the archaeologist: sleek long straight hair, wide-brim cowboy hat, long elegant coat, sitting on a barrel with her long legs crossed, a book on her knee, and a fan of extra graceful slender arms blooming from petals behind her shoulders.
Sky and light: golden-hour sunset behind them — a low warm sun on the horizon, soft pink and lilac clouds, the sea reflecting pink light; the sun is the backlight that rims all three figures.
```
