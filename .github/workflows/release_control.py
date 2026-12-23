# Verify and release @switchfrog/browser from the protected source branch.
# Runs from a clean directory, with no imports or scripts from the package checkout.
import base64
import hashlib
import io
import json
import os
import re
import subprocess
import sys
import tarfile
import tempfile
import time
import urllib.error
import urllib.request
from pathlib import Path

REPO = "switchfrog/switchfrog-browser"
PACKAGE = "@switchfrog/browser"
URL = f"https://github.com/{REPO}"
REGISTRY = "https://registry.npmjs.org"
SLSA = "https://slsa.dev/provenance/v1"
FILES = {"package.json", "README.md", "LICENSE", "dist/index.js", "dist/index.d.ts", "dist/hosted.d.ts"}
RECEIPT = "release.json"
RELEASE_AUTHOR = "github-actions[bot]"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def version_key(version):
    require(
        re.fullmatch(r"2\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)", version), "Expected a stable v2 release"
    )
    return tuple(map(int, version.split(".")))


def authorize(command, env, event):
    releasing = command in ("check", "release")
    workflow = "release.yml" if releasing else "publish.yml"
    sha, ref = env["GITHUB_SHA"], env["GITHUB_REF"]
    actor, kind = env["GITHUB_ACTOR"], env["GITHUB_EVENT_NAME"]
    require(
        env["GITHUB_REPOSITORY"] == event["repository"]["full_name"] == REPO
        and event["repository"]["private"] is False
        and env["GITHUB_SERVER_URL"] == "https://github.com"
        and re.fullmatch("[0-9a-f]{40}", sha)
        and env["GITHUB_WORKFLOW_REF"] == f"{REPO}/.github/workflows/{workflow}@{ref}"
        and env["GITHUB_WORKFLOW_SHA"] == sha,
        "Unexpected workflow identity",
    )
    if command != "check":
        require(env["RELEASES_ENABLED"] == "true", "Releases disabled")
    maintainer = actor in env["BROWSER_RELEASE_MAINTAINERS"].split(",")
    if releasing:
        require(ref == "refs/heads/main", "Release only from main")
        if env["RELEASES_ENABLED"] == "true":
            require(env.get("GITHUB_REF_PROTECTED") == "true", "Release only from protected main")
        if kind == "workflow_dispatch":
            require(maintainer and event["inputs"]["expected_sha"] == sha, "Unapproved main dispatch")
        else:
            require(kind == "push" and event["after"] == sha, "Unexpected source push")
    else:
        require(
            kind == "workflow_dispatch" and (actor == RELEASE_AUTHOR or maintainer),
            "Unapproved publish dispatch",
        )
        require(ref.startswith("refs/tags/v"), "Publish only from version tags")
        version_key(ref.removeprefix("refs/tags/v"))


def gh(*args, body=None):
    return subprocess.check_output(["gh", *args], input=body, timeout=90)


def api(path, method="GET", **body):
    args = ["api", f"repos/{REPO}/{path}", "--method", method]
    if body:
        return json.loads(gh(*args, "--input", "-", body=json.dumps(body).encode()))
    return json.loads(gh(*args))


def source(sha, path):
    return gh(
        "api",
        f"repos/{REPO}/contents/{path}?ref={sha}",
        "-H",
        "Accept: application/vnd.github.raw+json",
    )


def package_identity(pkg, version):
    require(
        pkg["name"] == PACKAGE
        and pkg["version"] == version
        and pkg["repository"]["url"] == f"git+{URL}.git"
        and "directory" not in pkg["repository"]
        and pkg["publishConfig"] == {"access": "public", "provenance": True}
        and not pkg.get("private"),
        "Unexpected package identity",
    )


def manifest_at(sha):
    manifest = json.loads(source(sha, "release-manifest.json"))
    version = manifest["version"]
    version_key(version)
    package_identity(json.loads(source(sha, "package.json")), version)
    require(
        set(manifest) == {"name", "version", "files", "integrity"}
        and manifest["name"] == PACKAGE
        and set(manifest["files"]) == FILES
        and all(re.fullmatch("[a-f0-9]{64}", digest) for digest in manifest["files"].values())
        and re.fullmatch("sha512-[A-Za-z0-9+/]{86}==", manifest["integrity"]),
        "Invalid release manifest",
    )
    return manifest


def filename(manifest):
    return f"switchfrog-browser-{manifest['version']}.tgz"


