"""Offline rehearsal against the complete R141 plate. No printer calls or live claims."""
from pathlib import Path
import argparse
import os
import tempfile
from types import SimpleNamespace
import numpy as np

import plate141 as base
from audit142 import PART, NEW, OUT, CONTROL, model, read, sha, save, check_plug
from audit130 import checks, verify118, count, material, program
import audit136 as fixed
import audit140 as mount
import audit141 as brace
import combined138 as grips
from combined138 import slice_pair
from tracks137 import study
import plate_space as plates
import spare_space as queue


def appended_sections(offer, archive, names, *, paths=None):
    """Verify a plug, including plates that also have space for trial grips.

    Check both native passes. The caller separately verifies the unaltered
    regular job, tower, settings, material and time through its own workflow.
    """
    added=[i["id"] for i in offer["extras"]]
    normal=offer["main"]["objects"]
    assert added.count(PART)==1 and len(set(added))==len(added)
    assert set(added)<={PART,*grips.TRIALS} and set(normal).isdisjoint({PART,*grips.TRIALS,CONTROL})
    assert sorted(names)==sorted([*normal,*added])
    if paths is None:
        raw,ids=program(archive)
        # Match the 0.05 mm sampling of the regular holder audit.
        v,roles,_=checks.q.extrusion_points(raw,.05)
    else:
        v,roles,ids=paths
    assert sorted(ids)==sorted(names)
    manifest=OUT/"stock.json"
    stock=read(manifest)
    queue.validate_inputs(manifest,stock)
    sections={}
    for item in offer["extras"]:
        key=item["id"]
        rows=material(v,roles,ids[key])
        assert len(rows)
        if key==PART:
            entry=stock["items"][key]
            assert sha(manifest)==item["manifest"]
            assert sha(OUT/entry["file"])==entry["sha256"]==item["mesh"]
            assert len(rows)==np.count_nonzero((v[:,6]==ids[key])&(v[:,5]!=roles.index("Prime tower")))
            sections[key]=check_plug(rows,np.array([item["x"],item["y"]]),archive.parent/key)
            assert sections[key]["credit"]==entry["label"]
        else:
            sections[key]=grips.grip_section(item,rows,archive.parent)
    return sections


def compare_sections(work,report):
    """Check dimensional agreement in addition to auditing each individual pass."""
    a,b=[report[t]["sections"] for t in ("primary","reopened")]
    assert a.keys()==b.keys() and PART in a
    curves=[np.loadtxt(work/t/PART/"sections.csv",delimiter=",") for t in ("primary","reopened")]
    change=np.abs(curves[0]-curves[1]).max(axis=0)
    assert np.all(change<=[0,1.5,1.5,.025]),change
    assert np.allclose(a[PART]["pad_radii_mm"],b[PART]["pad_radii_mm"],rtol=0.,atol=.015)
    assert np.allclose(a[PART]["seat_support_mm"],b[PART]["seat_support_mm"],rtol=0.,atol=.015)
    sleeves={k:v for k,v in a.items() if k!=PART}
    subset={"primary":{"sections":sleeves}}
    grips.compare_sections(work,subset)
    report["reopen_max_change"]={PART:change.round(5).tolist(),**subset.get("reopen_max_change",{})}


def rehearsal(ledger):
    # Disposable state only. Exercise selection behind the six earlier grip
    # trials. Their originals and the real printer journal stay untouched.
    [grips]=OUT.parents[1].glob("carbon-rod-holders-r138-*/exports/stock.json")
    queue.register(ledger,grips,"Simulated earlier requests")
    queue.register(ledger,OUT/"stock.json","Rehearse one next-print request",next_plate=True)
    stock=list(queue.stock(ledger))
    assert len(stock)==7 and stock[0][0]["id"]==PART
    parts={r["id"]:(r,d,s) for r,d,s in stock}
    control=base.PLATE/base.KIT
    assert sha(control)==read(base.PLATE/"print-only.json")["sha256"]
    assert fixed.key_kit.check(base.NEW,[control],scope=base.SCOPE)==read(base.PLATE/"kit.json")
    offer=plates.propose(base.LAYOUT,control,stock,limit=1,grams=30,seconds=10800)
    assert [item["id"] for item in offer["extras"]]==[PART],offer.get("reason")
    assert offer["main"]["objects"]==sorted(base.NAMES)
    # Use only the installed part's own approved spare budget.
    _,_,spare=stock[0]
    small=plates.propose(base.LAYOUT,control,stock,grams=spare["grams"],seconds=spare["seconds"])
    assert small["extras"]==offer["extras"]
    return small,parts


def sources(offer,work):
    frame=read(base.LAYOUT.with_suffix(".frame.json"))
    assert sha(base.LAYOUT)==offer["layout_sha256"]==frame["layout_sha256"]
    assert frame["guide"]==sha(base.NEW)==read(NEW)["sources"]["parent_guide_sha256"]
    assert all(sha(base.PLATE/p["source"])==p["source_sha256"] for p in frame["parts"].values())
    assert frame["names"]==base.NAMES
    item,=offer["extras"]
    assert item["mesh"]==read(OUT/"assembly-fit.json")["sha256"]
    tr=np.vstack([model.PRINT,[0.,0.,0.,1.]])
    tr[:2,3]=item["x"],item["y"]
    frame["parts"][PART]=dict(assembly_to_machine=tr.tolist(),source_sha256=item["mesh"])
    frame["names"].append(PART)
    frame["guide"]=sha(NEW)
    frame["layout_sha256"]=sha(work/"layout.3mf")
    assert frame["names"]==fixed.key_kit.plan(NEW,scope=base.SCOPE,extras=[PART])
    assert CONTROL not in frame["names"]
    save(work/"layout.frame.json",frame)
    return frame


