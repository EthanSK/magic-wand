"""Compare in-plane freedom from just the printed locators, before friction or wire loads."""
import numpy as np
from design135 import NEW, PRIOR, OUT, Scene, sha, GAP
from design125 import CY, box
from kit111 import save
from motion123 import play


def first_contact(board, fixed, axis, sign, centre):
    """Translate or twist one rigid PCB about the line between posts. — GPT-6.3 Astra"""
    low,high=0.,(3. if axis=='twist_deg' else .6)
    def hits(d):
        if axis=='twist_deg':
            moved=board.translate((0,-centre,0)).rotate((0,0,sign*d)).translate((0,centre,0))
        else:
            dx,dy=(sign*d,0.) if axis=='side_mm' else (0.,sign*d)
            moved=board.translate((dx,dy,0.))
        return (moved^fixed).volume()>1e-6
    assert not hits(0.) and hits(high)
    for _ in range(13):
        mid=(low+high)/2
        if hits(mid):
            high=mid
        else:
            low=mid
    return round(low,4)


def compare():
    """Use the same rounded board on both holders. Do not credit spring force or wire drag. — GPT-6.3 Astra"""
    sc=Scene(NEW,'press')
    sensor=sc.at('sensor',-1)
    # Bound the board thickness away from coplanar faces by 2 microns.
    # Test the actual solids within that band, including both locating posts.
    z=sensor.bounding_box()[2]
    band=box((-15.,-12.,z+.002),(15.,31.,sensor.bounding_box()[5]-.002))
    board=sensor^band
    results={}
    seats={}
    for version,path in [('prior',PRIOR),('current',NEW)]:
        frame=Scene(path,'press')
        post,cap=frame.at('post_bar',-1),frame.at('cap',-1)
        seats[version]=play(post,cap)
        fixed=(post+cap)^band
        results[version]={axis:[first_contact(board,fixed,axis,d,CY) for d in (-1,1)]
                          for axis in ('side_mm','toward_hinge_mm','twist_deg')}
        print(version,results[version],flush=True)
    assert np.max(results['current']['side_mm'])<=GAP+.002
    for key in results['current']:
        assert np.all(np.less_equal(results['current'][key],results['prior'][key]))
    # The board can move on the two posts AND the post bar can move in
    # the paddle. Sum only collinear motions, cutting off at direct guide
    # contact. This bounds free slide without relying on clip friction.
    assert seats['prior']==seats['current']
    travel={}
    for v,path in [('prior',PRIOR),('current',NEW)]:
        limits=[]
        wall=Scene(path,'press').at('cap',-1)^band
        for i,sign in enumerate((-1,1)):
            whole=seats[v]['x'][i]+results[v]['side_mm'][i]
            if v=='current':
                whole=min(whole,first_contact(board,wall,'side_mm',sign,CY))
            else:
                assert (board.translate((sign*whole,0.,0.))^wall).volume()<1e-6
            limits.append(round(whole,4))
        travel[v]=limits
    print('Combined lateral stops',seats,travel,flush=True)
    assert all(a<b for a,b in zip(travel['current'],travel['prior']))
    save(OUT/'play.json',dict(guide=sha(NEW),physical_fit_verified=False,
        fixed_post_bar=results,post_bar_in_cradle_mm=seats,
        free_side_slide_bounds_mm=travel))


if __name__=='__main__':
    compare()
