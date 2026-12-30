"""Plan and check Wand parts from the matching assembly. Offline only. GPT-6.3 Astra."""
from argparse import ArgumentParser
from collections import Counter
from hashlib import sha256
import json
from pathlib import Path
import re
import runpy
from xml.etree import ElementTree as ET
from zipfile import ZipFile

CATALOG = Path(__file__).resolve().parents[4]/'magic-wand/hardware/carbon-rod-holders/assembly/catalog.json'
# Use the same role map as the native two-key guide. This does not import
# CAD libraries or keep a second copy of the key assembly's bill of materials.
[TWO_KEY] = CATALOG.parents[2].glob('carbon-rod-holders-r129-*/roles129.py')
PARTS = runpy.run_path(str(TWO_KEY))['PARTS']
LOCATORS = {role:part for part,role in PARTS.items() if role.endswith('_locator')}
# Only the frozen R139/R141 builders and R142 rehearsal reproduce the old
# fitted-only count. New prints of those same guides use today's normal kit.
ARCHIVED_WAND = 'archived-wand'


def xiao_spares(components, actors):
    """One spare per installed keeper plug. Never add actors to the assembly."""
    names = components['xiao']
    locks = [role for role in actors if role in ('lock_left','lock_right')]
    if not locks and not any(n.endswith('_Lock_Peg') for n in names):
        return {}
    pegs = [n for n in names if n.endswith('_Lock_Peg')]
    if (len(locks)!=2 or len(set(pegs))!=len(pegs) or len(pegs)!=len(locks)
            or 'XIAO_Rod_Holder' not in names or 'XIAO_Near_Keeper' not in names
            or not all(actors.get(k,{}).get('file') for k in ('holder','keeper',*locks))):
        raise ValueError('Match both XIAO keeper plugs to the holder and sliding keeper')
    return {name+'_Spare':name for name in pegs}


def keyboard_parts(doc):
    """The clip and ball for a Wand you already have, never part of its own kit.

    Each one must be the same named mesh the assembly shows in use. A guide from
    before the mount, or with a part left out, has no keyboard kit. — Claude Opus 5.6
    """
    names = list(doc['print_components'].get('keyboard', ()))
    actors = doc['modules'].get('keyboard',{}).get('actors',{})
    shown = [Path(actors.get(role,{}).get('file','')).name for role in ('mount','ball')]
    if not names or shown!=[name+'-assembly.stl' for name in names]:
        raise ValueError('No complete keyboard mount in this guide')
    return names


def current(catalog=CATALOG):
    """Use the exact revision selected by Wand Assembly. GPT-6.3 Astra."""
    index = json.loads(catalog.read_text())
    [path] = [v['guide'] for v in index['versions'] if v['id']==index['current']]
    return (catalog.parent/path).resolve(strict=True)


def same(expected, actual, stage='plate'):
    """Compare quantities before any conversion to sets. GPT-6.3 Astra."""
    want, got = Counter(expected), Counter(actual)
    if want != got:
        raise ValueError(f'{stage}: missing {dict(want-got)}, unexpected {dict(got-want)}')


def plan(guide, *, scope='wand', only=None, extras=()):
    """Default to the whole kit. A named subset must be requested explicitly. GPT-6.3 Astra."""
    return _plan(json.loads(Path(guide).read_bytes()), scope, only, extras)


