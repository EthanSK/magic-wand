"""One editable end-plug fixture for qualifying a spare-space addition. No Send."""
from pathlib import Path
from xml.etree import ElementTree as ET
from zipfile import ZipFile, ZipInfo, ZIP_DEFLATED
import sys
import numpy as np
from design142 import OUT, NEW, PART, LABEL, REVISION, model, read, sha
from plate141 import LAYOUT as NORMAL
from plate131 import SOURCE, checks, r108, r110, from_solid
from plate135 import rounded, variant
from kit111 import save, unpack, write, save_frame, pair, metaval, PROFILE, reslice

CREDIT = f"{model.AUTHOR.replace(' ', '').upper()} {REVISION}"
# A binary fraction keeps shallow letter corners in place when the
# slicer centres and re-exports the mesh at single precision.
PITCH = 39. / 64.
MARK_Y = -8.25
# Leave room between all four edges of the removable support and the
# approved box. The print never asks the holder or tower to move.
ENVELOPE = [-15., -11.3, 15., 11.3]
CENTRE = (85.5, 96.)
CONTROL = "Test_only_10mm_square"


def pad(build):
    # Only the narrow lead touches the single peel layer. Keep the split and the skin side clear.
    limit = model.M.cube([28.,21.5,2.],center=True)
    ring = model.foot() ^ limit
    badge = rounded(-14.65,MARK_Y-2.45,14.65,MARK_Y+2.45,.65).extrude(.8)
    support = ring + badge
    args = dict(label=CREDIT,center=(0.,MARK_Y,.8),pitch=PITCH,depth=.4,backing_mm=.4)
    assert variant(support,build="manufacturer",**args) is support
    return variant(support,build=build,**args)


def prepared():
    report = read(OUT/"assembly-fit.json")
    assert report["guide"] == sha(NEW) and report["sha256"] == sha(OUT/report["file"])
    clean = r108.load(OUT/report["file"])
    body = r110.on_grid(clean.transform(model.PRINT))
    printed = r108.load(OUT/f"{model.NAME}-print.stl")
    assert np.allclose(body.bounding_box(),printed.bounding_box(),atol=1.e-4)
    assert abs(printed.volume()-body.volume()) < .001
    base = pad("development")
    # The letters are in the disposable edge, never in either working surface.
    contact = body ^ base
    assert contact.volume() > 0 and contact.bounding_box()[5] <= model.LAYER+.001
    assert (body ^ (pad("manufacturer")-base)).volume() == 0.
    ready = r110.on_grid(body + base)
    assert ready.status()==model.mf.Error.NoError and len(ready.decompose())==1
    r110.tight(PART,ready)
    return ready


