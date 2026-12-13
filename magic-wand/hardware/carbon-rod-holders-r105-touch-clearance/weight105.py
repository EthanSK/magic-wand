"""Compare fitted PETG using the matched R104 fixture-free slicing procedure."""
from kit105 import *
from guide105 import PRIOR, MOVING
from mass104 import assess


def measure(folder):
    plate=folder/'pair'
    scratch=Path(os.environ['AGENT_SCRATCH_DIR'])/'weigh'
    scratch.mkdir()
    program=scratch/'weigh.gcode.3mf'
    import subprocess
    subprocess.run([sys.executable, next(H.glob('*-r45-*/slice45.py')), plate/'layout.3mf', program],
                   check=True,env={**os.environ,'AGENT_SCRATCH_DIR':str(scratch)})
    result=assess(folder/'keys/layout.3mf',program,
                  [OUT/'key-carrier.stl',*(OUT/'models'/n for n in MOVING)],'r105')
    baseline=json.loads((PRIOR/'material.json').read_text())
    delta=baseline['release']['estimated_g']-result['estimated_g']
    comparison=dict(method=baseline['method'],previous=baseline['release'],release=result,
                    saved_g=round(delta,4),saved_percent=round(delta*100/baseline['release']['estimated_g'],2))
    print('Estimated mass',result['estimated_g'],'savings',delta,flush=True)
    prev.write_json(OUT/'material.json',comparison)


if __name__=='__main__':
    measure(Path(sys.argv[1]))