def _plan(doc, scope, only, extras):
    """Use one assembly snapshot for the count, plug rules and receipt."""
    components = doc['print_components']
    if scope=='keys+keyboard':
        # "Everything together" joins two complete kits for one job. The
        # optional rod end belongs to the keys, never the mounted Wand.
        if only is not None:
            raise ValueError('Use the individual kit for a partial request')
        extras = list(extras)
        holder = _plan(doc,'keys',None,extras)
        mount = _plan(doc,'keyboard',None,())
        if set(holder).intersection(mount):
            raise ValueError('Overlapping key and keyboard kit labels')
        return holder[:len(holder)-len(extras)] + mount + extras
    if scope not in ('keys','wand','xiao','keyboard',ARCHIVED_WAND):
        raise ValueError('Unknown kit scope')
    if scope==ARCHIVED_WAND and doc.get('revision') not in ('R139','R141','R142'):
        raise ValueError('No fitted-only archive for this guide')
    # Reported by user, found and fixed by GPT-6.3 Astra. R137 copied a
    # shortened plate recipe that counted both separate plugs as exclusions.
    keys = components['keys']
    holder = [*keys, *components['battery']]
    full = [*holder, *components['xiao'], *components['cable']]
    extra_names = list(extras)
    # The rounded rod plug goes with the next print once. Neither it nor
    # the sleeve trials can replace a required fitting or become recurring.
    allowed = [*components.get('grip', ()), *components.get('plug', ())]
    if scope=='keyboard':
        # The mounted Wand leaves off the grip and rounded plug, so neither can
        # ride along on this plate.
        full, allowed = keyboard_parts(doc), []
    if Counter(extra_names)-Counter(allowed) or set(extra_names).intersection(full):
        raise ValueError('Use only the optional grips or rod plug from this assembly')
    if only is not None:
        # Some archived guides deliberately describe one replacement only.
        # They are never evidence of a complete key holder.
        requested = list(only)
        if not requested or Counter(requested)-Counter(full):
            raise ValueError('Name the explicit partial request in the matching assembly')
        return requested + extra_names
    if scope=='keyboard':
        return full
    # The XIAO holder's "plugs" lock its sliding keeper. These spares are
    # independent of the two OP1 plugs and the optional lower rod end.
    if scope!='keys':
        actors = doc['modules'].get('xiao',{}).get('actors',{})
        spares = xiao_spares(components,actors)
        if scope=='xiao':
            if not spares or len(components['xiao'])!=4:
                raise ValueError('No complete two-plug XIAO kit in this guide')
            return [*components['xiao'], *spares, *extra_names]
        if scope!='wand':
            spares = {}
    if not keys:
        raise ValueError('No key assembly in this guide')
    roles = {k for m in doc['modules'].values() for k in m['actors']}
    if roles.intersection(LOCATORS):
        for role, part in LOCATORS.items():
            if role not in roles or keys.count(part)!=1:
                raise ValueError(f'Guide needs one {part} for {role}')
    # Reject a truncated guide as well as a truncated plate. Pin_Clip and
    # its spare deliberately share one actor. The pack slides into the newer
    # carrier directly, so its old lift bar and gate no longer have actors.
    mounted = doc['modules'].get('press',{}).get('actors',{})
    paired = 'Long_Hinge_Holder' in keys or (set(mounted) >= {'carrier','hinge_pin','switch_0','switch_2'}
                                            and 'switch_1' not in mounted and 'switch_3' not in mounted)
    if paired:
        fixed = {'gate','paddle_stop'}
        for part,role in PARTS.items():
            if role in fixed and role not in mounted:
                if part in keys:
                    raise ValueError(f'Stale fitting {part} has no installed role')
                continue
            if not mounted.get(role,{}).get('file') or keys.count(part)!=1:
                raise ValueError(f'Need one {part} for installed role {role}')
        if 'battery_rails' in mounted and keys.count('Battery_Rails')!=1:
            raise ValueError('Missing removable battery rails')
    if scope=='keys':
        requested = holder
    else:
        if not components['xiao'] or not components['cable']:
            raise ValueError('Incomplete full Wand guide. Reconcile the XIAO and cable fittings first.')
        if paired:
            for group, parts in (('xiao', ('holder','keeper','lock_left','lock_right')), ('cable', ('clip',))):
                actors = doc['modules'][group]['actors']
                names = components[group]
                if len(names)!=len(parts) or len(set(names))!=len(parts) or not all(
                        actors.get(role,{}).get('file') for role in parts):
                    raise ValueError(f'Full kit needs one printed part for each fitted {group} role')
        requested = full + list(spares)
    return requested + extra_names


