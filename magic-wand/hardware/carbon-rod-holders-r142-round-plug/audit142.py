"""Inspect deposited plastic on the native qualification and the actual combined files."""
from pathlib import Path
import sys
import numpy as np
from PIL import Image, ImageDraw

from plate142 import CENTRE, CONTROL, CREDIT, PITCH, MARK_Y, ENVELOPE, PART, NEW, OUT, read, sha, model
from audit130 import checks, count, native_paths, verify118, program, material
from kit111 import save


def views(masks, folder, seat, freed):
    # Raster +Y upwards. White has material beneath it, amber is a step
    # out, and dark blue is the preceding layer visible through this one.
    pictures=[1,2,3,4,7,freed,freed+1,freed+2,freed+6,seat-1,seat,seat+1,seat+2,
              seat+3,len(masks)-30,len(masks)-10,len(masks)-3,len(masks)]
    sheet=Image.new("RGB",(3*320,6*264),"#141824")
    pen=ImageDraw.Draw(sheet)
    for i,k in enumerate(pictures):
        a=masks[k-1]
        b=masks[max(0,k-2)]
        tile=np.full(a.shape+(3,),[20,24,36],np.uint8)
        tile[b]=[49,99,142]
        tile[a]=[238,178,64]
        tile[a&b]=[227,243,248]
        x,y=(i%3)*320,(i//3)*264
        sheet.paste(Image.fromarray(tile[::-1]),(x,y+20))
        pen.text((x+10,y+2),f"Layer {k}",fill="white")
    sheet.save(folder/"paths.png")
    label=np.vstack([m[::-1][-70:] for m in masks[2:4]])
    img=Image.fromarray(np.where(label,0,255).astype(np.uint8))
    img.resize((img.width*3,img.height*3),Image.Resampling.NEAREST).save(folder/"label.png")


def depth_at(xy,half,locations):
    # Work in millimetres before rounding centres to the 0.1 mm overview
    # grid. Positive depth is inside a deposited path of the reported width.
    return np.concatenate([
        np.max(half[:,None]-np.linalg.norm(points[None,:,:]-xy[:,None,:],axis=2),axis=0)
        for points in np.array_split(locations,1+len(locations)//128)
    ])


def label(xy,half,lv):
    from development_mark import _letters
    from shapely import Polygon, contains_xy
    strokes=_letters(CREDIT,PITCH)
    x0,_,x1,_=strokes.bounds()
    x,y=np.meshgrid(np.arange(x0+PITCH/2,x1,PITCH),np.arange(-2,3)*PITCH)
    expected=np.zeros_like(x,dtype=bool)
    for contour in strokes.to_polygons():
        expected^=contains_xy(Polygon(contour),x,y)
    centres=np.c_[x.ravel(),y.ravel()+MARK_Y]
    hits=[]
    for k in range(1,5):
        keep=(lv==k)&(np.abs(xy[:,1]-MARK_Y)<2.5)
        actual=depth_at(xy[keep],half[keep],centres)<0.
        hits.append(int(np.sum(actual==(expected.ravel() if k>=3 else False))))
    assert min(hits)>=.98*x.size,(CREDIT,hits,x.size)
    return dict(samples=int(x.size),matches=hits)


def check_plug(rows,centre,folder):
    folder.mkdir(exist_ok=True,parents=True)
    xy=rows[:,:2]-centre
    x,y=xy.T
    r=np.linalg.norm(xy,axis=1)
    half=rows[:,3]/2
    angles=np.degrees(np.arctan2(y,x))
    lv=np.rint(rows[:,7]*5).astype(int)
    n=round((model.STEM+model.TALL)/model.LAYER)
    seat=round(model.STEM/model.LAYER)
    freed=round((model.STEM-model.ARMS)/model.LAYER)
    assert np.array_equal(np.unique(lv),np.arange(1,n+1))
    assert np.isclose(rows[-1,7],model.STEM+model.TALL)
    bounds=np.r_[(xy-half[:,None]).min(0),(xy+half[:,None]).max(0)]
    assert np.all(bounds[:2]>=ENVELOPE[:2]) and np.all(bounds[2:]<=ENVELOPE[2:]),bounds
    origin=centre+[-16.,-12.]
    masks=[]
    table=[]
    assert checks.GRID==.1
    for k in range(1,n+1):
        part=lv==k
        mask=checks.footprint(rows[part],origin,(240,320))
        join=mask & masks[-1] if masks else mask
        lost=checks.lost_islands(mask,join,origin)
        assert not lost,(k,lost)
        masks.append(mask)
        reach=float((r[part]+half[part]).max())
        table.append([k,mask.sum()*.01,join.sum()*.01,reach])
    table=np.array(table)
    np.savetxt(folder/"sections.csv",table,delimiter=",",fmt="%.5f")
    views(masks,folder,seat,freed)
    assert table[0,1]>400 and table[1,2]>250,table[:2]
    assert (table[:,2]>0).all()
    # Two layers above a continuous label backing. The notch at -X
    # leaves the free ends unconnected even on the sacrificial layer.
    mark1,mark2=[m[10:65] for m in masks[2:4]]
    assert np.mean(mark1!=mark2)<.05
    assert mark1.sum()>.35*mark1.size and mark1.sum()<.83*mark1.size
    assert not any(m[114:127,120:139].any() for m in masks[:freed])
    # No weld between the stem and the peel pad after the first layer.
    body=(lv>=2)&(lv<=4)&(r<4.)
    outside=(lv>=2)&(lv<=4)&(r>=4.)
    gap=float(np.min(r[outside]-half[outside])-np.max(r[body]+half[body]))
    assert gap>1.,gap
    # Trace the two spring walls in section on every layer. The deliberate
    # relief above them must be clear all the way to the solid back.
    for k in range(2,freed+1):
        for col in (152,156,160,164,168):
            a=masks[k-1][80:160,col]
            for side in (a[:40],a[41:][::-1]):
                changes=np.flatnonzero(np.diff(side))
                assert len(changes)==3 and changes[1]-changes[0]>=7,(k,col,changes)
                assert changes[2]-changes[1]>=4,(k,col,changes)
    for m in masks[freed:freed+round(model.GAP/model.LAYER)]:
        yy,xx=np.mgrid[-120:120,-160:160]/10
        assert not m[(xx<model.BACK-.3)&(np.hypot(xx,yy)>model.POST+.3)].any()
    # Three separate contacts. At the same Z, four intervening sectors
    # must stay below the bore radius. A continuous oversized ring fails.
    crowns=[]
    middle=(lv>=2)&(lv<=freed)&(model.STEM-rows[:,7]>model.ARMS+.70)&(rows[:,7]>=2.20)
    for a in (-model.ARM_PAD,0.,model.ARM_PAD):
        idx=middle&(np.abs(angles-a)<8)
        contact=(r+half)[idx]
        peak=float(contact.max())
        assert model.BORE+.03<peak<model.BORE+model.PAD+.13,(a,peak)
        crowns.append(round(peak,3))
    for a in (-90.,-55.,55.,90.):
        peak=float((r+half)[middle&(np.abs(angles-a)<4)].max())
        assert peak<model.BORE-.04,(a,peak)
    assert model.WIDE-.15<table[seat:,3].max()<model.WIDE+.1
    assert (np.diff(table[seat:,3])<.34).all()
    assert (np.diff(table[-8:,3])<0).all()
    # First shoulder ring. Require actual overlap with the last stem
    # perimeter all the way round, and the immediately following layer.
    backing=[]
    for k in [seat+1,seat+2]:
        outer=(lv==k)&(r>table[k-1,3]-.5)
        assert outer.sum()>240 and np.allclose(half[outer],.39,.005)
        assert len(np.unique(np.floor((angles[outer]+180.)%360/5)))==72
        previous=(lv==k-1)&(r>table[k-2,3]-.5)
        lap=depth_at(xy[previous],half[previous],xy[outer])+half[outer]
        assert lap.min()>.085,(k,lap.min())
        backing.append(round(float(lap.min()),3))
    # A 0.025 mm grid through the last five layers resolves the rounded
    # crown without aliasing away narrow overlaps between adjacent lines.
    yy,xx=np.mgrid[-.6:.61:.025,-.6:.61:.025]
    locations=np.c_[xx.ravel(),yy.ravel()]
    for k in range(n-4,n+1):
        use=(lv==k)&(r<1.3)
        assert np.min(depth_at(xy[use],half[use],locations))>0.,k
    badge=label(xy,half,lv)
    return dict(layers=n,credit=CREDIT,narrow_islands=0,least_join_mm2=round(float(table[1:,2].min()),2),
                bounds_mm=bounds.round(3).tolist(),contact_mm2=round(float(table[0,1]),2),
                label_layers=[3,4],label_cells=badge,seat_support_mm=backing,peel_mm=.2,peel_clearance_mm=round(gap,3),
                spring_layers=freed,relief_layers=round(model.GAP/model.LAYER),
                pad_radii_mm=crowns,seat_layer=seat+1,
                seat_join_mm2=round(float(table[seat,2]),2),
                seat_step_mm=round(float(table[seat,3]-table[seat-1,3]),3),
                outer_diameter_mm=round(float(table[seat:,3].max()*2),3),
                top_layer_area_mm2=round(float(table[-1,1]),2))


def audit(work):
    layout=work/"layout.3mf"
    frame=read(layout.with_suffix(".frame.json"))
    report=read(OUT/"assembly-fit.json")
    assert report["guide"]==frame["guide"]==sha(NEW)
    assert report["sha256"]==frame["parts"][PART]["source_sha256"]==sha(OUT/report["file"])
    assert frame["layout_sha256"]==sha(layout)
    assert frame["names"]==[PART,CONTROL]
    verify118.NAMES=checks.NAMES=frame["names"]
    settings=verify118.motion_settings(layout)
    result=dict(layout=sha(layout),guide=sha(NEW),physical_fit_verified=False)
    for tag in ("primary","reopened"):
        folder=work/tag
        data,rows=native_paths(folder,settings,layout,frame["names"])
        ref=data["footprint"][CONTROL]
        assert ref["layers"]==5 and 95<ref["contact_mm2"]<103,ref
        data["sections"]={PART:check_plug(rows[PART],np.array(CENTRE),folder/PART)}
        data["weight"]=count(folder/"Complete.gcode.3mf")
        print(tag, data["sections"][PART],flush=True)
        result[tag]=data
    assert result["primary"]["gcode"]==result["reopened"]["gcode"]
    assert result["primary"]["sections"]==result["reopened"]["sections"]
    save(work/"audit.json",result)


if __name__=="__main__":
    audit(Path(sys.argv[1]))
