// Render the same discrete poses used by the owning model's assembly checks.
// Use the selected guide's parts and poses. The component picker groups views
// of the same hardware without taking any parts from another version.
import { potentialKeyViews } from './keycap-concepts.mjs?v=cirque-cap-view';

import { withStockRods } from './stock-rod.mjs';
import { interpolatedPose, posesDiffer, sameTransform as same } from './rod-transitions.mjs';
import { addGripViews } from './grip-hand.mjs';
import { completeKeys, completeRod } from './rod-build.mjs';

export const identity = () => [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const translated = (x = 0, y = 0, z = 0) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];

export function sampledPose(module, index, fraction) {
  if (!Number.isInteger(index) || !module.steps[index] || !Number.isFinite(fraction)) throw new TypeError('Invalid assembly step');
  const samples = module.steps[index].samples;
  return interpolatedPose(samples, Math.max(0, Math.min(1, fraction))).pose;
}

// Milky-white Choc slim keycap (Adafruit 5737). Use the project’s 16.6 × 17.5 mm
// Choc outline, which agrees with the vendor's quarter-scale photo. The exposed
// cap height above the illustrative switch stem is a mounted-photo estimate.
// https://www.adafruit.com/product/5737
const CHOC_STEM_TOP = 8.05;
const CHOC_CAP_RISE = 3;
const CHOC_CAP_OUTLINE = [16.6, 17.5];

function chocCapGeometry(base = CHOC_STEM_TOP, top = CHOC_STEM_TOP + CHOC_CAP_RISE, skirt = .85) {
  const [halfX, halfY] = CHOC_CAP_OUTLINE.map(size => size / 2);
  const corners = (inset, z) => [
    [-halfX + inset, -halfY + inset, z], [halfX - inset, -halfY + inset, z],
    [halfX - inset, halfY - inset, z], [-halfX + inset, halfY - inset, z],
  ];
  const vertices = [
    ...corners(0, base), ...corners(0, base + skirt),
    ...corners(1.45, top), [0, 0, top - .25],
  ];
  const faces = [[0, 2, 1], [0, 3, 2]];
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    faces.push([i, j, j + 4], [i, j + 4, i + 4]);
    faces.push([i + 4, j + 4, j + 8], [i + 4, j + 8, i + 8]);
    faces.push([i + 8, j + 8, 12]);
  }
  return { vertices, faces };
}

// “Finger rest underside” is a fitted inspection pose in older guides. Keep the
// underside camera and animate the parts that actually pass the fingers, using
// this revision's own path. Never replace a guide with motion of its own.
function movingUnderside(detail, battery, key, sockets) {
  const [step] = detail.steps;
  const [rest] = step.samples;
  if (detail.steps.length !== 1 || step.samples.some(sample => posesDiffer(rest, sample))) return detail;

  if (detail.actors.battery) {
    const [insert, remove] = battery?.steps ?? [];
    if (battery?.steps.length !== 2 || !detail.actors.battery.file ||
        battery.actors.battery?.file !== detail.actors.battery.file ||
        !same(rest.battery, remove.samples[0].battery) ||
        !same(remove.samples.at(-1).battery, insert.samples[0].battery) ||
        !same(insert.samples.at(-1).battery, rest.battery)) return detail;
    return { ...detail, frameTravel: ['battery'], steps: [remove, insert].map(action => ({
      ...action, samples: action.samples.map(sample => ({ ...rest, battery: sample.battery })),
    })) };
  }

  // The earliest underside views contain only the bare carrier. Show the
  // socket approach under its arms, omitting unrelated switch and rod steps.
  if (!detail.actors.carrier?.file || detail.actors.carrier.file !== key.actors.carrier?.file) return detail;
  const ids = Object.keys(sockets);
  const steps = key.steps.filter(action => action.samples.some(sample =>
    ids.some(id => !same(sample[id], action.samples[0][id]))));
  if (!steps.length || steps.some(action => action.samples.some(sample =>
    !same(sample.carrier, rest.carrier) || ids.some(id => !sample[id])))) return detail;
  return { ...detail, frameTravel: ids, actors: { ...detail.actors, ...sockets }, steps: steps.map(action => ({
    ...action, samples: action.samples.map(sample => ({
      ...rest, ...Object.fromEntries(ids.map(id => [id, sample[id]])),
    })),
  })) };
}

