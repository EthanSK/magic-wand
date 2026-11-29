"""Check that first-layer material in the keeper's spring slit comes away with the accessible brim."""
from pathlib import Path
import sys,json
import numpy as np
import manifold3d as mf
from working83 import r25,h,slice22,paths,KEEPER
from openings53 import read_native
from plate83 import read
from audit82 import v
folder=Path(sys.argv[1]); frame=np.asarray(read(folder/'layout.frame.json')['parts'][KEEPER]['assembly_to_machine'])
arc=folder/v.ARCHIVE; pts,fs=read_native(arc)
xyz=pts[:,:2]
keep=(np.isclose(pts[:,7],.2)&(xyz[:,0]>110)&(xyz[:,0]<159)&(xyz[:,1]>128)&(xyz[:,1]<168))
q=pts[keep];b=q[:,5]==fs.index('Brim')
brim=slice22.START.bead_footprints(paths,q[b,:2],q[b,3])
permanent=slice22.START.bead_footprints(paths,q[~b,:2],q[~b,3])
t=r25.old_latch
slit=h.box(t.ROOT_X+.2,t.TIP_X-.2,t.TY0-.45,t.TY0-.15,10.80,11.92).transform(frame[:3]).slice(.1)
trim=slit^brim
rows=[]
for piece in brim.decompose():
 hit=piece^slit
 if hit.area()<.005:continue
 lo,hi=0.,1.
 for _ in range(12):
  mid=(lo+hi)/2
  if (hit.offset(mid)^permanent).area()>1e-7:hi=mid
  else:lo=mid
 rows.append(dict(partial_slit_brim_area_mm2=round(hit.area(),4),whole_connected_brim_area_mm2=round(piece.area(),3),
      free_gap_to_permanent_near_slit_mm=round(lo,4),component_box=list(piece.bounds())))
print(rows)
(folder/'brim-release.json').write_text(json.dumps(dict(archive_sha256=v.digest(arc),components=rows),indent=2)+'\n')
