"""Give the OP1 plug room to pass the printed edge. Dimensions in mm."""
import numpy as np
from design136 import mf
from paths118 import post


def connector_relief(body):
    """Clear the white plug's corners while keeping the post bore and spring. — GPT-6.3 Astra"""
    # The plug front sweeps v=13.275 as the wired board comes down.
    # Keep the D-shaped bore's straight bearing land at v=13.03. The
    # outer ends of the lip and the inside wall can move away from it.
    loop = [(-3.94,12.83),(-1.89,12.83),(-1.35,13.03),
            (1.05,13.03),(1.59,12.83),(3.18,12.83),
            (5.18,15.56),(4.49,17.41),(3.83,18.00),(-3.94,18.00)]
    cut = mf.CrossSection([loop]).offset(-.24).offset(.24,circular_segments=36)
    return body - post.b.to_world(cut.extrude(4.72).translate((0,0,6.75)))


def check_entry(points,roles,matrix,steps,board):
    """Use an outer box for each moving part, including the full bead width and height."""
    if board.shape==(3,4):board=np.vstack((board,[0,0,0,1]))
    geo=np.array([not r.startswith(('Brim','Skirt','Support','Prime tower','Raft')) for r in roles])
    fixed=geo[points[:,5].astype(int)]
    # Transform actual bead centres from Studio into OP1 board coordinates.
    basis=matrix[:3,:3]@board[:3,:3]
    origin=matrix[:3,:3]@board[:3,3]+matrix[:3,3]
    centres=(np.column_stack((points[:,:2],points[:,7]-points[:,4]*.5))-origin)@basis
    # Bead end caps in machine XY, thickness in machine Z.
    bounds={'plug':((-3.45,13.275,4.35),(2.75,16.925,7.45)),
            'housing':((-3.10,13.525,7.45),(2.4,16.675,10.2))}
    record={}
    for i,name in ((0,'plug'),(3,'plug'),(3,'housing')):
        poses=np.array([s[name] for s in steps[i]['samples']]).reshape(-1,3,4)
        low,high=np.array(bounds[name])
        mid=(low+high)*.5
        half=(high-low)*.5
        # A CAD part exported in board coordinates may have an additional
        # modelling transform. Measure that from the last fitted sample.
        def hom(t):
            return np.vstack([t,[0,0,0,1]])
        placed=np.linalg.inv(board)@hom(np.asarray(steps[3]['samples'][-1][name]).reshape(3,4))
        relative=np.linalg.inv(board)@np.array([hom(t) for t in poses])@np.linalg.inv(placed)
        best={'part':1e3,'support':1e3}
        for a,b in zip(relative[:-1],relative[1:]):
            axes=a[:3,:3]
            assert np.max(abs(b[:3,:3]-axes))<1e-5
            centre=axes@mid+(a[:3,3]+b[:3,3])*.5
            extent=half+np.abs((a[:3,3]-b[:3,3])@axes)*.5
            # Prune against a loose enclosing box, then test the swept solid.
            idx=np.flatnonzero(np.all(abs(centres-centre)<(abs(axes)@extent+1.4),axis=1))
            if not len(idx):continue
            radius=points[idx,3:4]*.5
            thick=points[idx,4:5]*.5
            target=basis@axes
            halfbead=radius*np.linalg.norm(target[:2],axis=0)+thick*abs(target[2])
            gap=(abs((centres[idx]-centre)@axes)-extent-halfbead).max(axis=1)
            for k,kidx in [('part',fixed[idx]),('support',~fixed[idx])]:
                if kidx.any():best[k]=min(best[k],float(gap[kidx].min()))
        record[f'{i}_{name}']={k:round(v,4) if v!=1e3 else None for k,v in best.items()}
    return record
