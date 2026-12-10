"""Lifecycle contract tests. No containers, secrets, or host changes."""
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest

SCRIPT = Path(__file__).with_name("open-seo.sh")

FAKE = r'''
import json
import os
from pathlib import Path
import sys

name = Path(sys.argv[0]).name
args = sys.argv[1:]
with open(os.environ["CALLS"], "a") as log:
    print(json.dumps([name, *args]), file=log)
if name == "timeout":
    os.execvp(args[3], args[3:])
if name == "getconf":
    print(os.getenv("PAGE_SIZE", "4096"))
if name == "curl":
    print(os.getenv("HTTP", "200"))
if name == "sleep" and args == ["20"] and not os.getenv("FAIL_PROBES"):
    # Stop the otherwise-healthy supervisor after the initial ready signal.
    sys.exit(71)
if name == "podman":
    if args[0] == "stop" and "web-id" in args and os.getenv("FAIL_STOP"):
        sys.exit(125)
    if args[0] == "exec" and "-e" in args:
        bootstrapped = Path("bootstrapped").exists()
        print("closed" if bootstrapped else os.getenv("SIGNUP", "closed"))
    if args[:2] == ["exec", "-i"] and "create-user" in args:
        if sys.stdin.read() != "long test password\n":
            sys.exit(1)
        Path("bootstrapped").touch()
    if args[0] == "exec" and args[-1] == "http://127.0.0.1:8080/_openseo/ready":
        print(os.getenv("READY_HTTP", "204"))
    if args[0] == "exec" and args[-1] == "http://127.0.0.1:8090/":
        print(os.getenv("CRAWL_HTTP", "404"))
    if args[:2] == ["image", "exists"]:
        sys.exit(int(os.getenv("MISSING_IMAGE", "0")))
    if args[:2] == ["pod", "exists"]:
        sys.exit(int(os.getenv("POD_EXISTS_STATUS", "0")))
    if args[:2] == ["pod", "inspect"]:
        print(os.getenv("POD_OWNER", "1"), "pod-id")
    if args[0] == "ps":
        if "pod=pod-id" not in args:
            sys.exit(125)
        print("open-seo-hetzner-web web-id")
        print("open-seo-hetzner-storage storage-id")
        print("open-seo-hetzner-runtime runtime-id")
    if args[0] == "wait":
        print(os.getenv("INIT_EXIT", "0"))
if name == "curl" and os.getenv("FAIL_PROBES"):
    # Fail health probes only after the supervisor has signalled readiness.
    if '["systemd-notify", "--ready"]' in Path(os.environ["CALLS"]).read_text():
        sys.exit(1)
'''