export function groupKeys(modules) {
  const { key, centre, centre_shallow, centre_deep, dfr, copper, ...others } = modules;
  const seated = key.steps.at(-1).samples.at(-1);
  const sockets = Object.fromEntries(Object.entries(key.actors).filter(([id]) => id.startsWith('socket_')));
  const socketPoses = Object.fromEntries(Object.keys(sockets).map(id => [id, seated[id]]));
  const capGeometry = chocCapGeometry();
  const caps = {}, capPoses = {};
  for (const id of Object.keys(key.actors).filter(id => id.startsWith('switch_'))) {
    const capId = id.replace('switch_', 'keycap_');
    caps[capId] = { label: 'Choc keycap (reference)', color: '#e5dbc9', geometry: capGeometry };
    capPoses[capId] = seated[id];
  }
  const liftedCaps = height => Object.fromEntries(Object.entries(capPoses).map(([id, pose]) => {
    const lifted = [...pose];
    lifted[11] += height;
    return [id, lifted];
  }));
  const capFit = {
    title: 'Fit the Keycaps',
    caption: 'Line up the two pegs on each outer cap and press it straight onto its Choc stem.',
    duration: 2,
    samples: Array.from({ length: 25 }, (_, index) => ({ ...seated, ...liftedCaps(18 * (1 - index / 24)) })),
  };
  const keySteps = key.steps.map(step => ({
    ...step,
    samples: step.samples.map(pose => ({ ...pose, ...liftedCaps(18) })),
  }));

  function paddleView(module, label) {
    if (module.fitOuterKeysSeparately) return { ...module, label };
    const actors = { ...sockets, ...module.actors, ...caps };
    // The centre installation guide already carries the four seated switches.
    // Include them in the camera bounds when the keys are shown together.
    for (const id of Object.keys(actors).filter(id => id.startsWith('switch_'))) {
      actors[id] = { ...actors[id], frame: true };
    }
    const steps = module.steps.map(step => ({
      ...step,
      // The guide can lift individual keycaps to clear a loading path.
      samples: step.samples.map(pose => ({ ...socketPoses, ...capPoses, ...pose })),
    }));
    const note = 'The Choc caps use a reference shape and estimated seated height. The OP1 board, plug and switch also use estimated dimensions.';
    return { ...module, label, note, actors, steps, rotation: module.rotation ?? [.92, 0, .34] };
  }

  const fitChoc = {
    ...key, label: 'Fit Choc switches and caps', note: key.note || 'Fit the outer switches and sockets, then press on the four keycaps.',
    actors: { ...key.actors, ...caps }, steps: [...keySteps, capFit],
  };
  const views = dfr || copper ? {
    ...(dfr ? { dfr: { ...paddleView(dfr, dfr.label), note: dfr.note } } : {}), key: fitChoc,
    ...(copper ? { copper: { ...paddleView(copper, copper.label), note: copper.note } } : {}),
  } : {
    centre: paddleView(centre, 'Standard paddle'),
    centre_shallow: paddleView(centre_shallow, 'Shallow paddle'),
    centre_deep: paddleView(centre_deep, 'Deep paddle'),
    key: fitChoc,
  };
  if (!dfr && !copper) Object.assign(views, potentialKeyViews(views.centre, chocCapGeometry(18.7, 19.92, .3)));
  // Model-specific helper actions name the actors they affect. The viewer can
  // add controls from this data without knowing which parts make up a model.
  const otherKeycaps = {
    id: 'other-keycaps', hideLabel: 'Hide other keycaps', showLabel: 'Show other keycaps', actors: Object.keys(caps),
  };
  for (const [id, view] of Object.entries(views)) {
    if (!view.fitOuterKeysSeparately) {
      view.helperActions = [otherKeycaps];
      view.compareCapHeights = id !== 'key';
    }
  }
  if (others.finger_rest) {
    others.finger_rest = movingUnderside(others.finger_rest, others.battery, key, sockets);
  }
  // A guide may name the Keys entry so a detail module listed after it reads as a pair.
  // Compose the whole-rod view with the same bought cap reference as Keys.
  // Each cap follows its own switch pose throughout assembly and removal.
  if (key.actors.battery && others.battery) {
    const battery = others.battery;
    const firstRemoval = battery.steps.findIndex(step => ['Pull off the cap', 'Remove the battery'].includes(step.title));
    if (firstRemoval > 0) {
      others.battery = { ...battery, steps: battery.steps.slice(0, firstRemoval) };
      others.battery_removal = { ...battery, label: 'Remove the battery', steps: battery.steps.slice(firstRemoval) };
    }
  }
  if (others.whole?.rodMounts) {
    views.dfr = completeKeys(views.dfr, fitChoc);
    views.dfr.helperActions = [otherKeycaps];
    others.whole = completeRod(others.whole, { ...others, keys: views.dfr });
  } else if (others.whole) {
    const whole = others.whole;
    const capEntries = Object.fromEntries(Object.entries(caps).map(([id, actor]) => [`keys_${id}`, actor]));
    others.whole = {
      ...whole, actors: { ...whole.actors, ...capEntries },
      steps: whole.steps.map(step => ({ ...step, samples: step.samples.map(sample => ({
        ...sample, ...Object.fromEntries(Object.keys(caps).map(id => {
          const switchId = `keys_${id.replace('keycap_', 'switch_')}`;
          return [`keys_${id}`, sample[switchId] ?? identity()];
        })),
      })) })),
    };
  }
  const main = views.dfr ?? views.copper ?? views.centre;
  return { modules: { keys: { ...main, label: main.keysLabel ?? 'Keys' }, ...others }, views };
}

