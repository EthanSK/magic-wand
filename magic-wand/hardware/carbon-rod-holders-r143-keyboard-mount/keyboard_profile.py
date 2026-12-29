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
    # The hook opens away from you, the way the XIAO end leaves to point. Its lip
    # then has to hold the tube when the keyboard leans. — Claude Opus 5.6
    hook_away: bool = False
    # A small ledge on each jaw keeps a rubber band in place, so the joint can be
    # made firmer or looser without printing it again. — Claude Opus 5.6
    band_ledge: bool = False
    short_fork: bool = False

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
