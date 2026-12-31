"""Makes fonts/ClipAideEmoji-Regular.ttf from Noto Color Emoji: python make-emoji-font.py Noto-COLRv1.ttf

The emoji of Noto have soft changes of colour that FFmpeg's text engine cannot draw. This gives every shape one colour,
so that the browser and FFmpeg draw the same shapes. Pairs of people with two skin tones are left out to save space.
Noto-COLRv1.ttf comes from github.com/googlefonts/noto-emoji. Its licence allows changes under another name. Needs fontTools.
"""
import sys
from pathlib import Path
from fontTools.colorLib.builder import buildCOLR, buildCPAL
from fontTools.feaLib.builder import addOpenTypeFeaturesFromString
from fontTools.fontBuilder import FontBuilder
from fontTools.misc.arrayTools import sectRect
from fontTools.misc.transform import Identity
from fontTools.pens.boundsPen import BoundsPen
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.pens.transformPen import TransformPen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from fontTools.ttLib import TTFont
from fontTools.ttLib.tables.otTables import CompositeMode

EM = 512
SPECK = 12
source = TTFont(sys.argv[1])
colr = source["COLR"].table
palette = [tuple(c / 255 for c in (color.red, color.green, color.blue, color.alpha)) for color in source["CPAL"].palettes[0]]
glyphs = source.getGlyphSet()
scale = EM / source["head"].unitsPerEm


def flat(paint):
    """The one colour that stands for a paint."""
    name = paint.getFormatName()
    if name == "PaintSolid":
        *rgb, alpha = palette[paint.PaletteIndex]
        return (*rgb, alpha * paint.Alpha)
    if hasattr(paint, "ColorLine"):
        stops = [(s.StopOffset, *palette[s.PaletteIndex][:3], palette[s.PaletteIndex][3] * s.Alpha) for s in paint.ColorLine.ColorStop]
        if len(stops) == 1:
            return stops[0][1:]
        edges = [min(max(s[0], 0), 1) for s in stops]
        weights = [0.0] * len(stops)
        weights[0], weights[-1] = edges[0], 1 - edges[-1]
        for i in range(len(stops) - 1):
            half = (edges[i + 1] - edges[i]) / 2
            weights[i] += half
            weights[i + 1] += half
        alpha = sum(w * s[4] for w, s in zip(weights, stops)) / (sum(weights) or 1)
        seen = sum(w * s[4] for w, s in zip(weights, stops)) or 1
        return (*(sum(w * s[4] * s[n] for w, s in zip(weights, stops)) / seen for n in (1, 2, 3)), alpha)
    return flat(paint.Paint)


def layers(paint, at=Identity, dim=1.0):
    name = paint.getFormatName()
    if name == "PaintColrLayers":
        for part in colr.LayerList.Paint[paint.FirstLayerIndex : paint.FirstLayerIndex + paint.NumLayers]:
            yield from layers(part, at, dim)
    elif name == "PaintGlyph":
        *rgb, alpha = flat(paint.Paint)
        yield paint.Glyph, at, (*rgb, alpha * dim)
    elif name == "PaintComposite":
        backdrop = paint.BackdropPaint
        if paint.CompositeMode == CompositeMode.SRC_IN and backdrop.getFormatName() == "PaintSolid":
            yield from layers(paint.SourcePaint, at, dim * flat(backdrop)[3])
        elif paint.CompositeMode == CompositeMode.SOFT_LIGHT:
            # The folds of a flag, which one colour cannot show.
            yield from layers(backdrop, at, dim)
        else:
            sys.exit(f"Unknown mix {paint.CompositeMode}")
    elif hasattr(paint, "getTransform"):
        yield from layers(paint.Paint, at.transform(paint.getTransform()), dim)
    else:
        sys.exit(f"Unknown paint {name}")


paints = {record.BaseGlyph: record.Paint for record in colr.BaseGlyphList.BaseGlyphPaintRecord}
codes = {code: name for code, name in source.getBestCmap().items() if name in paints and code > 0x7F}
names = {name: code for code, name in source.getBestCmap().items()}
TONES = set(range(0x1F3FB, 0x1F400))
sequences = {}
for lookup in source["GSUB"].table.LookupList.Lookup:
    if lookup.LookupType != 4:
        continue
    for table in lookup.SubTable:
        for first, found in table.ligatures.items():
            for one in found:
                parts = [names.get(name) for name in (first, *one.Component)]
                if None in parts or one.LigGlyph not in paints or sum(part in TONES for part in parts) > 1:
                    continue
                sequences[tuple(parts)] = one.LigGlyph