def verify_archive(data, manifest):
    digest = base64.b64encode(hashlib.sha512(data).digest()).decode()
    require(manifest["integrity"] == "sha512-" + digest, "Archive integrity mismatch")
    remaining = {"package/" + name for name in FILES}
    with tarfile.open(fileobj=io.BytesIO(data), mode="r:gz") as archive:
        for member in archive:
            require(
                member.name in remaining and member.isfile() and member.size <= 2_000_000,
                "Unexpected, duplicate or unsafe archive member",
            )
            remaining.remove(member.name)
            path = member.name.removeprefix("package/")
            content = archive.extractfile(member).read()
            require(hashlib.sha256(content).hexdigest() == manifest["files"][path], f"Changed {path}")
            if path == "package.json":
                pkg = json.loads(content)
                package_identity(pkg, manifest["version"])
                require(
                    not {
                        "scripts",
                        "devDependencies",
                        "dependencies",
                        "optionalDependencies",
                        "peerDependencies",
                    }.intersection(pkg),
                    "Unexpected scripts or dependencies",
                )
    require(not remaining, "Incomplete package")


def asset_bytes(asset):
    require(asset["state"] == "uploaded", "Incomplete release asset")
    return gh(
        "api", f"repos/{REPO}/releases/assets/{asset['id']}", "-H", "Accept: application/octet-stream"
    )


def receipt(manifest, sha):
    return (json.dumps({**manifest, "commit": sha}, sort_keys=True, indent=2) + "\n").encode()


def released_archive(release, manifest, sha):
    tag = "v" + manifest["version"]
    require(
        release["tag_name"] == tag
        and release["author"]["login"] == RELEASE_AUTHOR
        and release["immutable"]
        and not release["draft"]
        and not release["prerelease"],
        "Expected an immutable, published release by GitHub Actions",
    )
    target = api("git/ref/tags/" + tag)["object"]
    require(
        target["type"] == "commit"
        and target["sha"] == sha
        and api(f"compare/{sha}...main")["merge_base_commit"]["sha"] == sha,
        "Release must point to the exact tagged commit on main",
    )
    assets = {asset["name"]: asset for asset in release["assets"]}
    require(
        len(release["assets"]) == 2
        and set(assets) == {filename(manifest), RECEIPT}
        and asset_bytes(assets[RECEIPT]) == receipt(manifest, sha),
        "Unexpected release assets",
    )
    data = asset_bytes(assets[filename(manifest)])
    verify_archive(data, manifest)
    return data


def same_package(left, right):
    require(
        left["version"] == right["version"]
        and all(left["files"][p] == right["files"][p] for p in FILES - {"README.md"}),
        "Shipped code changed without a version bump",
    )


