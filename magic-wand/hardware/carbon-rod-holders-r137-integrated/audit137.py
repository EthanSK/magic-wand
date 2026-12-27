"""Check the real Studio toolpaths after both the first slice and reopening."""
from pathlib import Path
import sys
import numpy as np
from design137 import NEW,OUT,before,END,PIVOT
from access137 import check_entry
import plate137 as recipe
from audit136 import verify_plate,holder,spring_check,board_coords,post,paths,read,CARRIER
from audit126 import holder as footprint


def inspect(p,kind):
    x,y,z,r=p.T
    result=footprint(p,kind,{0:0,2:0},before.CELL)
    # A 0.2 mm layer lies along the length of the holder. Include its thickness.
    effective=np.hypot(y-PIVOT[0],np.maximum(0.,abs(z-PIVOT[1])-r+.1))-.1
    pin=effective[(abs(x)>8.9)&(abs(x)<13.4)]
    if len(pin):
        result['bearing_radius_mm']=round(float(pin.min()),4)
        assert pin.min()>1.50,result
    entry=(x>END+.25-r)&(abs(y-before.CELL[1])<6.)&(abs(z-before.CELL[2])<1.95+r)
    result['cell_path']=int(entry.sum())
    assert not result['battery'] and not entry.any(),(kind,result)
    if kind=='support':
        assert not ((abs(x)<14.)&(y>25.)&(z>15.)).any()
    return result


def review(v,roles,ids,parts,folder,*,guide=NEW,reference=recipe.SOURCE,check_rod=spring_check):
    result=holder(v,roles,ids,parts,folder,inspect=inspect,diamonds=[],reference=reference,check_rod=check_rod)
    rows=v[v[:,6]==ids[CARRIER]]
    frame=parts[CARRIER]
    x,y,z=board_coords(rows,frame)
    points=rows[(x>-7)&(x<10)&(y>6)&(y<24)&(z>2.5)&(z<14)].astype(float)
    steps=read(guide)['modules']['dfr']['steps']
    g=check_entry(points,roles,np.array(frame['assembly_to_machine']),steps,np.array(post.b.board_matrix()))
    assert g['0_plug']['part']>.49 and g['3_plug']['part']>.09 and g['3_housing']['part']>.3,g
    assert all(x['support'] is None for x in g.values()),g
    result['plug_route_mm']=g
    return result


if __name__=='__main__':
    verify_plate(Path(sys.argv[1]),recipe=recipe,guide=NEW,review=review)
