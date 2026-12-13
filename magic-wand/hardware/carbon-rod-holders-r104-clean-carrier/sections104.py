"""Real mesh sections across the filled slit and through a moving loop at full press."""
from plate104 import OUT
from guide104 import PRIOR
from check103 import actor, d, solid
import numpy as np
from matplotlib import pyplot as plt
from matplotlib.path import Path as Contour
from matplotlib.patches import PathPatch, Patch

def draw(ax, region, colour):
    chunks=[]
    for polygon in region.to_polygons():
        if len(polygon)>2:
            chunks.append(Contour(np.vstack([polygon,polygon[0]]),closed=True))
    if chunks:
        ax.add_patch(PathPatch(Contour.make_compound_path(*chunks),fc=colour,ec='none'))


def main():
    fig, axes=plt.subplots(2,2,figsize=(10,7.5),height_ratios=[1,1.45])
    palette=['#4c6184','#138574','#e49b22']
    fig.set_facecolor('#f8f8f6')
    for col,(title,folder,holder) in enumerate([('R103',PRIOR,actor('carrier')),
                                        ('R104',OUT,solid(OUT/'key-carrier.stl'))]):
        paddle,stop=[solid(folder/'models'/(k+'-assembly.stl')) for k in ('Touch_Paddle','Lift_Stop_Bar')]
        pressed=d.base.rotate(paddle,.992)
        ax=axes[0,col]
        ax.set(xlim=(-15,-9.8),ylim=(-9.5,9.5))
        ax.set_title(title+'    /    Beside the lower-left key',pad=9,fontsize=12)
        draw(ax,holder.slice(10.65),palette[0])
        ax.axvline(-11.775,linewidth=.8,color='#d05548',ls='--',alpha=.85)
        ax.set_xlabel('Across holder (mm)')
        ax=axes[1,col]
        ax.set(xlim=(25,33.75),ylim=(7.25,15.65),aspect='equal')
        ax.set_title('Slide bar at full press',pad=8,fontsize=12)
        for obj,colour in zip([holder,pressed,stop],palette):
            plane=obj.transform([[0,1,0,0],[0,0,1,0],[1,0,0,0]]).slice(9.6)
            draw(ax,plane,colour)
        ax.set_xlabel('Along holder (mm)')
    for ax in axes.ravel():
        ax.set_facecolor('white')
        ax.spines[['top','right']].set_visible(False)
        ax.spines[['bottom','left']].set_color('#939ab4')
        ax.tick_params(labelsize=8,colors='#495264')
    axes[0,0].set_ylabel('Along holder (mm)')
    axes[1,0].set_ylabel('Height (mm)')
    fig.subplots_adjust(left=.075,right=.965,top=.93,bottom=.13,hspace=.48,wspace=.21)
    fig.legend(handles=[Patch(color=c,label=n) for c,n in zip(palette,['Holder','Touchpad arm','Removable bar'])],
               loc='lower center',frameon=False,ncol=3,bbox_to_anchor=(.5,.018))
    fig.savefig(OUT/'sections.png',dpi=150)

if __name__=='__main__':
    main()