order, outlines, colours, shapes, made = [".notdef"], {".notdef": TTGlyphPen(None).glyph()}, {}, {}, {}
wide = {".notdef": EM}


def add(name, glyph, width):
    order.append(name)
    outlines[name] = glyph
    wide[name] = width


def base(name):
    if name in made:
        return made[name]
    own = f"e{len(made)}"
    width = round(source["hmtx"].metrics[name][0] * scale)
    add(own, TTGlyphPen(None).glyph(), width)
    # Shapes of one colour that follow each other and do not touch become one, because a font holds 65,535 at most.
    groups = []
    for shape, at, (*rgb, alpha) in layers(paints[name]):
        if alpha < 0.02:
            continue
        pen = BoundsPen(glyphs)
        glyphs[shape].draw(TransformPen(pen, Identity.scale(scale).transform(at)))
        # Too small to be seen in a text.
        if not pen.bounds or max(pen.bounds[2] - pen.bounds[0], pen.bounds[3] - pen.bounds[1]) < SPECK:
            continue
        colour = (*(round(v, 3) for v in rgb), round(alpha, 2))
        if groups and groups[-1][0] == colour and not any(sectRect(pen.bounds, box)[0] for _, _, box in groups[-1][1]):
            groups[-1][1].append((shape, at, pen.bounds))
        else:
            groups.append((colour, [(shape, at, pen.bounds)]))
    parts = []
    for colour, members in groups:
        pen = TTGlyphPen(None)
        for shape, at, _ in members:
            record = DecomposingRecordingPen(glyphs)
            glyphs[shape].draw(record)
            record.replay(TransformPen(pen, Identity.scale(scale).transform(at)))
        glyph = pen.glyph(dropImpliedOnCurves=True)
        key = (tuple(glyph.coordinates), tuple(glyph.endPtsOfContours), bytes(glyph.flags))
        if key not in shapes:
            shapes[key] = f"s{len(shapes)}"
            add(shapes[key], glyph, width)
        parts.append((shapes[key], colours.setdefault(colour, len(colours))))
    made[name] = (own, parts)
    return made[name]


cmap = {code: base(name)[0] for code, name in codes.items()}
for code in {part for parts in sequences for part in parts} - set(cmap):
    name = f"u{code:X}"
    add(name, TTGlyphPen(None).glyph(), 0 if code in (0x200D, 0x20E3, 0xFE0F) or code > 0xE0000 else EM)
    cmap[code] = name
rules = "\n".join(f"sub {' '.join(cmap[part] for part in parts)} by {base(name)[0]};" for parts, name in sorted(sequences.items(), key=lambda item: -len(item[0])))

font = FontBuilder(EM, isTTF=True)
font.setupGlyphOrder(order)
font.setupCharacterMap(cmap)
font.setupGlyf(outlines)
font.setupHorizontalMetrics({name: (wide[name], getattr(outlines[name], "xMin", 0) if outlines[name].numberOfContours else 0) for name in order})
up, down = (round(value * scale) for value in (source["hhea"].ascent, -source["hhea"].descent))
font.setupHorizontalHeader(ascent=up, descent=-down)
font.setupNameTable({
    "copyright": "Copyright 2022 Google Inc. Changed for ClipAide: one colour for every shape.",
    "familyName": "ClipAide Emoji", "styleName": "Regular", "fullName": "ClipAide Emoji", "psName": "ClipAideEmoji-Regular",
    "licenseDescription": source["name"].getDebugName(13), "licenseInfoURL": "https://openfontlicense.org",
})
font.setupOS2(sTypoAscender=up, sTypoDescender=-down, usWinAscent=up, usWinDescent=down)
font.setupPost(keepGlyphNames=False)
print(f"{len(made)} emoji, {len(order)} glyphs, {sum(len(parts) for _, parts in made.values())} layers", flush=True)
font.font["COLR"] = buildCOLR({own: parts for own, parts in made.values()}, version=0)
font.font["CPAL"] = buildCPAL([list(colours)])
addOpenTypeFeaturesFromString(font.font, f"feature ccmp {{\n{rules}\n}} ccmp;")
target = Path(__file__).parent.parent / "fonts" / "ClipAideEmoji-Regular.ttf"
font.save(target)
print(f"{len(shapes)} shapes, {len(colours)} colours, {target.stat().st_size / 1e6:.2f} MB")
