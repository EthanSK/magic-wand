// Provide a direct link to the fitted click. Derive caps and socket positions
// through the normal assembly composer so the two views cannot drift.
import {readFileSync} from 'node:fs';
import {assemblyComponents,validateGuide} from '../carbon-rod-holders/assembly/assembly-data.mjs';
const source = JSON.parse(readFileSync(0,'utf8'));
const keys = assemblyComponents(validateGuide(source),true).keys.views.dfr;
const press = keys.steps.at(-1);
const actors = Object.fromEntries(Object.entries(keys.actors).filter(([id]) =>
  press.samples.some(sample=>Object.hasOwn(sample,id))));
const detail = {
  label:'Two-key click',note:keys.note,status:keys.status,
  rotation:[-.48,.10,-.14],actors,steps:[press],
  helperActions:keys.helperActions,frameBounds:[[-34,-19,-5],[34,34,25]]
};
process.stdout.write(JSON.stringify(detail));