class OpenSeoServiceTest(unittest.TestCase):
    def invoke(self, command="run", *, bootstrap=False, everyapp=False, **overrides):
        with tempfile.TemporaryDirectory() as directory:
            root = Path(directory)
            calls = root / "calls"
            calls.touch()
            fake = root / "fake"
            fake.write_text(f"#!{sys.executable}\n" + FAKE)
            fake.chmod(0o755)
            for tool in ("podman", "getconf", "curl", "sleep", "timeout", "mkdir", "systemd-notify"):
                (root / tool).symlink_to(fake)
            env = dict(os.environ, PATH=f"{root}:{os.environ['PATH']}", CALLS=str(calls),
                       STORAGE_ACCESS_KEY="a" * 24, STORAGE_SECRET_KEY="b" * 64)
            if everyapp:
                (root / "config/everyapp").mkdir(parents=True)
                for name in ("provider-token", "identity-public.pem"):
                    (root / "config/everyapp" / name).write_text("test fixture only")
                env.update(OPENSEO_DEPLOY_MODE="everyapp", GATEWAY_URL="https://portal.example.test",
                           OPENSEO_APP_IP="10.89.55.2", OPENSEO_IMAGE="sha256:" + "a" * 64, HTTP="401")
            env.update(overrides)
            if bootstrap:
                (root / "config").mkdir()
                (root / "config/bootstrap-password").write_text("long test password\n")
                env["OPENSEO_BOOTSTRAP_EMAIL"] = "admin@example.invalid"
            result = subprocess.run(["bash", str(SCRIPT), command], env=env, cwd=root,
                                    capture_output=True, text=True, timeout=20)
            return result, [json.loads(line) for line in calls.read_text().splitlines()]

    def test_only_nginx_is_published_and_ready_is_signalled_after_init(self):
        result, calls = self.invoke()
        self.assertEqual(result.returncode, 71)
        published = [call for call in calls if "--publish" in call]
        self.assertEqual(len(published), 1)
        self.assertEqual(published[0][published[0].index("--publish") + 1], "127.0.0.1:18446:80")
        runs = [call for call in calls if call[:2] == ["podman", "run"]]
        self.assertEqual([call[call.index("--name") + 1].removeprefix("open-seo-hetzner-")
                          for call in runs], ["storage", "runtime", "init", "crawl", "web"])
        self.assertLess(calls.index(["podman", "wait", "open-seo-hetzner-init"]), calls.index(runs[-1]))
        self.assertNotIn("b" * 64, json.dumps(calls))
        self.assertIn(["systemd-notify", "--ready"], calls)

    def test_everyapp_uses_pinned_app_image_and_separate_networks(self):
        result, calls = self.invoke(everyapp=True)
        self.assertEqual(result.returncode, 71, result.stderr)
        self.assertIn(["systemd-notify", "--ready"], calls)
        self.assertFalse(any("create-user" in call for call in calls))
        self.assertIn(["podman", "image", "exists", "sha256:" + "a" * 64], calls)
        pod = next(call for call in calls if call[:3] == ["podman", "pod", "create"])
        self.assertIn("ard-app-openseo:ip=10.89.55.2", pod)
        self.assertIn("ard-openseo-egress", pod)
        self.assertTrue(any("OPENSEO_RUNTIME_LISTEN=127.0.0.1:8080" in call for call in calls))
        self.assertTrue(any("RUSTFS_ADDRESS=127.0.0.1:9000" in call for call in calls))
        crawler = next(call for call in calls if "node" in call and "open-seo-hetzner-crawl" in call)
        self.assertIn("OPENSEO_CRAWL_LISTEN=127.0.0.1", crawler)
        self.assertTrue(any(value.endswith("/crawl-secret:/crawl-secret:ro") for value in crawler))
        self.assertFalse(any(value.endswith("/config:/config:ro") for value in crawler))

    def test_everyapp_refuses_readiness_if_unauthenticated_app_returns_success(self):
        result, calls = self.invoke(everyapp=True, HTTP="200")
        self.assertIn("did not become ready through nginx", result.stderr)
        self.assertNotIn(["systemd-notify", "--ready"], calls)

    def test_failed_migration_never_opens_web_or_signals_ready(self):
        result, calls = self.invoke(INIT_EXIT="1")
        self.assertNotEqual(result.returncode, 0)
        self.assertIn("init failed", result.stderr)
        self.assertFalse(any("open-seo-hetzner-web" in call for call in calls))
        self.assertNotIn(["systemd-notify", "--ready"], calls)

    def test_fresh_database_is_not_served_without_operator_credentials(self):
        result, calls = self.invoke(SIGNUP="open")
        self.assertIn("Set OPENSEO_BOOTSTRAP_EMAIL", result.stderr)
        self.assertFalse(any("open-seo-hetzner-web" in call for call in calls))

    def test_admin_is_created_via_stdin_before_web_starts(self):
        result, calls = self.invoke(SIGNUP="open", bootstrap=True)
        self.assertEqual(result.returncode, 71, result.stderr)
        admin = next(i for i, call in enumerate(calls) if "create-user" in call)
        web = next(i for i, call in enumerate(calls) if "open-seo-hetzner-web" in call)
        self.assertLess(admin, web)
        self.assertNotIn("long test password", json.dumps(calls))

    def test_crawl_gateway_must_respond_before_systemd_ready(self):
        result, calls = self.invoke(CRAWL_HTTP="503")
        self.assertIn("did not become ready through nginx", result.stderr)
        self.assertNotIn(["systemd-notify", "--ready"], calls)

    def test_redirect_is_not_readiness(self):
        result, calls = self.invoke(HTTP="302")
        self.assertIn("did not become ready through nginx", result.stderr)
        self.assertNotIn(["systemd-notify", "--ready"], calls)

    def test_repeated_health_failures_exit_for_systemd_restart(self):
        result, calls = self.invoke(FAIL_PROBES="1")
        self.assertIn("three consecutive health checks", result.stderr)
        self.assertEqual(calls.count(["sleep", "20"]), 3)

    def test_missing_secret_fails_before_any_podman_call(self):
        result, calls = self.invoke(STORAGE_SECRET_KEY="")
        self.assertIn("Set STORAGE_ACCESS_KEY", result.stderr)
        self.assertEqual(calls, [])

    def test_missing_image_fails_without_creating_pod(self):
        result, calls = self.invoke(MISSING_IMAGE="1")
        self.assertIn("Missing local image", result.stderr)
        self.assertFalse(any(call[:3] == ["podman", "pod", "create"] for call in calls))

    def test_cleanup_stops_runtime_before_storage_and_preserves_state(self):
        result, calls = self.invoke("cleanup")
        self.assertEqual(result.returncode, 0)
        stopped = [call[-1] for call in calls if call[:2] == ["podman", "stop"]]
        self.assertEqual(stopped, ["web-id", "runtime-id", "storage-id"])
        self.assertEqual(calls[-1], ["podman", "pod", "rm", "pod-id"])
        self.assertTrue(all(call[0] == "podman" for call in calls))

    def test_cleanup_continues_after_frontend_stop_failure(self):
        result, calls = self.invoke("cleanup", FAIL_STOP="1")
        self.assertIn("Could not stop open-seo-hetzner-web cleanly", result.stderr)
        self.assertEqual(calls[-1], ["podman", "pod", "rm", "pod-id"])

    def test_cleanup_refuses_unmanaged_pod(self):
        result, calls = self.invoke("cleanup", POD_OWNER="<no value>")
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual(len(calls), 2)

    def test_cleanup_is_idempotent_when_pod_is_absent(self):
        result, calls = self.invoke("cleanup", POD_EXISTS_STATUS="1")
        self.assertEqual(result.returncode, 0)
        self.assertEqual(len(calls), 1)


if __name__ == "__main__":
    unittest.main()
