import fcntl
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile


assert os.geteuid() == 0 and os.uname().sysname == "Linux"
SOURCE = Path("/source")
tempfile.tempdir = "/fixture"
spec = importlib.util.spec_from_file_location("fixtures", SOURCE / "scripts/test_runtime_artifact.py")
fixtures = importlib.util.module_from_spec(spec)
spec.loader.exec_module(fixtures)
artifact = fixtures.artifact
STUB = r'''#!/usr/bin/python3
import json, os, pathlib, signal, sys
root = pathlib.Path(os.environ["FIXTURE_ROOT"])
mode = os.environ["FIXTURE_MODE"]
name = pathlib.Path(sys.argv[0]).name
args = sys.argv[1:]
current = root / "current"
candidate = current.is_symlink() and current.resolve().name.startswith("1.4.0-")
if name == "sleep": sys.exit(0)
if name == "nginx": sys.exit(1 if mode == "invalid-nginx" else 0)
if name == "systemctl":
    if args[0] == "is-active": sys.exit(0 if current.is_symlink() else 3)
    if args[0] == "restart" and candidate and mode == "interrupt" and not (root / "interrupted").exists():
        (root / "interrupted").touch()
        os.kill(os.getppid(), signal.SIGTERM)
    if args[0] == "restart" and not candidate and mode == "rollback-failure": sys.exit(1)
    sys.exit(0)
if name == "curl":
    if candidate and mode in {"bad-health", "first-failure", "rollback-failure", "current-contract-failure"}: sys.exit(22)
    url = next(value for value in args if value.startswith("http://"))
    output = pathlib.Path(args[args.index("--output") + 1])
    if "--dump-header" in args:
        pathlib.Path(args[args.index("--dump-header") + 1]).write_text("Cache-Control: no-store\n")
    if "--head" not in args and output != pathlib.Path("/dev/null"):
        if url.endswith("/deployment.json"):
            identity = json.loads((current / ".torca-release-prepared.json").read_text())
            output.write_text(json.dumps({"commit": identity["commitSha"], "tag": identity["release"]}))
        else:
            output.write_text('{"ok":true}')
    sys.exit(0)
raise SystemExit("Unexpected fixture command")
'''


def make_fixture(root, name, commit, version, package_mode=0o644, legacy=False):
    fixture = fixtures.RuntimeArtifactTests()
    fixture.commit = commit
    fixture.version = version
    fixture.setUp()
    (fixture.root / "package.json").chmod(package_mode)
    if legacy:
        manifest = fixture.manifest()
        manifest["contractSha256"] = artifact.RETAINED_NODE24_CONTRACT_SHA256
        artifact.write_manifest(fixture.root, manifest)
    else:
        manifest = fixture.add_manifest()
    archive = root / f"{name}.tar.gz"
    artifact.write_archive(fixture.root, archive, manifest)
    destination = root / "releases" / name
    shutil.copytree(fixture.root, destination)
    fixture.tearDown()
    return destination, archive, artifact.digest(archive)


Path("/usr/local/bin").mkdir(parents=True)
for command in ["curl", "nginx", "sleep", "systemctl"]:
    path = Path("/usr/local/bin") / command
    path.write_text(STUB)
    path.chmod(0o755)

modes = [
    "success", "bad-health", "interrupt", "rollback-failure",
    "missing-rollback-evidence", "wrong-digest", "tampered-rollback",
    "first-success", "first-failure", "lock-contention",
    "signed-mode-preserved", "mutable-archive", "invalid-nginx",
    "current-contract-success", "current-contract-failure",
    "retained-contract-tampered", "retained-candidate",
]
for mode in modes:
    root = Path("/fixture") / mode
    root.mkdir(mode=0o755)
    (root / "releases").mkdir(mode=0o755)
    control = root / "control"
    control.mkdir(mode=0o755)
    for source, destination in [
        (SOURCE / "scripts/runtime-artifact.py", "runtime-artifact.py"),
        (SOURCE / "deploy/runtime-artifact.json", "runtime-artifact.json"),
        (SOURCE / "deploy/runtime-artifact-node24.json", "runtime-artifact-node24.json"),
        (SOURCE / "deploy/systemd/promote-release.sh", "promote-release.sh"),
    ]:
        shutil.copyfile(source, control / destination)
        (control / destination).chmod(0o644)
    previous, rollback_archive, rollback_sha = make_fixture(
        root, "previous", "b" * 40, "1.3.3",
        legacy=not mode.startswith("current-contract-"),
    )
    package_mode = 0o640 if mode == "signed-mode-preserved" else 0o644
    _, archive, digest = make_fixture(
        root, "candidate-source", "a" * 40, "1.4.0", package_mode,
        legacy=mode == "retained-candidate",
    )
    current = root / "current"
    if not mode.startswith("first-"):
        current.symlink_to(previous)
    recovery = root / ".deployment-recovery"
    recovery.mkdir(mode=0o700)
    environment = {
        "PATH": "/usr/local/bin:/usr/bin:/bin",
        "CURRENT_LINK": str(current),
        "RELEASE_ROOT": str(root / "releases"),
        "NODE_BIN": "/runtime/node",
        "ROLLBACK_ARCHIVE": str(rollback_archive),
        "ROLLBACK_SHA256": rollback_sha,
        "ROLLBACK_COMMIT": "b" * 40,
        "FIXTURE_ROOT": str(root),
        "FIXTURE_MODE": mode,
        "TMPDIR": str(root),
    }
    if mode == "missing-rollback-evidence":
        del environment["ROLLBACK_ARCHIVE"]
    if mode == "wrong-digest":
        digest = "0" * 64
    if mode == "mutable-archive":
        archive.chmod(0o666)
    if mode == "tampered-rollback":
        (previous / "back-end/dist/server.js").write_text("tampered fixture\n")
    if mode == "retained-contract-tampered":
        retained_contract = control / "runtime-artifact-node24.json"
        retained_contract.write_bytes(retained_contract.read_bytes() + b"\n")
    lock = None
    if mode == "lock-contention":
        lock = (recovery / "promotion.lock").open("w")
        fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
    try:
        result = subprocess.run(
            ["bash", str(control / "promote-release.sh"), str(archive), digest, "a" * 40],
            env=environment, capture_output=True, text=True, timeout=20,
        )
    finally:
        if lock:
            lock.close()
    evidence = result.stdout + result.stderr
    succeeded = mode in {"success", "first-success", "signed-mode-preserved", "current-contract-success"}
    assert (result.returncode == 0) == succeeded, (mode, evidence)
    if succeeded:
        target = current.resolve()
        assert target.name == "1.4.0-" + "a" * 12, evidence
        assert target.stat().st_mode & 0o777 == 0o755
        assert (target / ".torca-release-prepared.json").stat().st_mode & 0o777 == 0o644
        assert (target / "package.json").stat().st_mode & 0o777 == package_mode
        artifact.validate(target, json.loads((target / artifact.MANIFEST).read_text()))
    elif mode == "first-failure":
        assert not current.exists(), evidence
    else:
        assert current.resolve() == previous, evidence
    records = list(recovery.glob("promotion-????????"))
    assert bool(records) == (mode == "rollback-failure"), (mode, evidence)
    if records:
        assert records[0].stat().st_mode & 0o777 == 0o600
        assert json.loads(records[0].read_text())["state"] == "rollback_failed"
    if mode == "interrupt":
        assert result.returncode == 143
    print(json.dumps({"promotionRecovery": mode, "result": "passed"}), flush=True)
