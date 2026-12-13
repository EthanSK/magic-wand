"""Lower-right key. Actual CAD and sliced paths in the fitted reference frame."""
from review106 import OUT, PRIOR
from check106 import solid, shaped
from paths106 import sockets, RADIUS
from pathlib import Path
import sys
import numpy as np
from shapely.geometry import box
import matplotlib
matplotlib.use('Agg')
import matplotlib.pyplot as plt
from matplotlib.patches import Circle


def chart(folder):
    fig,axs=plt.subplots(2,2,figsize=(11,6.15),facecolor='#f7f9fc')
    left,right=18.35,28.62
    lo,hi=1.30,8.41
    zone=box(left,lo,right,hi)
    for j,(name,root) in enumerate([('R105',PRIOR),('R106',OUT)]):
        plane=shaped(solid(root/'key-carrier.stl'),7.84).intersection(zone)
        ax=axs[0,j]
        for region in getattr(plane,'geoms',[plane]):
            if region.area<.0001:continue
            ax.fill(*region.exterior.xy,color='#234864',ec='none')
            for ring in region.interiors:
                ax.fill(*ring.xy,color='white',ec='none')
        ax.set_title(name + ('    Original holes' if j==0 else '    Push fit'),loc='left',weight='bold',fontsize=13,pad=9,color='#152d43')
        # Reconstruct a section through the bead centres at z=7.84 in the
        # assembled carrier. Use a rounded end on each horizontal stroke.
        r=np.load(folder/f'{name}-rows.npy',mmap_mode='r')
        m=r[(abs(r[:,1]-7.84)<.46)&(r[:,0]>left-.5)&(r[:,0]<right+.5)&(r[:,2]>lo-.5)&(r[:,2]<hi+.5)]
        x,z,y,w,h=m[:,:5].T
        pix=.008
        xx=np.arange(left,right,pix)
        yy=np.arange(lo,hi,pix)
        mask=np.zeros((len(yy),len(xx)),bool)
        for y0 in np.unique(y.round(5)):
            ix=np.flatnonzero(abs(y-y0)<.00001)
            for yindex in np.flatnonzero(abs(yy-y0)<max(h[ix])/2):
                line_r=np.maximum(w[ix]-h[ix],0)/2+np.sqrt(np.maximum(0,(h[ix]/2)**2-(yy[yindex]-y0)**2))
                keep=(abs(z[ix]-7.84)<line_r)&(abs(yy[yindex]-y0)<h[ix]/2)
                dex=ix[keep]
                mid=x[dex]
                dx=np.sqrt(np.maximum(0,line_r[keep]**2-(z[dex]-7.84)**2))
                starts=np.searchsorted(xx,mid-dx)
                ends=np.searchsorted(xx,mid+dx)
                visits=np.bincount(starts,minlength=len(xx)+1)-np.bincount(ends,minlength=len(xx)+1)
                mask[yindex]=visits.cumsum()[:-1]>0
        axs[1,j].imshow(mask,extent=(left,right,lo,hi),origin='lower',interpolation='nearest',
                         cmap=matplotlib.colors.ListedColormap(['white','#234864']))
        for i,ax in enumerate(axs[:,j]):
            for label,xy in sockets():
                if not label.startswith('2.'):continue
                ax.add_patch(Circle(xy,RADIUS,edgecolor='#c25112',facecolor='#ee8c3024',lw=1.45,zorder=3))
                ax.text(*xy,'Inner' if label.endswith('0') else 'Outer',ha='center',va='center',fontsize=10,color='#8c3b10')
            ax.set(aspect='equal',xlim=(left,right),ylim=(lo,hi),xticks=[],yticks=[])
            for spine in ax.spines.values():spine.set_visible(False)
    axs[0,0].set_ylabel('Model',fontsize=12,labelpad=12)
    axs[1,0].set_ylabel('Sliced paths',fontsize=12,labelpad=12)
    fig.subplots_adjust(left=.075,right=.985,wspace=.04,hspace=.11,top=.87,bottom=.105)
    fig.text(.5,.955,'Lower-right key    /    D6 socket',ha='center',fontsize=16,weight='bold',color='#152d43')
    fig.text(.5,.037,'Blue shows the holder. Orange circles mark the 2.90 mm plastic collars. This is a slice estimate.',ha='center',fontsize=10,color='#29485e')
    fig.savefig(OUT/'socket-section.png',dpi=155,bbox_inches='tight',pad_inches=.14)


if __name__=='__main__':
    chart(Path(sys.argv[1]))
