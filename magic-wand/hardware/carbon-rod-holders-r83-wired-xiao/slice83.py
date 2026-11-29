"""Slice the editable six-part layout, or explicitly reopen and slice a prior native archive."""
import argparse
from hashlib import sha256
import os
from pathlib import Path
from shutil import copyfile
import sys

from plate83 import HERE,read,write
sys.path.insert(0,str(HERE.parent/'carbon-rod-holders-r45-open-keyways'))
from slice45 import run

parser=argparse.ArgumentParser(description=__doc__)
parser.add_argument('folder',type=Path)
parser.add_argument('--reopen-from',type=Path)
args=parser.parse_args()
folder=args.folder.resolve()
folder.mkdir(parents=True,exist_ok=True)
if args.reopen_from:
    for filename in ('layout.3mf','layout.frame.json'):
        copyfile(args.reopen_from/filename,folder/filename)
    source=args.reopen_from/'OP1-hinge.gcode.3mf'
else:
    source=folder/'layout.3mf'
os.environ['AGENT_SCRATCH_DIR']=str(folder)
out=folder/'OP1-hinge.gcode.3mf'
run(source,out)
receipt_path=out.with_suffix('.native.json')
receipt=read(receipt_path)
receipt.update(slice_input_sha256=sha256(source.read_bytes()).hexdigest(),reopened_sliced_archive=bool(args.reopen_from))
write(receipt_path,receipt)