def prepare_release(manifest, sha, directory, write, *, main_sha=None):
    main_sha = main_sha or sha
    version = manifest["version"]
    tag = "v" + version
    archive = directory / filename(manifest)
    require(not archive.is_symlink() and archive.is_file(), "No archive for this version")
    data = archive.read_bytes()
    verify_archive(data, manifest)
    require(api("git/ref/heads/main")["object"]["sha"] == main_sha, "Public main advanced")
    tags = {
        row["ref"].removeprefix("refs/tags/v"): row["object"]["sha"]
        for row in api("git/matching-refs/tags/v")
    }
    require(all(version_key(v) <= version_key(version) for v in tags), "Version regression")
    if sha != main_sha:
        # Resume only an interrupted release from the protected tag, never create a tag on an old commit.
        require(
            tags.get(version) == sha
            and api(f"compare/{sha}...{main_sha}")["merge_base_commit"]["sha"] == sha,
            "Recovery requires the exact existing tag on main",
        )
        same_package(manifest, manifest_at(main_sha))
    pages = json.loads(gh("api", "--paginate", "--slurp", f"repos/{REPO}/releases?per_page=100"))
    matches = [r for page in pages for r in page if r["tag_name"] == tag]
    require(len(matches) <= 1, "Ambiguous release")
    existing = matches[0] if matches else None
    if existing and not existing["draft"]:
        original = manifest_at(tags[version])
        released_archive(existing, original, tags[version])
        same_package(original, manifest)
        print(f"{tag} already released and verified.")
        return False

    require(
        tags.get(version, sha) == sha,
        "Existing tag points elsewhere. For an interrupted release, dispatch main with resume_sha set to the existing tag commit.",
    )
    # The publisher runs from the immutable tag, even when resuming an older commit.
    publisher = source(sha, ".github/workflows/publish.yml").decode()
    helper = source(sha, ".github/workflows/release_control.py")
    pins = re.findall(r"(?m)^[ \t]*echo '([0-9a-f]{64})  control\.py' \| sha256sum --check$", publisher)
    require(
        pins == [hashlib.sha256(helper).hexdigest()],
        f"Check the release_control.py pin in publish.yml at {sha} before releasing.",
    )
    notes = source(sha, "CHANGELOG.md").decode().split(f"\n## {version}\n")
    require(
        len(notes) == 2 and notes[1].split("\n## ")[0].strip(), "Missing or duplicate release notes"
    )
    body = notes[1].split("\n## ")[0].strip()
    if not write:
        return True
    require(registry_state(manifest) is None, "Version already on npm. Do not recreate its release.")
    if existing:
        require(
            existing["author"]["login"] == RELEASE_AUTHOR
            and not existing["prerelease"]
            and existing["target_commitish"] == sha
            and existing["body"].replace("\r\n", "\n") == body,
            "Conflicting draft",
        )
    if version not in tags:
        api("git/refs", "POST", ref=f"refs/tags/{tag}", sha=sha)
    if not existing:
        existing = api(
            "releases", "POST", tag_name=tag, target_commitish=sha, name=tag, body=body, draft=True
        )
    require(existing["author"]["login"] == RELEASE_AUTHOR, "Wrong release author")
    assets = {archive.name: data, RECEIPT: receipt(manifest, sha)}
    for asset in existing["assets"]:
        name = asset["name"]
        require(name in assets, "Conflicting draft asset")
        if existing["draft"] and asset["state"] == "starter" and asset.get("size") == 0:
            raise ValueError(
                f"On draft {tag}, verify and remove only the empty starter asset {name} "
                f"(ID {asset['id']}), then rerun release.yml."
            )
        require(asset_bytes(asset) == assets.pop(name), "Conflicting draft asset")
    for name, content in assets.items():
        path = directory / name
        if name == RECEIPT:
            with path.open("xb") as file:
                file.write(content)
        gh("release", "upload", tag, str(path), "--repo", REPO)
    release_id = existing["id"]
    draft = api(f"releases/{release_id}")
    require(
        draft["draft"]
        and draft["author"]["login"] == RELEASE_AUTHOR
        and not draft["prerelease"]
        and draft["target_commitish"] == sha
        and draft["body"].replace("\r\n", "\n") == body
        and draft["tag_name"] == tag
        and len(draft["assets"]) == 2
        and {a["name"]: asset_bytes(a) for a in draft["assets"]}
        == {archive.name: data, RECEIPT: receipt(manifest, sha)},
        "Draft changed",
    )
    require(
        api("git/ref/heads/main")["object"]["sha"] == main_sha
        and api("git/ref/tags/" + tag)["object"]["sha"] == sha,
        "Release target changed",
    )
    api(f"releases/{release_id}", "PATCH", draft=False)
    released_archive(api(f"releases/{release_id}"), manifest, sha)
    # GITHUB_TOKEN suppresses release events. Explicit dispatch runs publish.yml at this tag.
    try:
        gh(
            "api",
            f"repos/{REPO}/actions/workflows/publish.yml/dispatches",
            "--method",
            "POST",
            "-f",
            f"ref={tag}",
        )
    except subprocess.SubprocessError as error:
        raise RuntimeError(
            f"Check the publish runs for {tag}. If missing, dispatch publish.yml on that tag."
        ) from error
    return True


def registry(path):
    try:
        with urllib.request.urlopen(REGISTRY + path, timeout=20) as response:
            require(response.geturl() == REGISTRY + path, "Unexpected registry redirect")
            return json.load(response)
    except urllib.error.HTTPError as error:
        if error.code == 404:
            return None
        raise


def registry_state(manifest):
    """None means absent. An empty dict means already published but its tag is still propagating."""
    version = manifest["version"]
    package = registry("/@switchfrog%2fbrowser")
    require(package and package["name"] == PACKAGE, "Reserve the npm package name before publishing")
    latest = package["dist-tags"].get("latest")
    if latest and latest != "0.0.0-stage":
        require(version_key(latest) <= version_key(version), "A newer version is already latest")
    published = package["versions"].get(version)
    if published is None:
        require(latest != version, "Registry metadata has not converged")
        return None
    require(
        published["name"] == PACKAGE
        and published["version"] == version
        and published["dist"]["integrity"] == manifest["integrity"]
        and published["repository"]["url"] == f"git+{URL}.git",
        "Immutable npm version conflict",
    )
    return published if latest == version else {}


def verify_provenance(manifest, sha, statement):
    version = manifest["version"]
    ref = f"refs/tags/v{version}"
    digest = base64.b64decode(manifest["integrity"][7:], validate=True).hex()
    predicate = statement["predicate"]
    build = predicate["buildDefinition"]
    github = build["internalParameters"]["github"]
    require(
        statement["_type"] == "https://in-toto.io/Statement/v1"
        and statement["predicateType"] == SLSA
        and statement["subject"]
        == [{"name": f"pkg:npm/%40switchfrog/browser@{version}", "digest": {"sha512": digest}}]
        and build["buildType"]
        == "https://slsa-framework.github.io/github-actions-buildtypes/workflow/v1"
        and predicate["runDetails"]["builder"]["id"]
        == "https://github.com/actions/runner/github-hosted"
        and github["event_name"] == "workflow_dispatch"
        and github["repository_id"] == os.environ["GITHUB_REPOSITORY_ID"]
        and build["externalParameters"]["workflow"]
        == {"repository": URL, "ref": ref, "path": ".github/workflows/publish.yml"}
        and {"uri": f"git+{URL}@{ref}", "digest": {"gitCommit": sha}} in build["resolvedDependencies"],
        "Unexpected npm provenance",
    )


