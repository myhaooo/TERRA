#!/usr/bin/env python3
"""Re-run all four independent packages using the original V7 ZIP. No game writes."""
from pathlib import Path
import argparse, os, subprocess, sys, tempfile

root = Path(__file__).resolve().parent

def main() -> int:
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument("v7zip",help="Original V7 ZIP path")
    args=ap.parse_args()
    source=Path(args.v7zip).expanduser().resolve()
    if not source.is_file():
        ap.error("specify the original V7 ZIP, not the current game or an extracted folder")
    env={**os.environ,"V7_SOURCE":str(source),"PYTHONDONTWRITEBYTECODE":"1"}
    fail=[]
    def run(name, argv, extra_env=None):
        print(f"\n=== {name} ===",flush=True)
        try:
            result=subprocess.run([str(x) for x in argv],cwd=root,env={**env,**(extra_env or {})})
            code=result.returncode
        except FileNotFoundError as exc:
            print("Missing interpreter:",exc,file=sys.stderr);code=127
        if code: fail.append((name,code))
        return code
    run("T005-T006 turn system",[sys.executable,"-B",root/"turn_system/run_tests.py",source])
    run("T008-T023 map transport",[sys.executable,"-B",root/"map_transport/run_tests.py",source])
    with tempfile.TemporaryDirectory(prefix="earth-economy-") as d:
        fixture=Path(d)/"economy-fixture.json"
        if not run("T024-T036 extract economy fixture",[sys.executable,"-B",root/"economy/extract_spec.py",source,fixture]):
            run("T024-T036 economy",["node",root/"economy/test_economy.mjs",fixture])
    with tempfile.TemporaryDirectory(prefix="earth-governance-") as d:
        fixture=Path(d)/"governance-fixture.json"
        if not run("T037-T044 extract governance fixture",[sys.executable,"-B",root/"governance/extract_spec.py",source,fixture]):
            run("T037-T044 governance",["node",root/"governance/test_governance.mjs",fixture])
    with tempfile.TemporaryDirectory(prefix="earth-formations-") as d:
        fixture=Path(d)/"formations-fixture.json"
        if not run("T045/T051/T127-T130 extract formations fixture",[sys.executable,"-B",root/"formations/extract_spec.py",source,fixture]):
            run("T045/T051/T127-T130 formations",["node",root/"formations/test_formations.mjs",fixture])
    with tempfile.TemporaryDirectory(prefix="earth-event-engine-") as d:
        fixture=Path(d)/"event-data.json"
        if not run("T052-T078 extract event source",[sys.executable,"-B",root/"event_engine/load_v7.py",source,fixture]):
            extra={"V7_EVENT_DATA":str(fixture)}
            run("T052-T078 event engine",["node","--test",root/"event_engine/event_engine.test.mjs"],extra)
            run("Turn/event interface smoke tests",["node","--test",root/"cross_module.test.mjs"],extra)
    run("T079-T082 history and objectives",[sys.executable,"-B",root/"history_objectives/run_tests.py",source])
    run("T083-T098 base events",[sys.executable,"-B",root/"base_events/test_event_acceptance.py"])
    run("T099-T117 national events",[sys.executable,"-B",root/"national_events/test_national_acceptance.py"])
    with tempfile.TemporaryDirectory(prefix="earth-local-affairs-") as d:
        fixture=Path(d)/"local-data.json"
        if not run("T118/T134 extract local affairs fixture",[sys.executable,"-B",root/"local_affairs/extract_spec.py",source,fixture]):
            run("T118/T134 local affairs",["node","--test",root/"local_affairs/local_affairs.test.mjs"],{"V7_LOCAL_DATA":str(fixture)})
    print("\nIndependent test run complete:", "FAILED "+repr(fail) if fail else "PASS")
    print("Real game runtime was not tested. No task card is marked complete.")
    return int(bool(fail))
if __name__=="__main__":sys.exit(main())