const componentFamilies = {
  key: 'keys',
  centre: 'keys',
  centre_shallow: 'keys',
  centre_deep: 'keys',
  snap_hinge: 'keys',
  pin_hinge: 'keys',
  op1_clips: 'keys',
  finger_rest: 'keys',
  wire_clips: 'keys',
  socket_backers: 'keys',
  xiao_latch: 'xiao',
  battery_latch: 'battery',
  battery_removal: 'battery',
  battery_easy: 'battery',
  battery_spacer: 'battery',
};
const componentLabels = {
  keys: 'Keys',
  xiao: 'XIAO holder',
  battery: 'Battery holder',
  cable: 'Cable clip',
};
const viewLabels = {
  snap_hinge: 'Snap hinge detail',
  pin_hinge: 'Axle assembly',
  finger_rest: 'Finger rest underside',
  xiao: 'Full assembly',
  xiao_latch: 'Keeper detail',
  battery: 'Full assembly',
  battery_latch: 'Door catch detail',
  battery_easy: 'Easier door',
  battery_spacer: 'Patterned spacer',
};

export function assemblyComponents(guide, combineKeys = false) {
  const fullLength = withStockRods(guide);
  const grouped = combineKeys ? groupKeys(fullLength.modules) : fullLength;
  const components = Object.create(null);
  for (const [id, module] of Object.entries(grouped.modules)) {
    const componentId = Object.hasOwn(componentFamilies, id) ? componentFamilies[id] : id;
    const component = components[componentId] ??= {
      label: Object.hasOwn(componentLabels, componentId) ? componentLabels[componentId] : module.label,
      defaultView: id,
      views: Object.create(null),
    };
    if (id === 'keys' && combineKeys) {
      // Keep the existing composed Choc/centre views and their ordered default.
      Object.assign(component.views, grouped.views);
      component.defaultView = Object.keys(grouped.views)[0];
    } else {
      component.views[id] = Object.hasOwn(viewLabels, id) ? { ...module, label: viewLabels[id] } : module;
    }
  }
  addGripViews(components, guide, grip => groupKeys({...fullLength.modules, grip}).modules.whole);
  for (const [componentId, viewId] of Object.entries(guide.defaultViews ?? {})) {
    const component = components[componentId];
    if (!component || !Object.hasOwn(component.views, viewId)) {
      throw new Error(`Missing default assembly view: ${componentId}/${viewId}`);
    }
    component.defaultView = viewId;
  }
  if (combineKeys) groupFittedControls(components);
  return components;
}

