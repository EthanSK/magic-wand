"""Independent checks of sliced reinforcements on both Studio exports."""
from paths117 import program, PLATE, read, save, sha, paths106, post, np, Path, sys

def check(path,frame):
    raw,ids=program(path)
    v,roles,_=paths106.q.extrusion_points(raw,.045)
    omit=np.isin(v[:,5],[i for i,n in enumerate(roles) if n.startswith(('Support','Brim','Skirt','Prime tower','Raft'))])
    board=np.eye(4)
    board[:3]=post.b.board_matrix()
    def part(name,board_space=False):
        p=v[(v[:,6]==ids[name])&~omit].astype(float)
        a=np.linalg.inv(frame[name]['assembly_to_machine'])
        if board_space:
            a=np.linalg.inv(board)@a
        u=(a[:3]@np.vstack((p[:,0],p[:,1],p[:,7]-p[:,4]/2,np.ones(len(p)))))
        return p,u
    p,(x,y,z)=part('Key_Carrier',True)
    counts={}
    def check_run(key,p,use,minimum):
        levels=np.unique(np.round(p[use,7],3))
        gaps=np.diff(levels)
        print(key,len(levels),levels[:1],levels[-1:],max(gaps,default=0),flush=True)
        assert len(levels)>=minimum and max(gaps,default=0)<.27
        counts[key]=dict(layers=len(levels),start_mm=float(levels[0]),end_mm=float(levels[-1]))
    for i,eye in enumerate(post.EYES):
        v2=np.stack([x-eye[0],y-eye[1]])
        t,n=post.T@v2,post.N@v2
        check_run(f'backing_{i}',p,(t>-8.58)&(t<-4.28)&(abs(n+2.43)<.56)&(z>4.83)&(z<5.38),12)
        check_run(f'leaf_{i}',p,(t>-7.6)&(t<1.91)&(abs(n+2.43)<.55)&(z>5.39)&(z<6.51),28)
    check_run('along_pin_holes',p,(x>2.1)&(x<3.4)&(y>-7.98)&(y<10)&(z>6.48)&(z<7.74),75)
    p,(x,y,z)=part('Key_Carrier')
    check_run('between_keys',p,(x>11.5)&(x<30.86)&(y>9.44)&(y<10.65)&(z>6.49)&(z<8.26),5)
    check_run('beside_keys',p,(x>11.40)&(x<13.32)&(y>-6)&(y<14)&(z>6.45)&(z<8.16),95)
    p,(x,y,z)=part('Touch_Paddle',True)
    for side in (-1,1):
        check_run(f'ramp_{side}',p,(x*side>5.75)&(x*side<8.7)&(y>1.5)&(y<2.9)&(z>16.37)&(z<18.18),7)
    p,(x,y,z)=part('XIAO_Rod_Holder')
    for side in (-1,1):
        check_run(f'lock_{side}',p,(x*side>13.8)&(x*side<15)&(y>-10.79)&(y<-5.21)&(z>13.14)&(z<16.1),25)
        check_run(f'side_{side}',p,(x*side>11.12)&(x*side<12.25)&(y>4)&(y<21)&(z>11.8)&(z<13.9),82)
    return dict(archive=sha(path),sections=counts)

if __name__=='__main__':
    frame=read(PLATE/'layout.frame.json')['parts']
    save(PLATE/'joints.json',{k:check(Path(sys.argv[1])/k/'Complete.gcode.3mf',frame) for k in ['primary','reopened']})
