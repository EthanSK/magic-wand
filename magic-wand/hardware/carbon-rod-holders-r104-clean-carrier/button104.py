"""Press the actual sliced paddle over the OP1 switch. Assume circular track widths."""
import sys
from pathlib import Path
import json
import numpy as np
from zipfile import ZipFile
from plate104 import OUT,write_json
from guide104 import PRIOR,sha
from check103 import d
from audit103 import q


def press(path):
    with ZipFile(path) as z:
        pts,names,_=q.extrusion_points(z.read('Metadata/plate_1.gcode').decode(),.035)
    # Keep the full volume of each bead. Height is measured downwards
    # from the gold touch face, which sits flush with the new lip.
    x,y,z=107-pts[:,0],pts[:,1]-53,20.97-pts[:,7]
    i=(abs(x)<9)&(abs(y)<11)&(z<19.65)
    x,y,z,r=x[i],y[i],z[i],pts[i,3]/2
    aux=np.isin(pts[i,5],[n for n,v in enumerate(names) if v.startswith(('Support','Brim','Skirt'))])
    mat=np.array(d.base.stock._INV)
    def board(y1,z1):
        return mat @ np.vstack([x,y1,z1,np.ones_like(x)])
    u,v,h=board(y,z)
    act=(abs(u)<1.20)&(abs(v)<.40)&~aux
    assert act.any()
    tip=h[act].min()
    loc=act&(h<=tip+.005)
    rows=[]
    for angle in np.linspace(0,.992,17):
        a=np.deg2rad(angle)
        ys=42.9+(y-42.9)*np.cos(a)-(z-12.7)*np.sin(a)
        zs=12.7+(y-42.9)*np.sin(a)+(z-12.7)*np.cos(a)
        u,v,h=board(ys,zs)
        # The viewer's switch box is solid even under the button.
        # Only exclude the 2.90 x 1.20 mm shadow of the moving plunger.
        top=(np.hypot(np.maximum(abs(u)-2.9,0),np.maximum(abs(v-1.95)-6.4,0))<=r+.005)
        rim=top&((abs(u)+r>1.45)|(abs(v)+r>.60))
        # The lowest surface of each deposited line is the closed end of a layer.
        # Allow for rotation of the radial extent of each line too.
        floor=h-r*np.sin(a)
        residual=floor[rim&~aux]-17.50
        rows.append([round(float(angle),4),round(float(residual.min()),4),
                     round(float((floor[loc]-18.35+46.719*np.sin(a)).min()),4),
                     int(np.sum(top&aux&(floor<17.55)))])
    stats=dict(input_sha256=sha(path),tip_height=float(tip),tip_width_along_button=float((u[loc]+r[loc]).max()-(u[loc]-r[loc]).min()),
               case_margin_mm=min(m[1] for m in rows),button_gap_mm=[min(m[2] for m in rows),max(m[2] for m in rows)],
               auxiliary_samples_at_case=max(m[3] for m in rows))
    print(path.name,stats,flush=True)
    return stats


if __name__=='__main__':
    base=Path(sys.argv[1])/'pair'
    data={'previous':press(next((PRIOR/'print').glob('*print-only.3mf')))}
    for which,folder in [('primary',base),('reopened',base/'reopened')]:
        data[which]=press(folder/'OP1-hinge.gcode.3mf')
    write_json(OUT/'button.json',data)
