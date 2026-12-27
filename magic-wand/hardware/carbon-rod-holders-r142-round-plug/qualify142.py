"""Publish one qualified plug. Only the printer's private queue knows quantity or state."""
from pathlib import Path
from zipfile import ZipFile
import math
import shutil
import sys
from plate142 import CONTROL, PART, NEW, OUT, sha, read, CREDIT, ENVELOPE, NORMAL
from qualify138 import fingerprint
from kit111 import save


def qualify(folder):
    report=read(folder/"audit.json")
    layout=folder/"layout.3mf"
    frame=read(layout.with_suffix(".frame.json"))
    fit=read(OUT/"assembly-fit.json")
    geometry=read(OUT/"geometry142.json")
    assert fit["guide"]==report["guide"]==frame["guide"]==sha(NEW)
    assert geometry["files"][fit["file"]]==fit["sha256"]==frame["parts"][PART]["source_sha256"]
    assert all(sha(OUT/name)==digest for name,digest in geometry["files"].items())
    assert report["layout"]==frame["layout_sha256"]==sha(layout)
    assert frame["names"]==[PART,CONTROL] and frame["parts"][CONTROL]["test_only"]
    assert report["primary"]["gcode"]==report["reopened"]["gcode"]
    assert fingerprint(layout)==fingerprint(NORMAL)
    receipt=dict(guide=fit["guide"],layout=sha(layout),physical_fit_verified=False,
                 control_only=CONTROL,geometry=sha(OUT/"geometry142.json"))
    for tag in ("primary","reopened"):
        record=report[tag]
        archive=folder/tag/"Complete.gcode.3mf"
        assert sha(archive)==record["archive"]
        assert record["native"]["return_code"]==0 and not record["native"]["plates"][0]["warning_message"]
        assert record["machine"]["machine"]["passed"]
        assert set(record["sections"])=={PART}
        section=record["sections"][PART]
        assert section["narrow_islands"]==0 and section["least_join_mm2"]>0
        assert section["credit"]==CREDIT
        assert section["layers"]==geometry["print"]["layers"]
        receipt[tag]={k:record[k] for k in ("gcode","weight","sections","footprint")}
    save(OUT/"checks.json",receipt)
    with ZipFile(layout) as z:
        assert not any(k.lower().endswith(".gcode") for k in z.namelist())
    fixture=OUT/"qualification.3mf"
    shutil.copyfile(layout,fixture)
    # Budget for the entire test fixture, including a tower. The real
    # combination still has to pass actual material and timing limits.
    part=dict(file=fit["file"],sha256=fit["sha256"],verified=True,label=CREDIT,
              height_mm=geometry["print"]["print_height_mm"],envelope=ENVELOPE,gap_mm=6.,
              grams=math.ceil(record["weight"]["total_g"]),
              seconds=math.ceil(record["native"]["plates"][0]["total_predication"]/60)*60)
    stock=dict(schema="optional-parts-1",fixture=fixture.name,fixture_sha256=sha(fixture),
               qualification="checks.json",qualification_sha256=sha(OUT/"checks.json"),
               profile=fingerprint(layout),sliced=fingerprint(archive),items={PART:part})
    save(OUT/"stock.json",stock)


if __name__=="__main__":
    qualify(Path(sys.argv[1]))
