"""Draw the actual R82 paddle foot, retaining lip and OP1 board in the fitted frame."""

import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
import numpy as np
from matplotlib.patches import Patch
from routes82 import OUT, b, populated_module, transform, hinge, first_contact


def illustrate():
    meshes, steps = populated_module(OUT)
    s = steps['Press the lower half of the pad'][0]
    fitted = {name:part.transform(transform(s,name)[:3]) for name,part in meshes.items() if name in s}
    keeper, paddle = fitted['lid'],fitted['cap']
    inverse = np.linalg.inv(np.vstack((b.board_matrix(), [0,0,0,1])))
    def draw(ax, shape, colour, alpha=1.):
        # In this rotated board-local frame, Z is board-longitudinal v and
        # the displayed coordinates are across the board (u) and height.
        section = shape.transform(inverse[:3]).rotate((90,0,0)).slice(-1.)
        for poly in section.to_polygons():
            poly=np.asarray(poly)
            ax.fill(poly[:,0],-poly[:,1],color=colour,alpha=alpha,linewidth=0)
    press = first_contact(lambda a:(hinge.rotate(paddle,a)^fitted['switch']).volume()>.001,4.)
    catch = first_contact(lambda a:(hinge.rotate(paddle,-a)^keeper).volume()>.001,5.)
    fig, axes=plt.subplots(1,2,figsize=(8.5,3.6),sharex=True,sharey=True,constrained_layout=True)
    for ax,title,angle in zip(axes,('Pressed against the switch','Lifted to the retaining lip'),(press,-catch)):
        draw(ax,fitted['board'],'#33745b')
        draw(ax,keeper,'#257d89')
        draw(ax,hinge.rotate(paddle,angle),'#dd9448')
        ax.set_xlim(3.4,8.35)
        ax.set_ylim(9.,16.75)
        ax.set_aspect('equal')
        ax.set_title(title,fontsize=12)
        ax.tick_params(labelsize=8)
        ax.set_xlabel('Across the board (mm)',fontsize=9)
        for spine in ('right','top'):
            ax.spines[spine].set_visible(False)
    axes[0].set_ylabel('Height (mm)',fontsize=9)
    fig.legend(handles=[Patch(color=c,label=n) for c,n in [('#dd9448','Moving paddle foot'),('#257d89','Sliding retainer'),('#33745b','OP1 board')]],
               loc='outside lower center',ncols=3,frameon=False,fontsize=9)
    fig.savefig(OUT/'paddle-foot.png',dpi=150)
    plt.close(fig)


if __name__=='__main__':
    illustrate()