// Ethan checks the two-key holder in his hand. Start with the fitted part,
// then let him see the battery slide in the same frame. The build sequence
// and whole rod still start from their original unassembled CAD poses.
function groupFittedControls(components) {
  const { keys, press, battery } = components;
  const fitted = press?.views.press;
  const insert = battery?.views.battery;
  const remove = battery?.views.battery_removal;
  if (!keys?.views.dfr || !fitted || !insert || !remove ||
      Object.keys(battery.views).length !== 2 || Object.keys(press.views).length !== 1 ||
      !fitted.actors.carrier?.file || !fitted.actors.battery?.file || fitted.actors.battery.file !== insert.actors.battery?.file ||
      fitted.actors.carrier.file !== insert.actors.carrier?.file ||
      Object.keys(fitted.actors).filter(id => /^keycap_\d+$/.test(id)).length !== 2) return;

  const rest = fitted.steps[0].samples[0];
  const path = [...remove.steps, ...insert.steps];
  if (path.length !== 2 || !same(rest.battery, path[0].samples[0].battery) ||
      !same(rest.battery, path[1].samples.at(-1).battery) ||
      !same(path[0].samples.at(-1).battery, path[1].samples[0].battery) ||
      path.some(step => step.samples.some(pose => !pose.battery ||
        posesDiffer({ ...pose, battery: rest.battery }, path[0].samples[0])))) return;

  keys.label = 'Keys and battery';
  keys.defaultView = 'press';
  keys.views = {
    press: { ...fitted, label: 'Fitted keys and touchpad' },
    battery: {
      ...fitted, label: 'Remove and refit the battery', note: insert.note,
      frameBounds: undefined, frameTravel: ['battery'],
      steps: path.map(step => ({ ...step, samples: step.samples.map(pose =>
        ({ ...rest, battery: pose.battery })) })),
    },
    ...keys.views,
  };
  delete components.battery;
  delete components.press;
}

export function selectAssemblyComponent(components, requestedComponent, requestedView, combineKeys = false) {
  // Keep existing battery, removal and press bookmarks usable after grouping.
  if (!components.battery && components.keys?.views.battery &&
      (requestedComponent === 'battery_removal' ||
       (requestedComponent === 'keys' && requestedView === 'battery_removal'))) {
    return { component: 'keys', view: 'battery' };
  }
  // Grouped guides previously used component=key to mean the assembled Keys.
  const id = combineKeys && requestedComponent === 'key' ? 'keys' : requestedComponent;
  if (Object.hasOwn(components, id)) {
    const component = components[id];
    return { component: id, view: Object.hasOwn(component.views, requestedView) ? requestedView : component.defaultView };
  }
  // Older links stored the cutaway or variant directly in component.
  const legacy = Object.keys(components).find(key => Object.hasOwn(components[key].views, id));
  if (legacy) return { component: legacy, view: id };
  const first = Object.keys(components)[0];
  return { component: first, view: components[first].defaultView };
}

export function validateGuide(guide) {
  if (guide.schema_version !== 2 || guide.units !== 'mm' || !guide.modules || !Object.keys(guide.modules).length) throw new Error('Assembly guide is incomplete');
  for (const [name, module] of Object.entries(guide.modules)) {
    if (!module.label || !Object.keys(module.actors || {}).length || !module.steps?.length) throw new Error(`Missing component: ${name}`);
    if (module.rotation && (module.rotation.length !== 3 || !module.rotation.every(Number.isFinite))) throw new Error(`Invalid assembly view: ${name}`);
    for (const action of module.helperActions ?? []) {
      if (!action.id || !action.hideLabel || !action.showLabel || !action.actors?.length
          || action.actors.some(id => !Object.hasOwn(module.actors, id))) throw new Error(`Invalid helper action: ${name}`);
    }
    for (const step of module.steps) {
      if (!step.title || !step.caption || !(step.duration > 0) || !step.samples?.length) throw new Error(`Missing assembly steps: ${name}`);
      for (const sample of step.samples) {
        for (const actor of Object.keys(module.actors)) {
          if (module.stagedActors && !Object.hasOwn(sample, actor)) continue;
          const matrix = sample[actor];
          if (!Array.isArray(matrix) || matrix.length !== 12 || !matrix.every(Number.isFinite)) throw new Error(`Missing part pose: ${name}/${actor}`);
        }
        for (const [actor, weight] of Object.entries(sample.morphs ?? {})) {
          const record = module.actors[actor];
          const count = record?.morphGeometries?.length ?? (record?.morphFile || record?.morphGeometry ? 1 : 0);
          const weights = Array.isArray(weight) ? weight : [weight];
          if (!count || weights.length !== count || weights.some(value => !Number.isFinite(value) || value < 0 || value > 1)
              || weights.reduce((sum, value) => sum + value, 0) > 1 + 1e-8) throw new Error(`Invalid spring pose: ${name}/${actor}`);
        }
      }
    }
  }
  return guide;
}
