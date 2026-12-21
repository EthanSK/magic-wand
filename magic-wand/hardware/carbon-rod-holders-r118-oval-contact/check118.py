"""Recheck the modified holes, springs, loaded click and battery passage."""
from design118 import *
import check115
import fitted117
import inspect114
from check103 import overlap

def local():
    new = Scene(NEW,'pin_hinge')
    prior = Scene(GUIDE,'pin_hinge')
    t = np.eye(4)
    t[:3]=post.b.board_matrix()
    inv=np.linalg.inv(t)[:3]
    fitted117.NEW=NEW
    results=fitted117.spring_test()
    results.update(guide=sha(NEW),physical_fit_verified=False)
    deck,prev = [s.at('carrier') for s in (new,prior)]
    change=(deck-prev)
    for k in ['board','switch','op1_tails','op1_wire','op1_barrels','rounded_locator','connector_locator','terminals','sockets','rod','plug']:
        assert overlap(change,new.at(k))<.0001,k
    removed=overlap(prev,lower_guide())
    assert removed>.10 and overlap(deck,lower_guide())<.0001
    results['lower_stop_removed_mm3']=round(removed,4)
    for i,k in enumerate(('rounded_locator','connector_locator')):
        x,y=post.EYES[i]
        check=post.b.to_world(box((x-2.1,y-2.1,7.78),(x+2.1,y+2.1,8.91)))
        shaft=new.at(k)^check
        seat=deck^check
        gap=shaft.min_gap(seat,.3)
        past=shaft.min_gap(prev^check,.3)
        print(k, 'journal gap',past,gap,flush=True)
        assert .085<gap<.096 and (i or gap<past-.065)
        results[k+'_radial_mm']=round(gap,4)
    # Guard against a knife edge at the underside of the oval.
    face=new.at('cap').transform(inv)
    window=mf.CrossSection.square((5.6,4.0),True)
    areas=[(face.slice(z)^window).area() for z in np.arange(18.36,18.97,.01)]
    print('oval',areas[0],areas[25],areas[-1],flush=True)
    assert min(areas)>1.4 and min(areas[24:])>8.
    results['oval_sections_mm2']=np.round(areas,4).tolist()
    (OUT/'installed.json').write_text(json.dumps(results,indent=2,allow_nan=False)+'\n')


if __name__=='__main__':
    local()
    check115.OUT=OUT
    check115.NEW=NEW
    check115.run()
