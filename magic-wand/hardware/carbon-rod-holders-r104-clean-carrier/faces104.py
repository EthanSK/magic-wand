"""Panel sections of the actual fitted parts. All areas mm², volumes mm³."""
from plate104 import OUT, carrier, write_json
from guide104 import PRIOR, MOVING, sha
from check103 import solid, d
from sections104 import draw
from matplotlib import pyplot as plt
from matplotlib.patches import Patch


def panel(body,z):
    area=body.slice(z)
    envelope=area.hull().area()
    assert envelope>0
    return dict(z_mm=z,section_area=round(area.area(),3),hull=round(envelope,3),
                open_section_percent=round(100*(1-area.area()/envelope),2))


def inspect():
    xiao_file=carrier.SOURCE/'XIAO_Rod_Holder-assembly.stl'
    xiao=solid(xiao_file)
    deck0=solid(carrier.SOURCE/'key-carrier.stl')
    deck=solid(OUT/'key-carrier.stl')
    paddle0=solid(PRIOR/'models'/MOVING[0])
    paddle=solid(OUT/'models'/MOVING[0])
    # Upper bound only. This would remove the entire USB surround, so it
    # is deliberately more than could actually be saved by perforating it.
    face=xiao ^ d.b.box(-7.35,7.35,22.8,23.4,6.9,17)
    details=dict(section_definition='Open fraction inside each 2D convex hull. Not percentage by mass.',
                 xiao_mesh=sha(xiao_file),xiao=[panel(xiao,z) for z in (8,11.4,14)],
                 xiao_usb_face_mm3=round(face.volume(),4),
                 xiao_usb_face_solid_mass_bound_g=round(face.volume()*1.27e-3,5),
                 xiao_holder_mm3=round(xiao.volume(),3),
                 xiao_end=[{k if k!='z_mm' else 'y_mm':v for k,v in panel(xiao.rotate((90,0,0)),y).items()} for y in (23.3,22.7,21.5)],
                 old_deck=[panel(deck0,z) for z in (8.0,9.2,10.96)],
                 deck=[panel(deck,z) for z in (8.0,9.2,10.96)])
    fig,axes=plt.subplots(1,3,figsize=(12.1,5.2),layout='constrained',width_ratios=[1.15,.71,1.02])
    for ax,(new,base,level,title,extent) in zip(axes,[
            (deck,deck0,10.96,'Key holder',(-35,35,-20,50)),
            (paddle,paddle0,18.82,'Touch paddle',(-19,19,-16,51)),
            (xiao,xiao,11.4,'XIAO holder',(-16,16,-7,26))]):
        before,after=base.slice(level),new.slice(level)
        draw(ax,before^after,'#355275')
        draw(ax,before-after,'#eeab3a')
        draw(ax,after-before,'#199181')
        ax.axis(extent)
        ax.set_aspect('equal')
        ax.set_title(title,fontsize=14,pad=9)
        ax.set_xlabel('Across (mm)')
        ax.spines[['top','right']].set_visible(False)
        ax.tick_params(labelsize=8,colors='#495264')
    axes[0].set_ylabel('Along the rod (mm)')
    fig.legend(handles=[Patch(color=c,label=n) for c,n in
               [('#355275','Kept'),('#eeab3a','Removed'),('#199181','Filled')]],
               loc='outside lower center',frameon=False,ncol=3)
    fig.savefig(OUT/'panels.png',dpi=140)
    write_json(OUT/'panels.json',details)
    print(details,flush=True)


if __name__=='__main__':
    inspect()
