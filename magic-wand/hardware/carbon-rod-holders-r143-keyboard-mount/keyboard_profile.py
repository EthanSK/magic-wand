"""One keyboard mount design, with separate revision outputs for each side."""
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Profile:
    folder: Path
    number: int
    hand: int  # direction from the pivot to the handle in keyboard coordinates
    mark: str
    designer: str
    split_controls: bool = False

    @property
    def revision(self):
        return f'R{self.number}'

    @property
    def output(self):
        return self.folder / 'exports'

    @property
    def geometry(self):
        return self.output / f'geometry{self.number}.json'


# The ball sleeve is interchangeable. Retain its original geometry and credit.
original = Profile(Path(__file__).resolve().parent, 143, 1, 'OPUS5.6', 'Claude Opus 5.6')
current = original
