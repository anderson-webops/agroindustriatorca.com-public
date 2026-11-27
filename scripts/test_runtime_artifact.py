#!/usr/bin/env python3
"""Regression tests for the Torca immutable runtime artifact contract."""

import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tarfile
import tempfile
import unittest


SCRIPT = Path(__file__).with_name("runtime-artifact.py")
SPEC = importlib.util.spec_from_file_location("runtime_artifact", SCRIPT)
artifact = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(artifact)


class RuntimeArtifactTests(unittest.TestCase):
    commit = "a" * 40
    version = "1.3.1"

    def setUp(self):
        self.temporary = tempfile.TemporaryDirectory()
        self.root = Path(self.temporary.name) / "runtime"
        self.root.mkdir()
        package_dependencies = {
            "argon2": "1.0.0",
            "express": "1.0.0",
            "mongoose": "1.0.0",
        }
        files = {
            "package.json": {
                "name": "fixture",
                "version": self.version,
            },
            "front-end/package.json": {
                "name": "front-end",
                "version": self.version,
            },
            "back-end/package.json": {
                "name": "back-end",
                "version": self.version,
                "dependencies": package_dependencies,
            },
            artifact.IDENTITY: {
                "commitSha": self.commit,
                "preparedAt": "2026-09-20T12:00:00Z",
                "release": f"v{self.version}",
            },
            "front-end/dist/deployment.json": {
                "commit": self.commit,
                "tag": f"v{self.version}",
            },
            "back-end/dist/release.json": {
                "commit": self.commit,
                "tag": f"v{self.version}",
            },
            "package-lock.json": {
                "lockfileVersion": 3,
                "packages": {
                    "": {"version": self.version},
                    "back-end": {"dependencies": package_dependencies},
                    "front-end": {},
                    "node_modules/argon2": {"version": "1.0.0"},
                    "node_modules/express": {"version": "1.0.0"},
                    "node_modules/mongoose": {"version": "1.0.0"},
                },
            },
            "node_modules/argon2/package.json": {
                "name": "argon2",
                "version": "1.0.0",
            },
            "node_modules/express/package.json": {
                "name": "express",
                "version": "1.0.0",
            },
            "node_modules/mongoose/package.json": {
                "name": "mongoose",
                "version": "1.0.0",
            },
        }
        text_files = {
            "front-end/dist/index.html": "<!doctype html><title>fixture</title>",
            "front-end/dist/404/index.html": "<!doctype html><title>404</title>",
            "back-end/dist/server.js": "console.log('fixture')\n",
            "node_modules/argon2/prebuilds/linux-arm64/argon2.armv8.glibc.node": "fixture-native-binding",
        }
        for name, value in files.items():
            self.write(name, json.dumps(value) + "\n")
        for name, value in text_files.items():
            self.write(name, value)
        self.normalize_modes()

    def tearDown(self):
        self.temporary.cleanup()

    def write(self, name, value):
        target = self.root / name
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(value)

    def normalize_modes(self):
        for path in self.root.rglob("*"):
            path.chmod(0o755 if path.is_dir() else 0o644)

    def manifest(self):
        return {
            "commit": self.commit,
            "contractSha256": artifact.contract_digest(),
            "contractVersion": artifact.CONTRACT["version"],
            "files": artifact.inventory(self.root),
            "format": 1,
        }

    def add_manifest(self):
        manifest = self.manifest()
        artifact.write_manifest(self.root, manifest)
        return manifest

    def test_manifest_mode_is_stable_under_group_writable_umask(self):
        previous_umask = os.umask(0o002)
        try:
            manifest = self.add_manifest()
        finally:
            os.umask(previous_umask)
        self.assertEqual(
            (self.root / artifact.MANIFEST).stat().st_mode & 0o777,
            0o644,
        )
        self.assertEqual(artifact.validate(self.root, manifest), manifest)

    def test_accepts_complete_reviewed_runtime(self):
        artifact.validate(self.root, self.manifest())

    def test_identity_writer_preserves_readability_under_restrictive_umask(self):
        identity = self.root / artifact.IDENTITY
        writer = SCRIPT.with_name("write-runtime-identity.mjs")
        for mask in (0o077, 0o002):
            with self.subTest(umask=oct(mask)):
                identity.unlink()
                (self.root / artifact.MANIFEST).unlink(missing_ok=True)
                subprocess.run(
                    [
                        "node",
                        str(writer),
                        str(self.root),
                        self.commit,
                        f"v{self.version}",
                        "2026-09-20T12:00:00Z",
                    ],
                    check=True,
                    capture_output=True,
                    umask=mask,
                )
                self.assertEqual(identity.stat().st_mode & 0o777, 0o644)
                manifest = self.add_manifest()
                artifact.validate(self.root, manifest)
                archive_path = Path(self.temporary.name) / f"{mask}.tar.gz"
                artifact.write_archive(self.root, archive_path, manifest)
                with tarfile.open(archive_path, "r:gz") as archive:
                    self.assertEqual(archive.getmember(artifact.IDENTITY).mode, 0o644)

    def test_identity_writer_rejects_existing_files_and_links(self):
        identity = self.root / artifact.IDENTITY
        original = identity.read_bytes()
        target = self.root / "existing.json"
        target.write_bytes(original)
        for kind in ("regular", "symlink", "hardlink"):
            with self.subTest(kind=kind):
                if kind != "regular":
                    identity.unlink()
                    if kind == "symlink":
                        identity.symlink_to(target)
                    else:
                        os.link(target, identity)
                result = subprocess.run(
                    [
                        "node",
                        str(SCRIPT.with_name("write-runtime-identity.mjs")),
                        str(self.root),
                        self.commit,
                        f"v{self.version}",
                        "2026-09-21T12:00:00Z",
                    ],
                    capture_output=True,
                )
                self.assertNotEqual(result.returncode, 0)
                self.assertEqual(identity.read_bytes(), original)
                self.assertEqual(target.read_bytes(), original)

    def test_rejects_service_unreadable_identity(self):
        (self.root / artifact.IDENTITY).chmod(0o600)
        with self.assertRaisesRegex(ValueError, "release identity mode"):
            artifact.validate(self.root, self.manifest())

    def test_rejects_hash_drift(self):
        manifest = self.manifest()
        (self.root / "back-end/dist/server.js").write_text("tampered\n")
        with self.assertRaisesRegex(ValueError, "hashes differ"):
            artifact.validate(self.root, manifest)

    def test_rejects_links_and_hard_links(self):
        target = self.root / "back-end/dist/server.js"
        symbolic = self.root / "back-end/dist/linked.js"
        symbolic.symlink_to(target)
        with self.assertRaisesRegex(ValueError, "unsafe artifact object"):
            artifact.inventory(self.root)
        symbolic.unlink()

        hard = self.root / "back-end/dist/hard.js"
        os.link(target, hard)
        with self.assertRaisesRegex(ValueError, "hard-linked artifact file"):
            artifact.inventory(self.root)

    def test_rejects_private_files_and_unreviewed_native_bindings(self):
        secret = self.root / "back-end/dist/.env"
        secret.write_text("SECRET=value\n")
        secret.chmod(0o644)
        with self.assertRaisesRegex(ValueError, "forbidden private"):
            artifact.inventory(self.root)
        secret.unlink()

        self.write("node_modules/argon2/extra.node", "unreviewed")
        self.normalize_modes()
        with self.assertRaisesRegex(ValueError, "native binding inventory"):
            artifact.validate(self.root, self.manifest())

    def test_rejects_development_or_unlocked_runtime_packages(self):
        lock_path = self.root / "package-lock.json"
        lock = json.loads(lock_path.read_text())
        lock["packages"]["node_modules/express"]["dev"] = True
        lock_path.write_text(json.dumps(lock) + "\n")
        with self.assertRaisesRegex(ValueError, "development dependency"):
            artifact.validate(self.root, self.manifest())

    def test_archive_round_trip_is_digest_and_commit_bound(self):
        manifest = self.add_manifest()
        archive_path = Path(self.temporary.name) / "runtime.tar.gz"
        artifact.write_archive(self.root, archive_path, manifest)
        archive_sha = artifact.digest(archive_path)
        unpacked = Path(self.temporary.name) / "unpacked"
        unpacked.mkdir()
        previous_umask = os.umask(0o002)
        try:
            result = artifact.unpack(
                unpacked, archive_path, archive_sha, self.commit
            )
        finally:
            os.umask(previous_umask)
        self.assertEqual(result, manifest)
        with self.assertRaisesRegex(ValueError, "archive hash mismatch"):
            empty = Path(self.temporary.name) / "wrong-sha"
            empty.mkdir()
            artifact.unpack(empty, archive_path, "0" * 64, self.commit)

    def test_rejects_archive_traversal(self):
        archive_path = Path(self.temporary.name) / "unsafe.tar.gz"
        payload = Path(self.temporary.name) / "payload"
        payload.write_text("unsafe")
        with tarfile.open(archive_path, "w:gz") as archive:
            archive.add(payload, arcname="../escape")
        with tarfile.open(archive_path, "r:gz") as archive:
            with self.assertRaisesRegex(ValueError, "unsafe artifact path"):
                artifact.safe_archive_members(archive)

    def test_unpack_preserves_recorded_modes_under_restrictive_umask(self):
        package = self.root / "package.json"
        package.chmod(0o640)
        archive_path = self.root.parent / "retained-modes.tar.gz"
        artifact.write_archive(self.root, archive_path, self.add_manifest())
        target = self.root.parent / "unpacked"
        target.mkdir(mode=0o700)
        previous = os.umask(0o077)
        try:
            artifact.unpack(target, archive_path, artifact.digest(archive_path), self.commit)
        finally:
            os.umask(previous)
        self.assertEqual(target.stat().st_mode & 0o777, 0o755)
        self.assertEqual((target / "package.json").stat().st_mode & 0o777, 0o640)
        self.assertEqual((target / artifact.IDENTITY).stat().st_mode & 0o777, 0o644)

    def test_rejects_identity_drift(self):
        identity = self.root / artifact.IDENTITY
        value = json.loads(identity.read_text())
        value["commitSha"] = "b" * 40
        identity.write_text(json.dumps(value) + "\n")
        with self.assertRaisesRegex(ValueError, "release identity"):
            artifact.validate(self.root, self.manifest())

    def retained_archive(self, native=False):
        manifest = self.manifest()
        manifest["contractSha256"] = artifact.RETAINED_NODE24_CONTRACT_SHA256
        artifact.write_manifest(self.root, manifest)
        archive_path = self.root.parent / "retained.tar.gz"
        if native:
            self.root.chmod(0o755)
            with tarfile.open(archive_path, "w:gz") as archive:
                archive.add(self.root, arcname="runtime")
        else:
            artifact.write_archive(self.root, archive_path, manifest)
        return archive_path

    def retained_command(self, archive_path, *options, environment=None):
        return subprocess.run([
            sys.executable, "-B", str(SCRIPT), "verify", str(self.root),
            "--archive", str(archive_path), "--sha256", artifact.digest(archive_path),
            "--commit", self.commit, *options,
        ], check=False, capture_output=True, text=True, env=environment)

    def test_retained_contract_preserves_published_bytes(self):
        retained = SCRIPT.parent.parent / "deploy/runtime-artifact-node24.json"
        self.assertEqual(artifact.digest(retained), artifact.RETAINED_NODE24_CONTRACT_SHA256)
        self.assertEqual(artifact.CONTRACT["runtime"]["node"], "26.13.1")
        self.assertEqual(json.loads(retained.read_text())["runtime"]["node"], "24.18.1")

    def test_retained_payload_is_not_a_new_candidate(self):
        archive_path = self.retained_archive()
        result = self.retained_command(archive_path)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("runtime contract digest mismatch", result.stderr)
        target = self.root.parent / "candidate"
        target.mkdir()
        result = subprocess.run([
            sys.executable, "-B", str(SCRIPT), "unpack", str(target),
            "--archive", str(archive_path), "--sha256", artifact.digest(archive_path),
            "--commit", self.commit,
        ], check=False, capture_output=True, text=True)
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("runtime contract digest mismatch", result.stderr)

    def test_retained_payload_requires_independent_archive_and_commit(self):
        archive_path = self.retained_archive()
        result = self.retained_command(archive_path, "--allow-retained-node24")
        self.assertEqual(result.returncode, 0, result.stderr)
        for missing in ["--archive", "--sha256", "--commit"]:
            arguments = [
                "--archive", str(archive_path), "--sha256", artifact.digest(archive_path),
                "--commit", self.commit,
            ]
            position = arguments.index(missing)
            del arguments[position:position + 2]
            result = subprocess.run([
                sys.executable, "-B", str(SCRIPT), "verify", str(self.root),
                "--allow-retained-node24", *arguments,
            ], check=False, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0, missing)
            self.assertIn("retained verification requires", result.stderr)
        result = self.retained_command(
            archive_path, "--allow-retained-node24", "--commit", "b" * 40,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("source identity mismatch", result.stderr)

    def test_retained_mode_is_verification_only(self):
        archive_path = self.retained_archive()
        for operation in ["pack", "unpack"]:
            result = subprocess.run([
                sys.executable, "-B", str(SCRIPT), operation, str(self.root),
                "--allow-retained-node24", "--archive", str(archive_path),
                "--sha256", artifact.digest(archive_path), "--commit", self.commit,
            ], check=False, capture_output=True, text=True)
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("retained verification requires", result.stderr)

    def test_native_retained_archive_requires_explicit_prefix(self):
        archive_path = self.retained_archive(native=True)
        result = self.retained_command(archive_path, "--allow-retained-node24")
        self.assertNotEqual(result.returncode, 0)
        result = self.retained_command(
            archive_path, "--allow-retained-node24", "--archive-prefix", "runtime",
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        result = self.retained_command(archive_path, "--archive-prefix", "runtime")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("prefixes require bound retained verification", result.stderr)

    def test_retained_contract_tampering_is_rejected(self):
        archive_path = self.retained_archive()
        controls = self.root.parent / "controls"
        controls.mkdir()
        current = controls / "runtime-artifact.json"
        shutil.copyfile(artifact.CONTRACT_PATH, current)
        retained = SCRIPT.parent.parent / "deploy/runtime-artifact-node24.json"
        (controls / retained.name).write_bytes(retained.read_bytes() + b"\n")
        environment = {**os.environ, "TORCA_RUNTIME_CONTRACT": str(current)}
        result = self.retained_command(
            archive_path, "--allow-retained-node24", environment=environment,
        )
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("retained Node 24 contract digest mismatch", result.stderr)

    def test_retained_native_prefix_does_not_allow_traversal_or_links(self):
        manifest = self.manifest()
        manifest["contractSha256"] = artifact.RETAINED_NODE24_CONTRACT_SHA256
        artifact.write_manifest(self.root, manifest)
        self.root.chmod(0o755)
        for name, entry_type in [
            ("runtime/../escape", tarfile.REGTYPE),
            ("runtime/back-end/dist/link.js", tarfile.SYMTYPE),
        ]:
            archive_path = self.root.parent / "unsafe-native.tar.gz"
            with tarfile.open(archive_path, "w:gz") as archive:
                archive.add(self.root, arcname="runtime")
                member = tarfile.TarInfo(name)
                member.type = entry_type
                member.mode = 0o644
                if entry_type == tarfile.SYMTYPE:
                    member.linkname = "../../outside"
                archive.addfile(member)
            result = self.retained_command(
                archive_path, "--allow-retained-node24", "--archive-prefix", "runtime",
            )
            self.assertNotEqual(result.returncode, 0)
            self.assertIn("unsafe", result.stderr)


if __name__ == "__main__":
    unittest.main()
