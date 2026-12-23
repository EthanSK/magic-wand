"""Side access from the bead envelope, including overhangs. Units are mm."""
import numpy as np
from PIL import Image, ImageDraw
import grip130 as grip

# Index finger at the proximal joint. HFDS Appendix B, Table 2, item 13.
# The larger sample-specific 99th percentile is 24 mm. This is a gauge,
# not a claim that all hands or even all fingers have this shape.
GAUGE = 24.


def fit(paths, centre, folder):
    """Find simultaneous open seats for middle, ring and little fingers.

    The fingers approach from the outside, perpendicular to the rod.
    An ellipse at each height represents a whole straight cylinder running
    tangentially across the grip. Use the whole layer height. A finger in
    the shared bay can come out above the rounded divider after the
    uppermost finger uncurls.
    """
    xy = paths[:, :2]-centre
    use = (paths[:,7]>.21) & (np.linalg.norm(xy,axis=1)>10)
    direction = xy[use].mean(axis=0)
    direction /= np.linalg.norm(direction)
    along = xy@direction
    half = paths[:,3]/2
    levels = np.rint(paths[:,7]*5).astype(int)-1
    heights = np.arange(1,levels.max()+2)/5.
    positive = np.full(len(heights),-np.inf)
    negative = np.full(len(heights),np.inf)
    np.maximum.at(positive,levels,along+half+.04)
    np.minimum.at(negative,levels,along-half-.04)
    # Exclude the disposable first-layer brim. Extend the next layer down
    # to the bed so the check cannot place a finger in the peel seam.
    positive[0], negative[0] = positive[1],negative[1]
    assert np.isfinite(positive).all() and np.isfinite(negative).all()
    assert -negative.min()<9, 'Projection on palm side'
    axes = np.array([[GAUGE/2,GAUGE/2],[8.,11.],[8.,11.]])
    def approach(z,axis):
        delta = np.maximum(0.,np.abs(z[:,None]-(heights[None,:]-.1))-.1)
        distance = np.where(delta<axis[1]-1e-7,
            positive+axis[0]*np.sqrt(np.clip(1-(delta/axis[1])**2,0.,None)), -np.inf)
        return np.max(distance,axis=1)

    # Enter the little finger directly. For the ring finger, enter above
    # the upper tip, then move parallel to the rod toward the lower end.
    # This swept rectangle deliberately covers more than the actual oval.
    # Compare each bead against the lower half of the oval in its lowest
    # position. Beads above its centre belong only to the sleeve.
    low = grip.LOWER[0]+grip.LOWER[2]+GAUGE/2
    high = grip.LENGTH+grip.BELOW_KEYS-11.
    z=np.arange(low,grip.CELL,.025)
    hit=approach(z,axes[0])
    i=int(np.argmin(hit))
    centres=np.array([z[i],high-22.,high])
    a,b=axes[1]
    def ring_clearance(x):
        dx=np.maximum(0.,np.abs(along-x)-half-.04)
        floor=centres[1]-b*np.sqrt(np.clip(1.-(dx/a)**2,0.,None))
        return np.min((floor-heights[levels])[dx<a])
    ring_in=max(approach(np.array([grip.CEILING+b+.4]),axes[1])[0],grip.SKIN+a)
    ring=next(x for x in np.arange(ring_in,ring_in+5,.05) if ring_clearance(x)>=0.)
    contact=np.array([hit[i],ring,approach(centres[2:],axes[2])[0]])
    gaps = contact-axes[:,0]-grip.SKIN
    print('Gauge stand-offs',gaps,flush=True)
    assert np.all(np.diff(centres)+1e-6 >= axes[:-1,1]+axes[1:,1])
    assert max(gaps)<4., (centres,contact,gaps)
    draw_profile(folder, heights, along, half, levels, centres, contact, axes)
    return dict(gauge_depth_breadth_mm=(2*axes).tolist(),
                finger_centres_from_lower_end_mm=centres.round(2).tolist(),
                cylinder_axes_from_rod_mm=contact.round(2).tolist(),
                stand_off_from_nominal_sleeve_mm=gaps.round(2).tolist(),
                radial_reach_mm=round(float(positive.max()),3),
                palm_radius_mm=round(float(-negative.min()),3),
                approach_direction=direction.round(5).tolist(),
                physical_fit_verified=False)


def draw_profile(folder,h,along,half,levels,z,centres,axes):
    scale=8
    image=Image.new('RGB',(round((max(centres)+GAUGE/2+18)*scale),
                          round((h[-1]+22)*scale)),'white')
    d=ImageDraw.Draw(image)
    def pt(r,y):
        return (round((r+14)*scale),round((h[-1]-y+5)*scale))
    d.rectangle((pt(-4,h[-1]+4),pt(4,-16)),fill='#334155')
    # Project each occupied interval. Closing an entire layer to the
    # rod would incorrectly draw material behind the angled rest.
    x0=np.rint((along-half-.04+14)*scale).astype(int)
    x1=np.rint((along+half+.04+14)*scale).astype(int)
    counts=np.zeros((len(h),image.width+1),np.int32)
    np.add.at(counts,(levels,x0),1)
    np.add.at(counts,(levels,x1+1),-1)
    occupied=np.cumsum(counts,axis=1)[:,:-1]>0
    occupied[0]=occupied[1]
    for y,row in zip(h,occupied):
        edges=np.flatnonzero(np.diff(np.r_[False,row,False]))
        for u,v in edges.reshape((-1,2)):
            d.rectangle(((int(u),pt(0,y)[1]),(int(v)-1,pt(0,y-.2)[1])),fill='#c18732')
    for y,r,(a,b) in zip(z,centres,axes):
        d.ellipse((pt(r-a,y+b),pt(r+a,y-b)),
                  outline='#0284c7',width=3)
    image.save(folder/'gauges.png')
