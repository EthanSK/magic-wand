"""Prepare the key kit with both OP1 plugs and all the loose fittings."""
from pathlib import Path
import sys
from xml.etree import ElementTree as ET
from design118 import OUT, FILES, LABEL, box, NAMES
from kit111 import assemble, read, write, save_frame, unpack, metaval, pair, reslice, save
from release115 import tag, add_modifiers, set_layers
from audit108 import check, checks

PLATE=OUT/'plate'
KIT='R118-Oval-Key-Holder-and-Spares-A1-mini-PETG-print-only.3mf'


def compose(work):
    layout=assemble(PLATE,carrier=OUT/FILES['carrier'],paddle=OUT/FILES['cap'],
                    title=LABEL)
    frame=read(layout.with_suffix('.frame.json'))
    data,m,o,r=unpack(layout)
    resources=m.find(tag('resources'))
    parent=resources.find(tag('object')+"[@id='2']")
    owner=o.find("object[@id='2']")
    top=frame['parts']['Key_Carrier']['assembly_to_machine'][2][3]
    # The view from underneath puts the failed fork on the left (+X).
    # Support its flare and elbow from the open side of the assembly.
    pads={'Inner rail return':box((-16.15,-2.25,top-12.70),(-11.20,2.14,top-10.85)),
          # End below the fixed rail lip so the support can lift out.
          'Level approach':box((-21.,-.56,top-12.70),(-16.14,1.42,top-10.85)),
          'Left finger fork':box((15.70,-.64,top-14.85),(26.94,2.70,top-9.92)),
          'Left finger bend':box((12.45,1.86,top-18.95),(18.80,4.66,top-13.45))}
    add_modifiers(resources,parent,owner,pads,1180,'support_enforcer')
    set_layers(r,frame)
    build=m.find(tag('build'))
    plate=o.find('plate')
    ordinal={}
    selected=set()
    for i,obj in enumerate(o.findall('object'),1):
        name=metaval(obj,'name')
        if name not in NAMES:
            o.remove(obj)
            continue
        key=obj.get('id')
        ordinal[i]=NAMES.index(name)+1
        selected.add(key)
        if name=='Touch_Paddle':
            # Retain the broad R117 foot. The removed XIAO leaves room on
            # the right. Keep clear of the slide, which now prints too.
            pair.put(obj,'brim_width','8')
            item=build.find("{*}item[@objectid='%s']"%key)
            xf=item.get('transform').split()
            for j,offset in enumerate((12.,3.)):
                xf[9+j]=str(float(xf[9+j])+offset)
                frame['parts'][name]['assembly_to_machine'][j][3]+=offset
            item.set('transform',' '.join(xf))
    for item in list(build):
        if item.get('objectid') not in selected: build.remove(item)
    keep=selected|{part.get('id') for part in o.findall('object/part')}
    for obj in resources.findall('{*}object'):
        if obj.get('id') not in keep:resources.remove(obj)
    for instance in plate.findall('model_instance'):
        if metaval(instance,'object_id') not in selected:plate.remove(instance)
    for band in list(r):
        old=int(band.get('id'))
        if old in ordinal:band.set('id',str(ordinal[old]))
        else:r.remove(band)
    assert sorted(int(elem.get('id')) for elem in r)==list(range(1,len(NAMES)+1))
    # Five nested loops leave two small unfilled crescents directly
    # below the working face. Fill across this one shoulder layer instead.
    band=ET.Element('range',min_z='0.6',max_z='0.8')
    ET.SubElement(band,'option',opt_key='layer_height').text='0.2'
    ET.SubElement(band,'option',opt_key='wall_loops').text='1'
    r.find("object[@id='%s']"%(NAMES.index('Touch_Paddle')+1)).insert(0,band)
    frame={'names':NAMES,'parts':{k:frame['parts'][k] for k in NAMES}}
    layout=write(PLATE,data,m,o,r,frame)
    save_frame(layout,frame)
    checks.NAMES=NAMES
    checks.check_layout(layout)
    primary=reslice(layout,work/'primary')
    reslice(primary,work/'reopened')


def audit(work):
    import fixture111, bridges111
    fixture111.PLATE=bridges111.PLATE=PLATE
    bridges111.OUT=OUT
    fixture111.audit(work)
    bridges111.check(work)
    checks.NAMES=NAMES
    proof=check(PLATE,NAMES,*[work/n/'Complete.gcode.3mf' for n in ('primary','reopened')])
    save(PLATE/'measured.json',proof)


if __name__=='__main__':
    action,folder=sys.argv[1:]
    {'compose':compose,'audit':audit}[action](Path(folder))