def check(work,offer,stock):
    layout=work/"layout.3mf"
    plates.check_layout_hashes(offer,stock,layout)
    frame=sources(offer,work)
    cfg=SimpleNamespace(LAYOUT=layout,NAMES=frame["names"],SCOPE=base.SCOPE,
                        FIXTURES=base.FIXTURES,TIES=base.TIES)
    checks.NAMES=verify118.NAMES=cfg.NAMES
    settings=checks.check_layout(layout,cfg.FIXTURES)
    motion=verify118.motion_settings(layout)
    prior=read(base.PLATE/"checks.json")
    sections=read(base.PLATE/"sections.json")
    combo=dict(layout=sha(layout),main=sha(base.LAYOUT),guide=sha(NEW),physical_fit_verified=False)

    def inspect(v,roles,ids,parts,folder):
        # Use the unchanged kit's own installed-part tests. The extra has its
        # own section review without adding the test square to the real plate.
        result=mount.review(v,roles,ids,parts,folder,guide=base.NEW)
        result["assembly"]=brace.details(v,roles,ids,parts)
        result["badges"]=mount.badges(v,roles,ids,folder,plate=base)
        sections=appended_sections(offer,folder/"Complete.gcode.3mf",cfg.NAMES,paths=(v,roles,ids))
        save(folder/PART/"section.json",sections[PART])
        return result

    for tag in ("primary","reopened"):
        file=work/tag/"Complete.gcode.3mf"
        assert verify118.motion_settings(file,motion["profile"])==motion
        native=plates.slice_info(file)
        plates.compare(offer,native,stock)
        data=fixed.section(file,settings,frame,recipe=cfg,guide=NEW,review=inspect,extras=[PART])
        data["sections"]={PART:read(file.parent/PART/"section.json")}
        data["weight"]=count(file)
        data["main_sections"]=study(file,layout,base.NEW)
        reference=prior[tag]
        assert sections[tag]["archive"]==reference["archive"]
        save(file.parent/"measured.json",data)
        for name in base.NAMES:
            assert data["parts"][name]==reference["parts"][name],name
        for key in ("carrier_foot","carrier_pads","guided"):
            assert data[key]==reference[key],key
        for key,value in data["holder"].items():
            assert value==reference["holder"][key],key
        assert data["main_sections"]=={**sections[tag],"archive":data["archive"]}
        combo[tag]=data
    compare_sections(work,combo)
    report=work/"combination.json"
    save(report,combo)
    # This command-free rehearsal never reaches the physical printer. Keep
    # even the offline packaging test in a separate, private test directory.
    test=work/"offline"
    test.mkdir(exist_ok=True)
    package=checks.package(work/"primary/Complete.gcode.3mf",test/"R142-rehearsal-print-only.3mf",
                           set(cfg.NAMES),[report,layout.with_suffix(".frame.json"),OUT/"assembly-fit.json"])
    kit=fixed.key_kit.check(NEW,[package],scope=base.SCOPE,extras=[PART])
    assert set(kit["requested"])==set(base.NAMES)|{PART}
    save(test/"kit.json",kit)


def run(work,action,inspection=None):
    with tempfile.TemporaryDirectory(dir=os.environ["AGENT_SCRATCH_DIR"]) as d:
        with queue.ledger(Path(d)/"simulation.db") as db:
            offer,stock=rehearsal(db)
            if action=="generate":
                work.mkdir(exist_ok=False,parents=True)
                save(work/"offer.json",offer)
                print(plates.compose(offer,stock,work/"layout.3mf"),flush=True)
                slice_pair(work)
            else:
                assert read(work/"offer.json")==offer
            if action=="review":
                dest=work/"offline/R142-rehearsal-print-only.3mf"
                proof=plates.review_candidate(offer,stock,work,dest,inspection)
                save(work/"review.json",proof)
                queue.reserve(db,"test",work/"offer.json",work/"review.json","Offline pair review")
                assert [k["id"] for k in queue.items(db) if k["state"]=="reserved"]==[PART]
                # Exercise both outcomes on the disposable ledger. All phase
                # records here are simulated. They have no route to a printer.
                db.execute("SAVEPOINT claim")
                queue.phase(db,"test","release","Simulated cancellation before send")
                assert all(k["state"]=="pending" for k in queue.items(db))
                assert next(queue.stock(db))[0]["id"]==PART
                db.execute("ROLLBACK TO claim")
                db.execute("RELEASE claim")
                queue.phase(db,"test","send-attempt","Simulation only")
                queue.reconcile(db,"test",{PART:dict(result="printed",evidence="Simulated part success")})
                queue.register(db,OUT/"stock.json","Check a recovery does not request a duplicate",next_plate=True)
                waiting={r["id"] for r,_,_ in queue.stock(db)}
                assert waiting==set(stock)-{PART} and len(waiting)==6
                print(proof,flush=True)
                print("Temporary ledger retained the plug on release and dropped it after success.")
            else:
                check(work,offer,stock)


if __name__=="__main__":
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument("folder",type=Path)
    p.add_argument("action",choices=("generate","audit","review"))
    p.add_argument("--inspection")
    args=p.parse_args()
    run(args.folder,args.action,args.inspection)