def verify_registry(manifest, sha):
    # npm can take several minutes to expose a new version and its provenance.
    # Check immediately, then every 30 seconds for seven minutes of the 10-minute job.
    for attempt in range(15):
        if attempt:
            time.sleep(30)
        metadata = registry_state(manifest)
        if not metadata:
            continue
        url = metadata["dist"].get("attestations", {}).get("url")
        if not url:
            continue
        require(
            url.startswith(REGISTRY + "/-/npm/v1/attestations/"), "Untrusted registry attestations URL"
        )
        bundle = registry(url[len(REGISTRY) :])
        for item in (bundle or {}).get("attestations", []):
            if item["predicateType"] == SLSA:
                payload = item["bundle"]["dsseEnvelope"]["payload"]
                verify_provenance(manifest, sha, json.loads(base64.b64decode(payload, validate=True)))
                return
    raise RuntimeError("Registry metadata or provenance pending. Retry the existing release.")


def npm(*args, cwd):
    subprocess.run(
        ["npm", *args, "--ignore-scripts", f"--registry={REGISTRY}"], cwd=cwd, check=True, timeout=120
    )


def consumer(manifest, archive=None):
    with tempfile.TemporaryDirectory() as consumer_dir:
        root = Path(consumer_dir)
        (root / "package.json").write_text('{"private":true}')
        version = manifest["version"]
        if archive:
            npm("install", str(archive), "--offline", "--no-audit", "--no-fund", cwd=root)
        else:
            npm("install", f"{PACKAGE}@{version}", "--no-audit", "--no-fund", cwd=root)
            npm("audit", "signatures", cwd=root)
        installed = json.loads((root / "package-lock.json").read_bytes())["packages"][
            "node_modules/" + PACKAGE
        ]
        require(
            installed["version"] == version and installed["integrity"] == manifest["integrity"],
            "Unexpected installed package",
        )
        subprocess.run(
            [
                "node",
                "--input-type=module",
                "-e",
                """
            import assert from 'node:assert/strict';
            import * as sdk from '@switchfrog/browser';
            assert.deepEqual(Object.keys(sdk).sort(), ['SwitchfrogLoadError', 'loadSwitchfrog']);
            assert.equal(await sdk.loadSwitchfrog(), null);
            await assert.rejects(import('@switchfrog/browser/hosted'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
        """,
            ],
            cwd=root,
            env={"PATH": os.environ["PATH"]},
            check=True,
            timeout=30,
        )


def main(command):
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_bytes())
    authorize(command, os.environ, event)
    sha = main_sha = os.environ["GITHUB_SHA"]
    if command in ("check", "release") and os.environ["GITHUB_EVENT_NAME"] == "workflow_dispatch":
        resume = event["inputs"].get("resume_sha")
        if resume:
            require(re.fullmatch("[0-9a-f]{40}", resume) and resume != main_sha, "Invalid recovery SHA")
            sha = resume
    manifest = manifest_at(sha)
    if command in ("check", "release"):
        directory = Path(os.environ["RUNNER_TEMP"]) / "archives"
        pending = prepare_release(
            manifest, sha, directory, write=command == "release", main_sha=main_sha
        )
        if command == "check":
            consumer(manifest, directory / filename(manifest))
            with open(os.environ["GITHUB_OUTPUT"], "a") as output:
                print(f"pending={str(pending).lower()}", file=output)
        return

    tag = "v" + manifest["version"]
    require(os.environ["GITHUB_REF"] == "refs/tags/" + tag, "Manifest and tag disagree")
    release = api(f"releases/tags/{tag}")
    data = released_archive(release, manifest, sha)
    if command == "verify":
        verify_registry(manifest, sha)
        consumer(manifest)
        return
    with tempfile.TemporaryDirectory() as temp:
        archive = Path(temp) / filename(manifest)
        archive.write_bytes(data)
        if command == "preflight":
            consumer(manifest, archive)
        elif command == "publish":
            if registry_state(manifest) is None:
                npm(
                    "publish",
                    str(archive),
                    "--access",
                    "public",
                    "--provenance",
                    "--tag",
                    "latest",
                    cwd=temp,
                )
            else:
                print("Version already present. Proceeding to signature and identity checks.")
        else:
            raise ValueError("Invalid operation")


if __name__ == "__main__":
    main(sys.argv[1])