def deposition(raw, ids, *, peel_plugs=()):
    """Require labelled wall moves with positive relative extrusion, beyond a pad. GPT-6.3 Astra."""
    active = pending = None
    layer = 0
    wall = False
    relative = False
    seen = {i:set() for i in ids}
    for line in raw.splitlines():
        if line.startswith('M83'):
            relative = True
        elif line.startswith('M82'):
            relative = False
        if line.startswith('; CHANGE_LAYER'):
            layer += 1
        elif line.startswith('; OBJECT_ID:'):
            # Bambu announces the next id before closing the preceding object.
            if pending is not None:
                raise ValueError('Overlapping object labels')
            pending = line.split()[-1]
        elif line.startswith('; start printing object, unique label id:'):
            if active is not None:
                raise ValueError("Unclosed object")
            active = line.split()[-1]
            if active!=pending or active not in seen:
                raise ValueError(f'Unexpected object id {active}')
            pending, wall = None, False
        elif line.startswith('; stop printing object, unique label id:'):
            if line.split()[-1]!=active:
                raise ValueError('Mismatched end of object')
            active = None
        elif active is not None and line.startswith('; FEATURE:'):
            feature = line[10:].strip()
            if ids[active] in peel_plugs and feature.startswith(('Brim','Raft','Support')):
                raise ValueError(f'Check XIAO plug cleanup for {ids[active]}: {feature}')
            wall = feature in ('Inner wall','Outer wall','Overhang wall')
        elif active is not None and relative and wall and line.startswith(('G1 ','G2 ','G3 ')):
            move = line.partition(';')[0]
            if ' X' in move or ' Y' in move:
                amount = re.search(r' E([+\-.0-9]+)(?: |$)',move)
                if amount and float(amount[1])>0:
                    seen[active].add(layer)
    if active is not None or pending is not None:
        raise ValueError('Unfinished object label')
    for i, layers in seen.items():
        if len(layers)<2:
            raise ValueError(f'No multi-layer model walls for {ids[i]}')
    return {i:len(v) for i,v in seen.items()}


def check(guide, archives, *, scope='wand', only=None, extras=(), receipt=None):
    """Check the exact native print files together, including split jobs. GPT-6.3 Astra."""
    source = Path(guide).read_bytes()
    doc = json.loads(source)
    expected = _plan(doc,scope,only,extras)
    spares = {}
    if only is None and scope in ('xiao','wand'):
        spares = xiao_spares(doc['print_components'],doc['modules'].get('xiao',{}).get('actors',{}))
    entries, names, layers = [], [], {}
    for file in map(Path,archives):
        with ZipFile(file) as package:
            paths = [p for p in package.namelist() if p.endswith('.gcode')]
            if paths!=['Metadata/plate_1.gcode'] or package.namelist().count('Metadata/slice_info.config')!=1:
                raise ValueError('Expected one labelled plate per file')
            [plate] = ET.fromstring(package.read('Metadata/slice_info.config')).findall('plate')
            ids = {}
            for obj in plate.findall('object'):
                i = obj.get('identify_id')
                if not i or i in ids or obj.get('skipped')!='false' or not obj.get('name'):
                    raise ValueError(f'Invalid or skipped part {obj.attrib}')
                ids[i] = obj.get('name')
            if not ids:
                raise ValueError('Empty plate')
            names.extend(ids.values())
            raw = package.read(paths[0])
            walls = deposition(raw.decode(),ids,peel_plugs={*spares,*spares.values()})
            layers.update({ids[i]:count for i,count in walls.items()})
            entries.append(dict(file=file.name,sha256=sha256(file.read_bytes()).hexdigest(),
                                gcode=sha256(raw).hexdigest(),objects=ids,wall_layers=walls))
    same(expected,names,'sliced kit')
    for spare,installed in spares.items():
        if layers[spare]!=layers[installed]:
            raise ValueError(f'Check the printed height of {spare} against {installed}')
    recorded = 'wand' if scope==ARCHIVED_WAND else scope
    verified = dict(guide=sha256(source).hexdigest(),scope='partial' if only else recorded,
                    requested=expected,plates=entries)
    if receipt is not None and verified != json.loads(Path(receipt).read_bytes()):
        raise ValueError('Guide or selected archive differs from the checked kit receipt')
    return verified


if __name__=='__main__':
    parser = ArgumentParser(description=__doc__)
    parser.add_argument('action',choices=['plan','check'])
    parser.add_argument('files',nargs='*',type=Path)
    parser.add_argument('--guide',type=Path)
    parser.add_argument('--receipt',type=Path,help='Compare the selected print files with an existing checked kit')
    parser.add_argument('--scope',choices=['keys','wand','xiao','keyboard','keys+keyboard'],default='wand')
    parser.add_argument('--only',action='append',help='Explicitly requested part, repeat for each')
    parser.add_argument('--extra',action='append',default=[],help='Selected trial sleeve or rod plug')
    args = parser.parse_args()
    guide = args.guide or current()
    opts = dict(scope=args.scope,only=args.only,extras=args.extra)
    if bool(args.files)!=(args.action=='check'):
        parser.error('Supply files with check only')
    if args.action=='plan' and args.receipt:
        parser.error('Use --receipt only with check')
    print(json.dumps(plan(guide,**opts) if args.action=='plan'
                     else check(guide,args.files,receipt=args.receipt,**opts),indent=2))
