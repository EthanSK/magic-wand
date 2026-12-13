"""Sections of the actual exported meshes in millimetres."""
from kit105 import OUT
from guide105 import PRIOR,MOVING
from check103 import actor,solid,d
from sections104 import draw
from matplotlib import pyplot as plt
from matplotlib.patches import Patch


def section(part, at):
    return part.transform([[0,1,0,0],[0,0,1,0],[1,0,0,0]]).slice(at)


def main():
    fig,axs=plt.subplots(2,3,figsize=(11.4,6.2),facecolor='#f7f7f4')
    ink,green,gold,black,blue='#455c77','#008779','#e59725','#252831','#477eda'
    for row,(label,folder) in enumerate([('R104',PRIOR),('R105',OUT)]):
        holder=solid(folder/'key-carrier.stl')
        paddle,stop=[solid(folder/'models'/n) for n in MOVING]
        pressed=d.base.rotate(paddle,.992)
        button=actor('plunger')
        shell=actor('switch')-button.project().extrude(25)
        deck,loop,switch=axs[row]
        deck.set(xlim=(-14,14),ylim=(-11,43))
        draw(deck,holder.slice(10.95),ink)
        deck.set_ylabel(label,rotation=0,labelpad=23,fontsize=13,fontweight='bold')
        loop.set(xlim=(25.9,33),ylim=(7,15))
        for obj,colour in ((holder,ink),(pressed,green),(stop,gold)):
            draw(loop,section(obj,9.6),colour)
        switch.set(xlim=(-1.55,1.55),ylim=(16.3,19.84))
        for obj,colour in ((shell,black),(button.translate([0,0,-.809]),blue),(pressed,green)):
            draw(switch,section(d.base.stock.frame(obj),0),colour)
    for ax,title in zip(axs[0],['Holder surface','Bar through the loop','Tip over the button']):
        ax.set_title(title,pad=10,fontsize=12)
    for ax in axs.flat:
        ax.set_facecolor('white')
        ax.set_aspect('equal')
        for spine in ax.spines.values():
            spine.set_visible(False)
        ax.tick_params(labelsize=8,colors='#525970',length=2)
    fig.suptitle('Touchpad at full press   /   sections in millimetres',fontsize=14,y=.98)
    fig.subplots_adjust(top=.87,bottom=.105,left=.05,right=.97,wspace=.03,hspace=.2)
    fig.legend(handles=[Patch(color=c,label=n) for c,n in zip([ink,green,gold,black,blue],
        ['Holder','Touchpad arm','Bar','Switch case','Button'])],loc='lower center',ncol=5,frameon=False)
    fig.savefig(OUT/'sections.png',dpi=145)


if __name__=='__main__':
    main()