def fixture(dest):
    assert not (dest/"layout.3mf").exists()
    dest.mkdir(parents=True,exist_ok=True)
    # Use a 10 mm square as a control so Studio labels each deposit.
    # The stock manifest offers only the plug. The test square never
    # transfers from this qualification fixture to the actual print.

    assert sha(SOURCE)==read(SOURCE.with_suffix(".frame.json"))["layout_sha256"]
    assert sha(NORMAL)==read(NORMAL.with_suffix(".frame.json"))["layout_sha256"]
    data,mesh,settings,bands = unpack(SOURCE)
    with ZipFile(NORMAL) as z:
        data[PROFILE] = z.read(PROFILE)
    plate=settings.find("plate")
    pair.put(plate,"plater_name",LABEL+" · Fit check")
    obj,other=settings.findall("object")
    assert metaval(obj,"name")=="Lower_Grip"
    assert metaval(other,"name")=="DFR_Clip_Left"
    root=mesh.find("{*}resources")
    build=mesh.find("{*}build")
    sid,rid="142","143"
    leaf,=obj.findall("part")
    old_id=obj.get("id")
    for el,tag,key in [(build,"{*}item","objectid"),(settings.find("assemble"),"assemble_item","object_id")]:
        for node in el.findall(tag):
            if node.get(key)==old_id:
                node.set(key,rid)
    for node in plate.findall("model_instance"):
        if metaval(node,"object_id")==old_id:
            for key in ("object_id","identify_id"):
                pair.put(node,key,rid)
    assert len(plate.findall("model_instance"))==len(build)==2
    shape=prepared()
    child=root.find("{*}object[@id='%s']"%leaf.get("id"))
    group=root.find("{*}object[@id='%s']"%old_id)
    assert group.find("{*}components/{*}component").get("objectid")==leaf.get("id")
    group.find("{*}components/{*}component").set("objectid",sid)
    for entry,config,ident in [(child,leaf,sid),(group,obj,rid)]:
        entry.set("id",ident)
        config.set("id",ident)
        pair.put(config,"name",PART)
        if entry.get("name"):
            entry.set("name",PART)
    if (stat:=leaf.find("mesh_stat")) is not None:
        stat.set("face_count",str(shape.num_tri()))
    from_solid(child,shape,mesh.tag.split("}")[0]+"}")
    for key,value in (("outer_wall_speed",28),("inner_wall_speed",40),("overhang_totally_speed",9),
                      ("overhang_4_4_speed",9),("top_surface_speed",22)):
        pair.put(obj,key,str(value))
    placement=np.eye(4)
    placement[:2,3]=CENTRE
    build[0].set("transform"," ".join(map(str,placement[:3].T.flatten())))
    # A reference island of known area distinguishes single-object
    # Studio exports (no object IDs) from the real multi-object path.
    control = other.find("part")
    for node in (other,control):
        pair.put(node,"name",CONTROL)
        block=root.find("{*}object[@id='%s']"%node.get("id"))
        if block.get("name"):
            block.set("name",CONTROL)
    square=model.M.cube([10.,10.,1.]).translate([-5.,-5.,0.])
    from_solid(block,square,mesh.tag.split("}")[0]+"}")
    bands.clear()
    for n in (1,2):
        item=ET.SubElement(bands,"object",id=str(n))
        region=ET.SubElement(item,"range",min_z="0.4",max_z="0.8")
        ET.SubElement(region,"option",opt_key="layer_height").text="0.2"
    # Broaden just the two slow rings where the flat shoulder starts.
    ring=ET.SubElement(bands[0],"range",min_z=str(model.STEM),max_z=f"{model.STEM+.4:.1f}")
    ET.SubElement(ring,"option",opt_key="layer_height").text=str(model.LAYER)
    ET.SubElement(ring,"option",opt_key="outer_wall_line_width").text="0.78"
    ET.SubElement(ring,"option",opt_key="outer_wall_speed").text="9"
    spec=read(OUT/"assembly-fit.json")
    transform=placement@np.vstack((model.PRINT,[0,0,0,1]))
    source=dict(source=spec["file"],source_sha256=spec["sha256"],assembly_to_machine=transform.tolist())
    control=dict(test_only=True, size_mm=[10.,10.,1.])
    frame=dict(names=[PART,CONTROL],guide=sha(NEW),parts={PART:source,CONTROL:control},development=dict(on="peel pad",credit=CREDIT))
    layout=write(dest,data,mesh,settings,bands,frame)
    save_frame(layout,frame)
    # Keep archive times out of the queue identity. This changes the
    # container alone. Validate every member, including regenerated previews.
    with ZipFile(layout) as z:
        members={n:z.read(n) for n in z.namelist()}
        assert len(members)==len(z.namelist())
    with ZipFile(layout,"w") as z:
        for n,b in members.items():
            z.writestr(ZipInfo(n),b,compress_type=ZIP_DEFLATED,compresslevel=6)
    with ZipFile(layout) as z:
        assert {n:z.read(n) for n in z.namelist()}==members
    frame=read(layout.with_suffix(".frame.json"))
    frame["layout_sha256"]=sha(layout)
    save(layout.with_suffix(".frame.json"),frame)
    checks.NAMES=frame["names"]
    checks.check_layout(layout)
    return layout


if __name__ == "__main__":
    work=Path(sys.argv[1])
    layout=fixture(work)
    first=reslice(layout,work/"primary")
    reslice(first,work/"reopened")
