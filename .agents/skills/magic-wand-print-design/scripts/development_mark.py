"""Recess a short design credit into a flat face, in mm. No file or printer I/O."""
from math import isfinite

import manifold3d as mf


# Five rows of up to five cells. Each base-32 digit is one row, top first.
# Join steps along an edge: diagonal-only contact breaks welded STL edges.
_GLYPHS = {
    "A": "75755", "B": "UIVHV", "C": "74447", "D": "UJHJU",
    "E": "74647", "F": "74644", "G": "F8B9F", "H": "55755",
    "I": "72227", "J": "11157", "K": "9BEB9", "L": "44447",
    "M": "HVLHH", "N": "HPTNH", "O": "F999F", "P": "75744",
    "Q": "F99FB", "R": "F9FAB", "S": "74717", "T": "72222",
    "U": "55557", "V": "HHRE4", "W": "HHLVH", "X": "HRERH",
    "Y": "55722", "Z": "F36CF", "0": "75557", "1": "26227",
    "2": "71747", "3": "71717", "4": "55711", "5": "74717",
    "6": "74757", "7": "71111", "8": "75757", "9": "75717",
    ".": "00001", "-": "00700",
}


def _letters(label, pitch):
    cells = []
    x = 0
    for char in label:
        if char == " ":
            x += 1
            continue
        if char not in _GLYPHS:
            raise ValueError(f"Unsupported mark character: {char!r}")
        rows = [int(bits, 32) for bits in _GLYPHS[char]]
        width = max(rows).bit_length()
        for y, row in enumerate(reversed(rows)):
            for col in range(width):
                if row & (1 << (width - col - 1)):
                    cells.append(mf.CrossSection.square((pitch, pitch)).translate(
                        ((x + col) * pitch, y * pitch)))
        x += width + 1
    if not cells:
        raise ValueError("Missing design credit")
    return mf.CrossSection.batch_boolean(cells, mf.OpType.Add).translate(
        (-(x - 1) * pitch / 2, -2.5 * pitch))


def variant(clean, *, build, label, center, backing_mm, pitch=.8, depth=.4):
    """Supply the clean solid with the marking face up (+Z) and the label centre.

    backing_mm is the minimum intact thickness required below the whole label.
    Select the location and inspect the final sliced strokes for each part.
    """
    # The development build identifies who designed the part. A factory build
    # takes the unchanged solid before engraving, never a filled-in recess.
    if build == "manufacturer":
        return clean
    if build != "development":
        raise ValueError("Specify development or manufacturer")
    if not all(isfinite(n) and n > 0 for n in (pitch, depth, backing_mm)):
        raise ValueError("Pitch, depth and remaining wall must be positive")
    x, y, z = center
    if not all(map(isfinite, center)) or not label.isascii():
        raise ValueError("Use a finite centre and a short ASCII credit")
    letters = _letters(label.strip().upper(), pitch)
    a, b, c, d = letters.bounds()
    face = mf.CrossSection.square((c-a, d-b)).translate((x+a, y+b))
    wall = face.extrude(depth + backing_mm).translate((0, 0, z-depth-backing_mm))
    above = face.extrude(depth).translate((0, 0, z))
    if (wall - clean).volume() > 1e-5 or (above ^ clean).volume() > 1e-5:
        raise ValueError("Choose a clear flat face with enough solid backing")
    cut = letters.extrude(depth + .05).translate((x, y, z-depth))
    part = clean - cut
    if (part.status() != mf.Error.NoError or part.is_empty()
            or abs(clean.volume() - part.volume() - letters.area() * depth) > 1e-5):
        raise ValueError("Incomplete design mark")
    return part
