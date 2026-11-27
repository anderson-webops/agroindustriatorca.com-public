import argparse
import importlib.util
import json
import tarfile
from pathlib import Path

SCRIPT = Path(__file__).with_name("runtime-artifact.py")
SPEC = importlib.util.spec_from_file_location("runtime_artifact", SCRIPT)
artifact = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(artifact)
COMMIT = "b2032d8bc1023090e65f4552e02c064b5ad80c7c"
ARCHIVE_SHA256 = "10a84f008bf54699158500a796212ba1857452830e978682eb282e2f3e7f147d"


def extract(archive_path, destination):
    if artifact.digest(archive_path) != ARCHIVE_SHA256:
        raise ValueError("retained v1.4.0 archive digest mismatch")
    if destination.is_symlink() or not destination.is_dir() or any(destination.iterdir()):
        raise ValueError("retained destination must be an empty real directory")
    with tarfile.open(archive_path, "r:gz") as archive:
        with archive.extractfile("runtime/runtime-manifest.json") as source:
            manifest = json.load(source)
        if manifest.get("commit") != COMMIT:
            raise ValueError("retained v1.4.0 commit mismatch")
        artifact.use_retained_node24_contract(manifest)
        manifest = artifact.verified_archive_manifest(archive, "runtime")
        directories = [member for member in archive.getmembers() if member.isdir()]
        for member in sorted(directories, key=lambda entry: len(Path(entry.name).parts)):
            parts = Path(member.name.rstrip("/")).parts[1:]
            target = destination.joinpath(*parts)
            target.mkdir(mode=0o755, parents=True, exist_ok=True)
            target.chmod(member.mode & 0o777)
        for name in sorted([artifact.MANIFEST, *manifest["files"]]):
            parent = destination
            for part in Path(name).parts[:-1]:
                parent /= part
                parent.mkdir(mode=0o755, exist_ok=True)
                parent.chmod(0o755)
            member = archive.getmember("runtime/" + name)
            target = destination / name
            with archive.extractfile(member) as source, target.open("xb") as output:
                while chunk := source.read(1024 * 1024):
                    output.write(chunk)
            target.chmod(member.mode & 0o777)
    destination.chmod(0o755)
    artifact.validate(destination, manifest)
    return manifest


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("archive", type=Path)
    parser.add_argument("destination", type=Path)
    args = parser.parse_args()
    manifest = extract(args.archive, args.destination)
    print(json.dumps({
        "retainedCommit": COMMIT,
        "archiveSha256": ARCHIVE_SHA256,
        "files": len(manifest["files"]),
        "extractedWithoutRebuilding": True,
    }, sort_keys=True))


if __name__ == "__main__":
    main()
