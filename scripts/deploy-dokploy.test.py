"""Integração Git isolada: python3 scripts/deploy-dokploy.test.py."""
import os
from pathlib import Path
import subprocess
import tempfile
import unittest


SCRIPT = Path(__file__).with_name("deploy-dokploy.sh").resolve()


class DeployTest(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.addCleanup(self.temp.cleanup)
        self.root = Path(self.temp.name)
        self.remote = self.root / "origin.git"
        self.repo = self.root / "repo"
        self.env = {**os.environ, "GIT_CONFIG_GLOBAL": os.devnull,
                    "GIT_CONFIG_NOSYSTEM": "1", "GIT_TERMINAL_PROMPT": "0"}
        self.run_cmd("git", "init", "--bare", str(self.remote), cwd=self.root)
        self.run_cmd("git", "init", "-b", "master", str(self.repo), cwd=self.root)
        self.git("config", "user.name", "Deploy Test")
        self.git("config", "user.email", "deploy@example.invalid")
        self.git("remote", "add", "origin", str(self.remote))
        self.initial = self.commit("initial")
        self.git("push", "origin", "master")

    def run_cmd(self, *args, cwd=None, check=True):
        return subprocess.run(args, cwd=cwd or self.repo, env=self.env,
                              text=True, capture_output=True, check=check)

    def git(self, *args):
        return self.run_cmd("git", *args).stdout.strip()

    def commit(self, message):
        self.git("commit", "--allow-empty", "-m", message)
        return self.git("rev-parse", "HEAD")

    def remote_ref(self, branch):
        return self.run_cmd("git", "--git-dir", str(self.remote), "rev-parse",
                            "--verify", f"refs/heads/{branch}", check=False)

    def deploy(self, target, success=True):
        result = self.run_cmd("bash", str(SCRIPT), target, check=False)
        self.assertEqual(result.returncode == 0, success, result.stdout + result.stderr)
        return result.stdout + result.stderr

    def test_zeus_only_updates_master(self):
        head = self.commit("zeus")
        self.deploy("zeus")
        self.assertEqual(self.remote_ref("master").stdout.strip(), head)
        self.assertNotEqual(self.remote_ref("deploy/public").returncode, 0)

    def test_public_creates_branch_without_checkout(self):
        self.deploy("public")
        self.assertEqual(self.remote_ref("deploy/public").stdout.strip(), self.initial)
        self.assertEqual(self.git("branch", "--show-current"), "master")
        self.assertEqual(self.git("status", "--porcelain"), "")
        self.assertIn("Nenhum novo deploy", self.deploy("public"))

    def test_public_requires_published_master(self):
        self.commit("unpublished")
        self.assertIn("deploy:zeus primeiro", self.deploy("public", success=False))
        self.assertEqual(self.remote_ref("master").stdout.strip(), self.initial)
        self.assertNotEqual(self.remote_ref("deploy/public").returncode, 0)

    def test_all_promotes_same_commit_and_advances_public(self):
        self.deploy("public")
        head = self.commit("both")
        self.deploy("all")
        for branch in ("master", "deploy/public"):
            self.assertEqual(self.remote_ref(branch).stdout.strip(), head)

    def test_automatic_commit_includes_tracked_new_and_deleted_files(self):
        for target in ("zeus", "all"):
            with self.subTest(target=target):
                tracked = self.repo / "tracked.txt"
                deleted = self.repo / "deleted.txt"
                tracked.write_text("before")
                deleted.write_text("before")
                self.git("add", "-A")
                self.commit("tracked files")
                tracked.write_text("after")
                deleted.unlink()
                (self.repo / "new.txt").write_text("new")
                self.env["DEPLOY_COMMIT_MESSAGE"] = "custom deploy message"
                self.deploy(target)
                head = self.git("rev-parse", "HEAD")
                self.assertEqual(self.git("log", "-1", "--format=%s"), "custom deploy message")
                self.assertEqual(self.git("status", "--porcelain"), "")
                self.assertEqual(self.remote_ref("master").stdout.strip(), head)
                if target == "all":
                    self.assertEqual(self.remote_ref("deploy/public").stdout.strip(), head)
                self.deploy(target)
                self.assertEqual(self.git("rev-parse", "HEAD"), head)

    def test_default_automatic_commit_message(self):
        (self.repo / "pending.txt").write_text("pending")
        self.env.pop("DEPLOY_COMMIT_MESSAGE", None)
        self.deploy("zeus")
        self.assertEqual(self.git("log", "-1", "--format=%s"),
                         "chore: save pending changes before deploy")

    def test_dirty_public_and_wrong_branch_are_rejected(self):
        dirty = self.repo / "pending.txt"
        dirty.write_text("pending")
        self.deploy("public", success=False)
        self.assertEqual(self.git("rev-parse", "HEAD"), self.initial)
        self.assertTrue(dirty.exists())
        dirty.unlink()
        self.git("checkout", "-b", "feature")
        self.deploy("zeus", success=False)
        self.assertEqual(self.remote_ref("master").stdout.strip(), self.initial)

    def test_remote_master_ahead_is_rejected(self):
        head = self.commit("remote ahead")
        self.git("push", "origin", "master")
        self.git("reset", "--hard", self.initial)
        self.deploy("all", success=False)
        self.assertEqual(self.remote_ref("master").stdout.strip(), head)

    def test_public_divergence_blocks_all_before_master_push(self):
        self.git("checkout", "-b", "other")
        public = self.commit("public divergence")
        self.git("push", "origin", "HEAD:refs/heads/deploy/public")
        self.git("checkout", "master")
        self.commit("new master")
        self.deploy("all", success=False)
        self.assertEqual(self.remote_ref("master").stdout.strip(), self.initial)
        self.assertEqual(self.remote_ref("deploy/public").stdout.strip(), public)

    def test_invalid_target_is_rejected(self):
        self.deploy("invalid", success=False)


if __name__ == "__main__":
    unittest.main()
