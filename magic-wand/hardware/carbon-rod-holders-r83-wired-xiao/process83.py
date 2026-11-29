"""Read-only profile/owner comparison for the combined R83 trial. No slicing or sending."""
import argparse
import hashlib
import json
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile

HARDWARE = Path(__file__).resolve().parent.parent
XIAO = HARDWARE / 'carbon-rod-holders-r42-lower-diagonal/exports/print-jobs/xiao/R42-xiao-reopened.gcode.3mf'
CLICK = HARDWARE / 'carbon-rod-holders-r82-click-retainer/exports/OP1-hinge.gcode.3mf'
GLOBAL = ('printer_model','nozzle_diameter','curr_bed_type','filament_type','filament_settings_id',
          'layer_height','initial_layer_print_height','nozzle_temperature','nozzle_temperature_initial_layer',
          'textured_plate_temp','textured_plate_temp_initial_layer','filament_flow_ratio',
          'filament_max_volumetric_speed','filament_retraction_length','filament_retraction_speed',
          'z_hop','z_hop_types','timelapse_type','enable_prime_tower','enable_support','brim_type',
          'close_fan_the_first_x_layers','overhang_fan_speed','prime_tower_width','prime_tower_brim_width','prime_tower_enable_framework','prime_tower_rib_width',
          'prime_tower_extra_rib_length','prime_tower_rib_wall','prime_tower_max_speed','wipe_tower_x','wipe_tower_y')
OBJECT = ('wall_loops','brim_type','brim_width','brim_object_gap','enable_support','sparse_infill_density',
          'initial_layer_speed','outer_wall_speed','inner_wall_speed','outer_wall_acceleration','bridge_speed',
          'wall_generator','min_bead_width')
EXPECTED = {'XIAO_Rod_Holder','XIAO_Near_Keeper','Cable_Clip_12_Wire','OP1_Lid_Stop','Pin_Clip','Pin_Clip_Spare'}


def extract(path):
    with ZipFile(path) as archive:
        config = json.loads(archive.read('Metadata/project_settings.config'))
        settings = ET.fromstring(archive.read('Metadata/model_settings.config'))
        objects = {}
        owner_names={}
        for owner in settings.findall('object'):
            metadata = {m.get('key'):m.get('value') for m in owner.findall('metadata')}
            name = metadata['name']
            assert name not in objects,name
            owner_names[owner.get('id')]=name
            objects[name] = {'effective_options':{k:metadata.get(k,config.get(k)) for k in OBJECT}, 'layer_ranges':[]}
        range_file = 'Metadata/layer_config_ranges.xml'
        ranges = ET.fromstring(archive.read(range_file)) if range_file in archive.namelist() else ET.Element('objects')
        for obj in ranges.findall('object'):
            model=ET.fromstring(archive.read('3D/3dmodel.model'))
            build=model.find('{*}build')
            name=owner_names[build[int(obj.get('id'))-1].get('objectid')]
            objects[name]['layer_ranges'] = [
                [r.get('min_z'),r.get('max_z'),{s.get('opt_key'):s.text for s in r.findall('option')}]
                for r in obj.findall('range')]
        gcode = archive.read('Metadata/plate_1.gcode')
        lines = gcode.decode().splitlines()
        start = next(i for i,s in enumerate(lines) if s.strip() in ('; CHANGE_LAYER',';LAYER_CHANGE'))
        def temperatures(until):
            target = {'nozzle':None, 'bed':None}
            for line in lines[:until]:
                words=line.partition(';')[0].split()
                if not words:continue
                key={'M104':'nozzle','M109':'nozzle','M140':'bed','M190':'bed'}.get(words[0])
                if key:
                    for word in words[1:]:
                        if word.startswith('S'):target[key]=float(word[1:])
            return target
        return dict(native_gcode_sha256=hashlib.sha256(gcode).hexdigest(),
                    first_layer_targets_c=temperatures(start),ending_targets_c=temperatures(len(lines)),
                    global_options={k:config.get(k) for k in GLOBAL},objects=objects)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('candidate',nargs='?',type=Path)
    args=p.parse_args()
    xiao,click=extract(XIAO),extract(CLICK)
    assert not (xiao['objects'].keys() & click['objects'].keys())
    owners=xiao['objects']|click['objects']
    assert owners.keys()==EXPECTED
    if args.candidate is None:
        print(json.dumps({'xiao_baseline':xiao,'click_baseline':click},indent=2))
        return
    candidate=extract(args.candidate)
    # The strap's two new unsupported layers intentionally run more slowly.
    # Bind the complete override, require that the other owner settings match.
    from strap83 import first_strap_layers
    keeper='XIAO_Near_Keeper'
    added=candidate['objects'][keeper]['layer_ranges'][-1]
    canonical=first_strap_layers(float(added[0]))
    assert all(abs(float(added[i])-float(canonical[i]))<.0001 for i in (0,1)) and added[2]==canonical[2] and float(added[0])>=.6,added
    owners[keeper]['layer_ranges'].append(added)
    holder='XIAO_Rod_Holder'
    expected=owners[holder]['layer_ranges']
    assert abs(float(expected[0][0]))<.0001 and abs(float(expected[0][1])-.6)<.0001
    expected[0][1]=candidate['objects'][holder]['layer_ranges'][0][1]
    assert abs(float(expected[0][1])-.4)<.0001
    holder_add=candidate['objects'][holder]['layer_ranges'][-1]
    canonical=first_strap_layers(.4)
    assert all(abs(float(holder_add[i])-float(canonical[i]))<.0001 for i in (0,1)) and holder_add[2]==canonical[2]
    expected.append(holder_add)
    assert click['global_options']['close_fan_the_first_x_layers']==['3']
    click['global_options']['close_fan_the_first_x_layers']=['2']
    problems=[]
    for key,expected in [('objects',owners),('global_options',click['global_options']),
                         ('first_layer_targets_c',{'nozzle':245.,'bed':60.}),('ending_targets_c',{'nozzle':0.,'bed':0.})]:
        if candidate[key]!=expected:
            if isinstance(expected,dict):
                for name in sorted(expected.keys()|candidate[key].keys()):
                    if candidate[key].get(name)!=expected.get(name):
                        problems.append({'field':key+'.'+name,'expected':expected.get(name),'observed':candidate[key].get(name)})
            else:problems.append({'field':key,'expected':expected,'observed':candidate[key]})
    print(json.dumps({'candidate':args.candidate.name,'native_gcode_sha256':candidate['native_gcode_sha256'],
                      'matches_donor_process':not problems,'differences':problems},indent=2))
    raise SystemExit(bool(problems))

if __name__=='__main__':main()
