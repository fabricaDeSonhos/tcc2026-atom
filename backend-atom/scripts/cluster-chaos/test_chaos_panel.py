#!/usr/bin/env python3
"""Testes do painel de falhas e do agente (sem rede e sem Docker real)."""
import json
import os
import stat
import sys
import tempfile
import threading
import time
import unittest
import urllib.error
import urllib.request
from pathlib import Path

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE))
import chaos_panel as cp  # noqa: E402

AGENT = HERE / "cubs-chaos-agent"

FAKE_DOCKER = """#!/bin/sh
# docker falso: estado em $FAKE_STATE, chamadas registradas em $FAKE_LOG
echo "$*" >> "$FAKE_LOG"
case "$1" in
  info) exit 0 ;;
  inspect)
    case "$3" in
      *compose.service*) [ "$4" = "$FAKE_NAME" ] || exit 1; echo "${FAKE_SERVICE:-rqlite}" ;;
      *State.Status*) cat "$FAKE_STATE" ;;
    esac ;;
  stop) echo exited > "$FAKE_STATE" ;;
  start|unpause) echo running > "$FAKE_STATE" ;;
  pause) echo paused > "$FAKE_STATE" ;;
  *) exit 9 ;;
esac
"""


class AgentTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="chaos-agent-")
        folder = Path(self.tmp.name)
        docker = folder / "docker"
        docker.write_text(FAKE_DOCKER)
        docker.chmod(docker.stat().st_mode | stat.S_IEXEC)
        self.state = folder / "state"
        self.state.write_text("running\n")
        self.log = folder / "log"
        self.log.write_text("")
        self.name = f"fake-rqlite-{os.getpid()}"
        self.env = {"PATH": f"{folder}:{os.environ['PATH']}", "FAKE_STATE": str(self.state),
                    "FAKE_LOG": str(self.log), "FAKE_NAME": self.name,
                    "CUBS_CHAOS_CONTAINER": self.name}

    def tearDown(self):
        Path(f"/tmp/cubs-chaos-pause-{self.name}").unlink(missing_ok=True)
        self.tmp.cleanup()

    def run_agent(self, *args, **env):
        import subprocess
        return subprocess.run(["/bin/sh", str(AGENT), *args], env={**self.env, **env},
                              text=True, capture_output=True, timeout=20)

    def test_state_stop_start(self):
        self.assertEqual(self.run_agent("state").stdout.strip(), "running")
        self.assertEqual(self.run_agent("stop").stdout.strip(), "exited")
        self.assertIn("stop --time 30 " + self.name, self.log.read_text())
        self.assertEqual(self.run_agent("start").stdout.strip(), "running")

    def test_rejects_unknown_verbs_and_injection(self):
        for request in ("rm", "state; rm -rf /", "pause 5 && id", "stop now", "STATE", "pause",
                        "pause 0", "pause 121", "pause abc", "compose down"):
            result = self.run_agent(SSH_ORIGINAL_COMMAND=request)
            self.assertEqual(result.returncode, 2, request)
        self.assertNotIn("rm", self.log.read_text().replace("rqlite", ""))

    def test_ssh_original_command_is_used(self):
        result = self.run_agent("stop", SSH_ORIGINAL_COMMAND="state")
        self.assertEqual(result.stdout.strip(), "running")
        self.assertNotIn("stop", self.log.read_text())

    def test_refuses_container_that_is_not_rqlite(self):
        result = self.run_agent("stop", FAKE_SERVICE="backend")
        self.assertEqual(result.returncode, 2)
        self.assertIn("não é o serviço rqlite", result.stderr)
        result = self.run_agent("stop", CUBS_CHAOS_CONTAINER="outro")
        self.assertEqual(result.returncode, 2)
        result = self.run_agent("stop", CUBS_CHAOS_CONTAINER="a;b")
        self.assertEqual(result.returncode, 2)

    def test_pause_resumes_by_itself_once(self):
        result = self.run_agent("pause", "1")
        self.assertEqual(result.stdout.strip(), "paused", result.stderr)
        self.assertEqual(self.run_agent("pause", "1").returncode, 2)  # já pausado
        deadline = time.time() + 6
        while time.time() < deadline and self.state.read_text().strip() != "running":
            time.sleep(0.1)
        self.assertEqual(self.state.read_text().strip(), "running")

    def test_manual_resume_cancels_old_timer(self):
        self.assertEqual(self.run_agent("pause", "2").returncode, 0)
        self.assertEqual(self.run_agent("unpause").stdout.strip(), "running")
        self.assertEqual(self.run_agent("pause", "60").returncode, 0)
        time.sleep(3)  # o timer de 2 s não pode retomar a pausa nova
        self.assertEqual(self.state.read_text().strip(), "paused")
        self.assertEqual(self.run_agent("stop").stdout.strip(), "exited")
        self.assertLess(self.log.read_text().index("unpause"), self.log.read_text().rindex("stop"))


