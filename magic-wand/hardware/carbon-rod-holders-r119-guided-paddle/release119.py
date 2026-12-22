"""One paddle using R118's working support, first-layer and contact recipe."""
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

from design119 import (PADDLE, NAMES, LABEL, GUIDE, OUT, r108, read, sha, np)
from kit111 import unpack, write, save_frame, reslice, metaval
from plate111 import from_solid
from audit108 import checks

PLATE = OUT/'plate'
LAYOUT = PLATE/'layout.3mf'
KIT = 'R119-Guided-DFRobot-Touch-Paddle-A1-mini-PETG-print-only.3mf'


def compose():
    PLATE.mkdir(exist_ok=True)
    original = GUIDE.parent/'plate/layout.3mf'
    previous = read(original.with_suffix('.frame.json'))
    assert previous['layout_sha256']==sha(original)
    data, model, config, ranges = unpack(original)
    build = model.find('{*}build')
    resources = model.find('{*}resources')
    plate = config.find('plate')
    obj, = [o for o in config.findall('object') if metaval(o,'name')==NAMES[0]]
    owner = obj.get('id')
    part, = obj.findall("part[@subtype='normal_part']")
    item, = [t for t in build if t.get('objectid')==owner]
    ordinal = list(build).index(item)+1
    keep = {owner, *(node.get('id') for node in obj.findall('part'))}
    for parent,children,key in [
        (config,config.findall('object'),lambda x:x.get('id')),
        (resources,resources.findall('{*}object'),lambda x:x.get('id')),
        (build,list(build),lambda x:x.get('objectid')),
        (plate,plate.findall('model_instance'),lambda x:metaval(x,'object_id')),
        (config.find('assemble'),config.findall('assemble/assemble_item'),lambda x:x.get('object_id'))]:
        for child in children:
            if key(child) not in keep:
                parent.remove(child)
    for layer in list(ranges):
        if int(layer.get('id'))!=ordinal:
            ranges.remove(layer)
        else:
            layer.set('id','1')
    assert len(ranges)==1 and len(ranges[0])==3
    plate.find("metadata[@key='plater_name']").set('value',LABEL)
    local = np.eye(4)
    local[:3] = np.fromstring(item.get('transform'), sep=' ').reshape(4,3).T
    transform = np.linalg.inv(local) @ previous['parts'][NAMES[0]]['assembly_to_machine']
    # Keep the tip facing up. Move the whole instance, including the support mask.
    shape = r108.load(PADDLE).transform(transform[:3])
    assert abs(shape.bounding_box()[2])<.001
    node = resources.find("{*}object[@id='%s']"%part.get('id'))
    from_solid(node,shape,model.tag.split('}')[0]+'}')
    info = part.find('mesh_stat')
    if info is not None:
        info.set('face_count',str(shape.num_tri()))
    local[0,3],local[1,3] = 90.,69.
    item.set('transform',' '.join(map(str,local[:3].T.flatten())))
    frame = dict(names=NAMES,parts={NAMES[0]:dict(source='../'+PADDLE.name,
        source_sha256=sha(PADDLE),assembly_to_machine=(local@transform).tolist())})
    write(PLATE,data,model,config,ranges,frame)
    save_frame(LAYOUT,frame)
    checks.NAMES=NAMES
    checks.check_layout(LAYOUT)


if __name__=='__main__':
    work=Path(sys.argv[1])
    compose()
    first=reslice(LAYOUT,work/'primary')
    reslice(first,work/'reopened')
