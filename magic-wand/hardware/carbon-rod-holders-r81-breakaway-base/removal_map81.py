"""Render the R81 base-removal map from the first sliced layer and measured tab locations."""
from pathlib import Path
import sys

from matplotlib import pyplot as plt
from matplotlib.colors import ListedColormap
import numpy as np
from scipy.ndimage import label

from plate81 import OUT, v
from release81 import aperture, base_masks
from sections81 import carrier_layers
from support51 import GRID
import design81 as design


def draw(folder):
    carrier = v.read(folder/'layout.frame.json')['parts']['Key_Carrier']
    raw = v.load_solid(OUT/carrier['source'])
    orient = np.array(carrier['assembly_to_machine'])[:3].copy()
    orient[:2,3] = 0
    stations = design.stations(raw.transform(orient),carrier['adhesion_panel'])
    layers = carrier_layers(folder/v.ARCHIVE,carrier,1)
    masks,origin = base_masks(layers)
    opened = masks[0].copy()
    for s in stations:
        point = np.array(s['web_meets_holder_at_xy'])
        direction = np.array(s['outward'])
        aperture(opened,origin,point+.85*direction,(2.8,.5))[:] = False
    cells, _ = label(opened)
    codes = np.zeros(cells.shape,dtype='u1')
    codes[masks[0]] = 1
    pos = {}
    for s in stations:
        point = np.array(s['web_meets_holder_at_xy'])
        direction = np.array(s['outward'])
        ix,iy = np.rint((point+(design.BAY_DEPTH+2.7)*direction-origin)/GRID).astype(int)
        group = cells[iy,ix]
        n = s['petal']
        codes[cells==group] = n+1
        if n not in pos:
            yy,xx = np.nonzero(cells==group)
            xy = np.column_stack((xx,yy))
            # Choose a real plastic pixel near the median, even on a curved petal.
            pos[n] = origin+GRID*xy[np.argmin(np.sum((xy-np.median(xy,axis=0))**2, axis=1))]
    palette = ['#f8f6f0','#203e4a','#c5b37c','#c5b37c','#abbd9c','#abbd9c','#abbd9c']
    fig,ax=plt.subplots(figsize=(9.4,5.65))
    fig.patch.set_facecolor(palette[0]); ax.set_facecolor(palette[0])
    h,w = codes.shape
    ax.imshow(codes,origin='lower',extent=(origin[0]-.05,origin[0]+w*GRID-.05,origin[1]-.05,origin[1]+h*GRID-.05),
              cmap=ListedColormap(palette),vmin=0,vmax=6,interpolation='nearest')
    for s in stations:
        x,y = s['web_meets_holder_at_xy']
        ax.plot(x,y+s['outward'][1]*.4,'o',color='#aa331f',mec='white',mew=1.0,ms=7)
    for n,xy in pos.items():
        ax.text(*xy,str(n),ha='center',va='center',fontsize=12,fontweight='bold',color='#203e4a')
    fig.subplots_adjust(left=.04,right=.96,bottom=.20,top=.83)
    ax.axis('off')
    fig.text(.06,.94,'Releasing the five base pieces',fontsize=21,weight='bold',va='top',color='#203e4a')
    fig.text(.06,.85,'Rear face · first-layer toolpaths. Red marks show all six tabs, including the two that start on layer 3.',fontsize=10.5,color='#3d554f')
    fig.text(.06,.15,'Let the plate cool. Flex the sheet gently to free the whole print. Hold the thick key-holder body.',fontsize=10.5)
    fig.text(.06,.095,'Fold each numbered base piece back at its red tab. The last piece has two tabs.',fontsize=10.5)
    fig.text(.06,.040,'If a tab bends and stays attached, snip it at the red mark while supporting the body.',fontsize=10.5)
    fig.savefig(OUT/'removing-the-base.png',dpi=150,facecolor=fig.get_facecolor())
    plt.close(fig)


if __name__ == '__main__':
    draw(Path(sys.argv[1]))
