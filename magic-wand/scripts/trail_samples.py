#!/usr/bin/env python3
"""Build the browser's Try a trail samples from the native renderer.

Run from build_receiver.sh, or run python3 scripts/trail_samples.py before
serving Debug from a source checkout on a Mac. No Receiver launch, live
pointer, device, microphone or desktop capture. — GPT-6.3 Astra
"""
from pathlib import Path
import argparse
import shutil
import subprocess
import tempfile

ROOT = Path(__file__).resolve().parents[1]
SOURCES = ROOT / 'receiver/Sources'


def render(destination: Path) -> None:
    # Compile only the isolated renderer used by the native trail replay
    # tests. Compiling main.swift would include app startup and a device lock.
    with tempfile.TemporaryDirectory(prefix='wand-samples-') as scratch:
        folder = Path(scratch)
        source = folder / 'main.swift'
        source.write_text(renderer() + Path(__file__).with_suffix('.swift').read_text())
        # WandIvy resolves its real leaf atlas relative to Bundle.main.
        shutil.copyfile(ROOT / 'receiver/SpellArt/Ivy.png', folder / 'Ivy.png')
        tool = folder / 'samples'
        subprocess.run(['swiftc', str(source), '-o', str(tool)], check=True)
        destination.mkdir(parents=True, exist_ok=True)
        subprocess.run([str(tool), str(destination.resolve())], check=True)


def renderer() -> str:
    def swift(name):
        return (SOURCES / f'Wand{name}.swift').read_text()

    settings = swift('Settings')
    loops = swift('Circling')
    wheel = swift('PointerControl')
    trails = swift('CircleOverlay')
    # Leave the live overlay and its input-only conformance out of the exporter.
    ink = trails[trails.index('final class WandPointerTrail {'):]
    ink = ink.replace('extension WandPointerTrail: WandPointerFeedback {}', '')
    # Use WandPaintedLight's own initial seed for a reproducible comparison.
    # Only this build fixture skips the random seed used for real gestures.
    reseed = 'seed = UInt32.random(in: .min ... .max)'
    if ink.count(reseed) != 1:
        raise ValueError('Check the native trail sample seed')
    ink = ink.replace(reseed, '')
    return '\n'.join([
        'import AppKit\nimport QuartzCore',
        # Include the same typed scroll output, without the mouse event dispatcher.
        wheel[wheel.index('struct WandScrollOutput {'):wheel.index('// Visuals listen to posted input.')],
        settings[settings.index('struct WandTrailMix:'):settings.index('enum WandLineColour:')],
        loops[loops.index('struct WandRoughLoops {'):loops.index('struct WandSubjectLoops {')],
        ink, swift('SpellForms'), swift('OrbitEffects'), swift('Cosmos'), swift('Ivy'), swift('TrailLab'),
        swift('TrailTester'), swift('ElementalSpells'), ''
    ])


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path,
                        default=ROOT / 'hardware/xiao-wand-dashboard/trail-samples.noindex')
    render(parser.parse_args().output)
