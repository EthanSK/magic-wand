"""Check the packaged machine paths at the post holes, bridges and seating face."""
import json
from zipfile import ZipFile
import numpy as np
from audit103 import PRINT, q, sha, footprint, GRID


def main():
    receipt=json.loads((PRINT/'print-only.json').read_text())
    file=PRINT/receipt['file']
    assert sha(file)==receipt['sha256']
    with ZipFile(file) as z:
        v,names,_=q.extrusion_points(z.read('Metadata/plate_1.gcode').decode(),.045)
    x,y,r=107-v[:,0],v[:,1]-53,v[:,3]*.5
    k=np.rint(v[:,7]*5).astype(int)
    sup=np.isin(v[:,5],[i for i,t in enumerate(names) if t.startswith('Support')])
    aux=sup|np.isin(v[:,5],[i for i,t in enumerate(names) if t.startswith(('Brim','Prime tower'))])
    out={'print_sha256':sha(file),'grid_mm':GRID,'physical_fit_verified':False}
    # Envelope of the original two-post bar including the wider ends that pass
    # through the seat first. Check the whole route from the underside.
    dr=np.hypot(np.maximum(abs(abs(x)-7.75)-1.27,0),
                np.maximum(np.maximum(24.55-y,y-27.192),0))-r
    for side,sign in [('left',-1),('right',1)]:
        around=(abs(x-sign*7.75)<2.5)&(abs(y-26)<2.5)
        assert set(range(9,17)) <= set(k[around&~aux])
        clear=float(dr[around&~aux].min())
        over=around&(dr<0)
        assert over.any() and sup[over].all() and clear>.03
        out[side+'_post']=dict(minimum_after_removal_mm=round(clear,4),
                             support_in_loading_path_layers=np.unique(k[over]).tolist())
    area=lambda a:round(float(a.sum()*GRID**2),3)
    origin=np.array([93,42])
    def scan(mask):
        return footprint(v[mask&(abs(x)<12)&(y<48)&(y>-10)],origin,(630,300))
    seat=scan((k==9)&~aux)&~scan((k==8)&~aux)
    support=scan((k==7)&sup)
    assert area(seat&support)>0 and not (seat&scan((k==8)&sup)).any()
    out['seat']=dict(new_surface_mm2=area(seat),direct_backing_mm2=area(seat&support),
                    release_gap_mm=.2)
    # The first sill layer bridges along Y. Both ends need surviving wall
    # plastic beneath them, including the cut-back edge beside the post bar.
    for side,sign in [('left',-1),('right',1)]:
        near=(x*sign>8.3)&(x*sign<10.39)&(y>26.4)&(y<32.35)&~aux
        first=scan(near&(k==52))
        ends=[]
        for bank in (y<27.8,y>31.0):
            ends.append(area(first&scan(near&(k==51)&bank)))
        common=first.copy()
        for layer in range(53,57):
            common&=scan(near&(k==layer))
        assert min(ends)>.6 and area(common)>5
        out[side+'_slot']=dict(end_backing_mm2=ends,common_footprint_layers_52_to_56_mm2=area(common))
    print(out)
    (PRINT/'interface-paths.json').write_text(json.dumps(out,indent=2)+'\n')


if __name__=='__main__':
    main()