def wait_idle(nodes, limit=3.0):
    deadline = time.time() + limit
    while time.time() < deadline and any(node.busy for node in nodes):
        time.sleep(0.02)
    time.sleep(0.05)


class FakeClock:
    def __init__(self):
        self.now = 1_000_000.0

    def __call__(self):
        return self.now

    def advance(self, seconds):
        self.now += seconds


class FakeNode(cp.Node):
    def __init__(self, node_id, label):
        super().__init__({"id": node_id, "label": label, "api": "http://x", "agent": ["true"]},
                         None)
        self.calls = []
        self.fail = None

    def run_agent(self, *args, timeout=75.0):
        self.calls.append(args)
        if self.fail:
            raise cp.AgentError(self.fail)
        return {"stop": "exited", "start": "running", "pause": "paused",
                "unpause": "running", "state": self.container}[args[0]]


class PanelTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="chaos-panel-")
        self.clock = FakeClock()
        self.nodes = [FakeNode("1", "Blumenau"), FakeNode("ifc-videira", "Videira"),
                      FakeNode("ifc-riodosul", "Rio do Sul")]
        self.panel = cp.Panel(self.nodes, Path(self.tmp.name) / "events.jsonl", [15, 45],
                              clock=self.clock)
        self.set_cluster(leader="1", term=4)

    def tearDown(self):
        wait_idle(self.nodes)
        self.tmp.cleanup()

    def node(self, node_id):
        return self.panel.nodes[node_id]

    def set_cluster(self, leader, term, applied=100, down=(), paused=()):
        for node in self.nodes:
            node.container = "paused" if node.id in paused else (
                "exited" if node.id in down else "running")
            node.container_at = self.clock() - 0.1
            if node.id in down or node.id in paused:
                node.status_at = min(node.status_at, self.clock() - 5)
                continue
            node.status = {"state": "Leader" if node.id == leader else "Follower",
                           "term": term, "applied": applied, "commit": applied, "voter": True,
                           "leader": leader}
            node.status_at = self.clock()

    def succeed_probe(self):
        self.panel.probe_log.append((self.clock() - 0.2, self.clock(), True, "1"))
        self.panel.last_success = self.clock()

    def run_now(self, node_id, action, secs=None):
        nonce = self.panel.issue_nonce(node_id, action, secs)
        message = self.panel.redeem(nonce)
        for thread in threading.enumerate():
            if thread is not threading.current_thread() and thread.daemon:
                thread.join(timeout=2)
        return message

    def events(self):
        path = Path(self.tmp.name) / "events.jsonl"
        return [json.loads(line) for line in path.read_text().splitlines()] if path.exists() else []

    def test_snapshot_reports_leader_quorum_and_consensus(self):
        self.succeed_probe()
        view = self.panel.snapshot()
        self.assertEqual(view["leader"], "1")
        self.assertEqual(len(view["up_voters"]), 3)
        self.assertTrue(view["consensus"])
        self.clock.advance(2.5)
        self.assertFalse(self.panel.snapshot()["consensus"])

    def test_highest_term_wins_and_same_term_is_flagged(self):
        self.node("ifc-videira").status.update(state="Leader", term=5)
        self.assertEqual(self.panel.snapshot()["leader"], "ifc-videira")
        self.node("ifc-videira").status.update(term=4)
        self.assertTrue(self.panel.snapshot()["split"])

    def test_quorum_guard_blocks_second_failure(self):
        self.set_cluster(leader="1", term=4, down=("ifc-videira",))
        self.assertIn("bloqueado", self.panel.check("ifc-riodosul", "stop"))
        self.assertIn("bloqueado", self.panel.check("1", "pause", 15))
        self.assertIsNone(self.panel.check("ifc-videira", "start"))

    def test_pause_only_for_leader_and_allowed_durations(self):
        self.assertIn("não é o líder", self.panel.check("ifc-videira", "pause", 15))
        self.assertIn("não permitida", self.panel.check("1", "pause", 99))
        self.assertIsNone(self.panel.check("1", "pause", 15))
        self.assertIn("não está parado", self.panel.check("1", "start"))
        self.assertIn("não está pausado", self.panel.check("1", "unpause"))

    def test_unknown_container_state_blocks_actions(self):
        self.node("1").container = None
        self.node("1").container_error = "ssh falhou"
        self.assertIn("desconhecido", self.panel.check("1", "stop"))

    def test_nonce_is_single_use_and_expires(self):
        nonce = self.panel.issue_nonce("ifc-videira", "stop", None)
        self.clock.advance(cp.NONCE_TTL + 1)
        self.set_cluster(leader="1", term=4)
        self.assertIn("expirada", self.panel.redeem(nonce))
        nonce = self.panel.issue_nonce("ifc-videira", "stop", None)
        self.assertIn("enviado", self.panel.redeem(nonce))
        self.assertIn("expirada", self.panel.redeem(nonce))

    def test_guard_is_rechecked_when_confirming(self):
        nonce = self.panel.issue_nonce("ifc-riodosul", "stop", None)
        self.set_cluster(leader="1", term=4, down=("ifc-videira",))
        self.assertIn("bloqueado", self.panel.redeem(nonce))
        self.assertEqual(self.node("ifc-riodosul").calls, [])
        self.assertEqual(self.events()[-1]["tipo"], "acao_recusada")

    def test_leader_timeout_measurement(self):
        self.succeed_probe()
        self.panel.tick()
        self.assertIn("enviado", self.run_now("1", "pause", 15))
        self.assertEqual(self.node("1").calls, [("pause", "15")])
        self.assertEqual(self.node("1").container, "paused")
        self.panel.tick()
        # 2,4 s sem sucesso nas sondas, depois Videira assume no term 5
        self.clock.advance(1.2)
        self.panel.tick()
        self.clock.advance(1.2)
        self.set_cluster(leader="ifc-videira", term=5, paused=("1",))
        self.succeed_probe()
        self.panel.tick()
        m = self.panel.measure
        self.assertEqual(m["novo_lider"], "ifc-videira")
        self.assertAlmostEqual(m["s_novo_lider"], 2.4, places=3)
        self.assertAlmostEqual(m["s_sem_consenso"], 2.4, places=3)
        self.assertIsNotNone(m["s_no_saiu"])
        self.assertFalse(m.get("fim"))
        # a retomada automática devolve o ex-líder como seguidor sincronizado
        for _ in range(14):
            self.clock.advance(1)
            self.set_cluster(leader="ifc-videira", term=5, paused=("1",))
            self.succeed_probe()
            self.panel.tick()
        self.assertFalse(self.panel.measure.get("fim"))
        self.node("1").status = {"state": "Follower", "term": 5, "applied": 100, "commit": 100,
                                 "voter": True, "leader": "ifc-videira"}
        self.node("1").status_at = self.clock()
        for other in ("ifc-videira", "ifc-riodosul"):
            self.node(other).status_at = self.clock()
        self.succeed_probe()
        self.panel.tick()
        m = self.panel.measure
        self.assertTrue(m["fim"])
        self.assertIsNotNone(m["s_no_voltou"])
        self.assertIn("novo líder Videira em 2,4 s", m["resumo"])
        self.assertIn("consenso fora ~2,4 s", m["resumo"])
        kinds = [e["tipo"] for e in self.events()]
        self.assertIn("lider", kinds)
        self.assertIn("amostra", kinds)
        self.assertEqual(kinds[-1], "medida")

    def test_follower_stop_keeps_leader(self):
        self.succeed_probe()
        self.panel.tick()
        self.run_now("ifc-riodosul", "stop")
        self.node("ifc-riodosul").status_at -= 10
        for _ in range(6):
            self.clock.advance(1)
            for other in ("1", "ifc-videira"):
                self.node(other).status_at = self.clock()
            self.succeed_probe()
            self.panel.tick()
        m = self.panel.measure
        self.assertTrue(m["fim"])
        self.assertIn("líder mantido", m["resumo"])
        self.assertIn("consenso sem queda", m["resumo"])

    def test_agent_error_is_reported(self):
        self.node("ifc-videira").fail = "Permission denied (publickey)"
        self.run_now("ifc-videira", "stop")
        self.assertIn("falhou", self.panel.summary(self.panel.measure))
        self.assertIsNone(self.node("ifc-videira").busy)
        self.assertEqual(self.events()[-1]["tipo"], "acao_erro")


class HttpTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory(prefix="chaos-http-")
        nodes = [FakeNode("1", "Blumenau"), FakeNode("2", "Videira"), FakeNode("3", "Rio do Sul")]
        for node in nodes:
            node.container, node.container_at = "running", time.time() - 1
            node.status = {"state": "Leader" if node.id == "1" else "Follower", "term": 2,
                           "applied": 9, "commit": 9, "voter": True, "leader": "1"}
            node.status_at = time.time() + 3600  # sempre "fresco" durante o teste
        self.panel = cp.Panel(nodes, Path(self.tmp.name) / "e.jsonl", [15])
        self.token = "t" * 32
        handler = type("H", (cp.Handler,), {"panel": self.panel, "token": self.token})
        self.server = cp.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        threading.Thread(target=self.server.serve_forever, daemon=True).start()
        self.base = f"http://127.0.0.1:{self.server.server_address[1]}"

    def tearDown(self):
        wait_idle(self.panel.nodes.values())
        self.server.shutdown()
        self.server.server_close()
        self.tmp.cleanup()

    def get(self, path):
        class NoRedirect(urllib.request.HTTPRedirectHandler):
            def redirect_request(self, *args, **kwargs):
                return None
        opener = urllib.request.build_opener(NoRedirect)
        try:
            response = opener.open(self.base + path, timeout=5)
            return response.status, response.read().decode(), response.headers
        except urllib.error.HTTPError as exc:
            return exc.code, exc.read().decode(), exc.headers

    def test_token_is_required(self):
        for path in ("/", "/x", "/" + "u" * 32 + "/", f"/{self.token[:-1]}/"):
            self.assertEqual(self.get(path)[0], 404, path)

    def test_home_node_confirm_and_execute(self):
        status, body, headers = self.get(f"/{self.token}/")
        self.assertEqual(status, 200)
        self.assertIn("Quorum 3/3", body)
        self.assertIn("★ Blumenau", body)
        self.assertEqual(headers["Referrer-Policy"], "no-referrer")
        status, body, _ = self.get(f"/{self.token}/n/1")
        self.assertIn("Timeout 15 s", body)
        self.assertIn("Derrubar", body)
        status, body, _ = self.get(f"/{self.token}/n/2")
        self.assertNotIn("Timeout", body)
        status, body, _ = self.get(f"/{self.token}/c/2/stop")
        self.assertIn("Confirmar", body)
        link = body.split(f'href="/{self.token}/x/')[1].split('"')[0]
        status, _, headers = self.get(f"/{self.token}/x/{link}")
        self.assertEqual(status, 303)
        self.assertEqual(headers["Location"], f"/{self.token}/")
        time.sleep(0.3)
        self.assertEqual(self.panel.nodes["2"].calls, [("stop",)])
        status, body, _ = self.get(f"/{self.token}/x/{link}")
        self.assertEqual(self.panel.nodes["2"].calls, [("stop",)])  # uso único
        self.assertEqual(self.get(f"/{self.token}/log")[0], 200)
        self.assertEqual(self.get(f"/{self.token}/api")[0], 200)


if __name__ == "__main__":
    unittest.main()
