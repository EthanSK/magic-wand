"""Check the wedge stop, both OP1 leaf springs and the exact fitted parts."""
from design117 import *
from check103 import overlap, gap
import lockcheck111
import inspect114

NEW = OUT/'assembly-guide.json'


def envelope(holder,extra):
    prior = lockcheck111.Fitted(GUIDE).at('holder')
    expected = prior + shoulders() + side_rails()
    assert abs((prior-holder).volume())<.001
    assert abs((expected-holder).volume())+abs((holder-expected).volume())<.001
    assert 0 < holder.volume()-prior.volume() < 180


def spring_test():
    s = Scene(NEW,'pin_hinge')
    key = Scene(NEW,'key')
    a = s.at('carrier')
    results = {}
    for k in ['switch','board','housing','rod','plug','op1_tails','op1_wire','terminals','sockets',
              'rounded_locator','connector_locator','op1_barrels']:
        p=s.at(k)
        added=bank()+grip()+spring_back(0)+spring_back(1)
        results[k]=round(overlap(added,p),6)
    print('Touch of additions',results,flush=True)
    assert max(results.values())<.0001
    for j,actor in enumerate(('rounded_locator','connector_locator')):
        rest=post.b.to_world(post.arm(j))
        assert abs((rest-a).volume())<.0001
        rib=spring_back(j)
        assert overlap(rest,rib)>.3
        # Carry the thickness change through the original bending field.
        tf=np.eye(4)
        tf[:3]=post.b.board_matrix()
        def movement(x):
            v=x.copy()
            st=(v[:,:2]-post.EYES[j])@post.T
            ratio=np.clip((st-post.ROOT)/-post.ROOT,0,1)
            v[:,:2]-=post.LATCH_TRAVEL*(ratio**2*(3.-ratio)/2.)[:,None]*post.N
            return v
        lifted=post.b.to_world(rib.transform(np.linalg.inv(tf)[:3]).refine_to_length(.22).warp_batch(movement))
        for obstacle in ['rod','plug',actor,'op1_wire']:
            assert overlap(lifted,s.at(obstacle))<.0001,obstacle
        nose=post.b.to_world(post.flex(j,post.LATCH_TRAVEL))
        assert overlap(nose,bank()+grip())<.0001
        results[actor+'_leaf_rest_gap_mm']=gap(rest,s.at(actor))
    results['battery']=inspect114.geometry(key)
    return results


if __name__=='__main__':
    report=spring_test()
    report['keeper']=lockcheck111.verify(NEW,revision_extras=envelope)
    (OUT/'installed.json').write_text(json.dumps(report,indent=2,allow_nan=False)+'\n')
