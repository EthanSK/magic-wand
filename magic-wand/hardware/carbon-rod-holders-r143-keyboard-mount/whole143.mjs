// The complete fitted Wand from an earlier guide: every part, at its real size, in its final pose.
import {readFileSync} from 'node:fs';
import {assemblyComponents, validateGuide} from '../carbon-rod-holders/assembly/assembly-data.mjs';

const guide = validateGuide(JSON.parse(readFileSync(process.argv[2])));
const {actors, steps} = assemblyComponents(guide, true).whole.views.whole;
const pose = steps.at(-1).samples.at(-1);
const parts = {};
for (const [id, actor] of Object.entries(actors)) {
  if (!pose[id]) continue;
  const part = {...actor}, weights = [pose.morphs?.[id] ?? []].flat();
  // A wire bent all the way needs no spring data. Draw it in its fitted shape.
  const full = weights.findIndex(weight => weight === 1);
  if (part.morphFile && full === 0) {
    part.file = part.morphFile;
    delete part.morphFile;
  } else if (part.morphGeometries && full >= 0 && part.geometry) {
    part.geometry = {...part.geometry, vertices: part.morphGeometries[full].vertices};
    delete part.morphGeometries;
  } else if (weights.some(Boolean)) {
    part.weights = weights;
  } else {
    delete part.morphFile;
    delete part.morphGeometries;
  }
  parts[id] = {part, pose: pose[id]};
}
process.stdout.write(JSON.stringify(parts));
