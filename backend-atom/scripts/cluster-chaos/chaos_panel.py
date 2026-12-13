#!/usr/bin/env python3
"""Painel de falhas do cluster rqlite do CUBS, feito para relógio/celular.

Lista os nós (papel, term, índices), mostra o líder e se o cluster ainda tem
consenso, e permite derrubar, levantar e dar timeout (pausa) no líder. Cada
ação passa pelo agente ``cubs-chaos-agent`` do host, localmente ou por SSH com
forced command, e só para/inicia/pausa o container rqlite já existente.

Mede o tempo até o novo líder, a janela sem consenso e a volta do nó, e grava
eventos e amostras em JSONL para gráficos posteriores.

Uso:
  chaos_panel.py serve --config ~/cubs-chaos/config.json
  chaos_panel.py link  --config ~/cubs-chaos/config.json
"""
from __future__ import annotations

import argparse
import base64
import hmac
import html
import json
import os
import secrets
import subprocess
import sys
import threading
import time
import urllib.error
import urllib.request
from collections import deque
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit
from zoneinfo import ZoneInfo

TZ = ZoneInfo("America/Sao_Paulo")
ACTIVE_WINDOW = 300.0      # s desde a última visualização/ação: modo ativo
FAST_POLL, SLOW_POLL = 0.5, 10.0
FAST_CONTAINER, SLOW_CONTAINER = 3.0, 30.0
MEASURE_WINDOW = 180.0     # s de acompanhamento depois de cada ação
NONCE_TTL = 120.0
OUTAGE_MIN = 1.5          # lacuna entre sucessos considerada queda de consenso
MAX_PENDING_PROBES = 8
AGENT_BACKOFF_MAX = 120.0
MIN_VOTERS_LEFT = 2        # quorum de 3 votantes
ROLE_NAMES = {"Leader": "líder", "Follower": "seguidor", "Candidate": "candidato",
              "Shutdown": "desligando"}
CONTAINER_NAMES = {"running": "rodando", "exited": "parado", "paused": "pausado",
                   "created": "criado", "restarting": "reiniciando", "dead": "morto"}
ACTIONS = {
    "stop": ("Derrubar", "docker stop: o nó sai do cluster até ser levantado. "
                         "Se for líder, passa a liderança antes de parar."),
    "pause": ("Timeout", "docker pause: congela o processo; os outros deixam de "
                         "receber heartbeats e elegem outro líder. Retoma sozinho."),
    "start": ("Levantar", "docker start do mesmo container; volta como seguidor "
                          "e alcança o log."),
    "unpause": ("Retomar", "Descongela agora o container pausado."),
}


def now_iso(t: float | None = None) -> str:
    return datetime.fromtimestamp(time.time() if t is None else t, timezone.utc) \
        .isoformat(timespec="milliseconds")


def local_hms(t: float) -> str:
    return datetime.fromtimestamp(t, TZ).strftime("%H:%M:%S")


def seconds(value: float | None) -> str:
    return "—" if value is None else f"{value:.1f}".replace(".", ",") + " s"


class AgentError(RuntimeError):
    pass


class Node:
    def __init__(self, spec: dict, auth_header: str | None):
        self.id = str(spec["id"])
        self.label = str(spec.get("label") or self.id)
        self.api = str(spec["api"]).rstrip("/")
        self.agent = [os.path.expanduser(str(part)) for part in spec["agent"]]
        self.env = {str(k): str(v) for k, v in (spec.get("env") or {}).items()}
        self.auth_header = auth_header
        self.status: dict | None = None
        self.status_at = 0.0
        self.status_error: str | None = None
        self.probe_ok: bool | None = None
        self.probe_at = 0.0
        self.probe_started = 0.0
        self.probe_error: str | None = None
        self.pending_probes = 0
        self.container: str | None = None
        self.container_at = 0.0
        self.container_error: str | None = None
        self.busy: str | None = None

    # -- rqlite -----------------------------------------------------------
    def _request(self, path: str, body: object | None, timeout: float) -> dict:
        headers = {"Accept": "application/json"}
        if self.auth_header:
            headers["Authorization"] = self.auth_header
        data = None
        if body is not None:
            data = json.dumps(body).encode()
            headers["Content-Type"] = "application/json"
        request = urllib.request.Request(self.api + path, data=data, headers=headers)
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return json.load(response)

    def fetch_status(self) -> dict:
        store = self._request("/status", None, 1.8)["store"]
        raft = store.get("raft") or {}
        leader = store.get("leader") or {}
        return {
            "state": str(raft.get("state") or "?"),
            "term": int(raft.get("term") or 0),
            "applied": int(raft.get("applied_index") or 0),
            "commit": int(raft.get("commit_index") or 0),
            "voter": bool(raft.get("voter", True)),
            "leader": str(leader.get("node_id") or "") or None,
        }

    def probe(self) -> None:
        """Leitura linearizável: confirma liderança com a maioria sem gravar log."""
        result = self._request("/db/query?level=linearizable&timeout=2s",
                               [["SELECT 1"]], 2.6)
        rows = result.get("results") or [{}]
        if rows[0].get("error"):
            raise RuntimeError(rows[0]["error"])

    # -- agente -----------------------------------------------------------
    def run_agent(self, *args: str, timeout: float = 75.0) -> str:
        env = {**os.environ, **self.env}
        try:
            done = subprocess.run(self.agent + list(args), env=env, text=True,
                                  capture_output=True, timeout=timeout)
        except subprocess.TimeoutExpired as exc:
            raise AgentError("agente não respondeu a tempo") from exc
        lines = done.stdout.strip().splitlines()
        if done.returncode:
            message = (done.stderr.strip() or (lines[-1] if lines else "")) or \
                f"agente saiu com código {done.returncode}"
            raise AgentError(message.splitlines()[-1][:200])
        return lines[-1].strip() if lines else ""


class Panel:
    def __init__(self, nodes: list[Node], events_path: Path, pause_choices: list[int],
                 clock=time.time):
        self.nodes = {node.id: node for node in nodes}
        self.order = [node.id for node in nodes]
        self.events_path = events_path
        self.pause_choices = pause_choices
        self.clock = clock
        self.lock = threading.RLock()
        self.write_lock = threading.Lock()
        self.last_view = clock()
        self.events: deque[dict] = deque(maxlen=60)
        self.flash: tuple[str, float] | None = None
        self.measure: dict | None = None
        self.nonces: dict[str, dict] = {}
        self.previous: dict | None = None
        self.probe_log: deque[tuple[float, float, bool, str]] = deque(maxlen=6000)
        self.last_success = 0.0
        self.stop_event = threading.Event()

    # -- atividade ----------------------------------------------------------
    def touch(self) -> None:
        self.last_view = self.clock()

    def active(self) -> bool:
        if self.clock() - self.last_view < ACTIVE_WINDOW:
            return True
        measure = self.measure
        return bool(measure and not measure.get("fim"))

    def stale_limit(self) -> float:
        return 3.0 if self.active() else 3.0 * SLOW_POLL

    def consensus_window(self) -> float:
        return 2.0 if self.active() else 3.0 * SLOW_POLL

    def nap(self, fast: float, slow: float) -> None:
        start = time.monotonic()
        while not self.stop_event.is_set():
            left = (fast if self.active() else slow) - (time.monotonic() - start)
            if left <= 0:
                return
            self.stop_event.wait(min(left, 0.5))

    # -- registro -----------------------------------------------------------
    def record(self, kind: str, **data) -> dict:
        moment = self.clock()
        event = {"ts": now_iso(moment), "t": round(moment, 3), "tipo": kind, **data}
        if kind != "amostra":
            self.events.append(event)
        line = json.dumps(event, ensure_ascii=False)
        with self.write_lock:
            with self.events_path.open("a", encoding="utf-8") as handle:
                handle.write(line + "\n")
        return event

    def say(self, message: str) -> None:
        self.flash = (message, self.clock())

    # -- leituras -------------------------------------------------------------
    def poll_status(self, node: Node) -> None:
        while not self.stop_event.is_set():
            try:
                status = node.fetch_status()
                with self.lock:
                    node.status, node.status_at, node.status_error = status, self.clock(), None
            except Exception as exc:  # noqa: BLE001 - qualquer falha = sem resposta
                with self.lock:
                    node.status_error = type(exc).__name__
            self.nap(FAST_POLL, SLOW_POLL)

    def probe_once(self, node: Node) -> None:
        start = self.clock()
        try:
            node.probe()
            ok, error = True, None
        except Exception as exc:  # noqa: BLE001
            ok, error = False, type(exc).__name__
        end = self.clock()
        with self.lock:
            node.pending_probes -= 1
            self.probe_log.append((start, end, ok, node.id))
            if ok:
                self.last_success = max(self.last_success, end)
            if start >= node.probe_started:
                node.probe_ok, node.probe_at, node.probe_started = ok, end, start
                node.probe_error = error

    def poll_probe(self, node: Node) -> None:
        """Dispara sondas em cadência fixa, sem esperar a anterior terminar:
        uma sonda presa no líder pausado não esconde a volta do consenso."""
        while not self.stop_event.is_set():
            with self.lock:
                launch = node.pending_probes < MAX_PENDING_PROBES
                if launch:
                    node.pending_probes += 1
            if launch:
                threading.Thread(target=self.probe_once, args=(node,), daemon=True).start()
            self.nap(FAST_POLL, SLOW_POLL)

    def poll_container(self, node: Node) -> None:
        failures = 0
        while not self.stop_event.is_set():
            if not node.busy:
                try:
                    state = node.run_agent("state", timeout=20)
                    failures = 0
                    with self.lock:
                        node.container, node.container_at = state, self.clock()
                        node.container_error = None
                except Exception as exc:  # noqa: BLE001
                    failures += 1
                    with self.lock:
                        node.container_error = str(exc)[:160]
            if failures:
                # recuo exponencial: falhas de SSH seguidas fazem o sshd
                # penalizar o IP de origem (até a chave de administrador)
                delay = min(AGENT_BACKOFF_MAX, FAST_CONTAINER * 2 ** min(failures, 6))
                self.nap(delay, delay)
            else:
                self.nap(FAST_CONTAINER, SLOW_CONTAINER)

    # -- visão consolidada ---------------------------------------------------
    def role(self, node: Node, moment: float, stale: float) -> str:
        fresh = bool(node.status) and moment - node.status_at < stale
        # um nó pausado/parado não responde: status mais novo que a última
        # leitura do container significa que ele já voltou
        if fresh and node.status_at > node.container_at:
            return ROLE_NAMES.get(node.status["state"], node.status["state"].lower())
        if node.container in ("exited", "created", "dead", "removing"):
            return "parado"
        if node.container == "paused":
            return "pausado"
        if fresh:
            return ROLE_NAMES.get(node.status["state"], node.status["state"].lower())
        return "sem resposta"

    def snapshot(self) -> dict:
        with self.lock:
            moment = self.clock()
            stale = self.stale_limit()
            rows = []
            leaders = []
            for node_id in self.order:
                node = self.nodes[node_id]
                role = self.role(node, moment, stale)
                fresh = role not in ("parado", "pausado", "sem resposta")
                status = node.status or {}
                if fresh and status.get("state") == "Leader":
                    leaders.append((status["term"], node_id))
                rows.append({
                    "id": node_id, "label": node.label, "role": role, "fresh": fresh,
                    "voter": bool(status.get("voter", True)), "term": status.get("term"),
                    "applied": status.get("applied"), "commit": status.get("commit"),
                    "container": node.container, "container_error": node.container_error,
                    "busy": node.busy,
                    "probe": node.probe_ok if moment - node.probe_at < stale else None,
                    "probe_error": node.probe_error,
                })
            leaders.sort(reverse=True)
            leader = leaders[0][1] if leaders else None
            term = leaders[0][0] if leaders else max(
                (r["term"] or 0 for r in rows if r["fresh"]), default=None)
            split = len(leaders) > 1 and leaders[0][0] == leaders[1][0]
            if not self.probe_log:
                consensus = None
            else:
                consensus = moment - self.last_success < self.consensus_window()
            up_voters = [r["id"] for r in rows if r["fresh"] and r["voter"]]
            return {"t": moment, "leader": leader, "term": term, "split": split,
                    "consensus": consensus, "up_voters": up_voters, "nodes": rows,
                    "total_voters": sum(1 for r in rows if r["voter"])}

    def tick(self) -> dict:
        """Detecta transições, atualiza a medição e grava amostras."""
        view = self.snapshot()
        previous = self.previous
        if previous is not None:
            if view["leader"] != previous["leader"]:
                self.record("lider", de=previous["leader"], para=view["leader"],
                            term=view["term"])
            if view["split"] and not previous["split"]:
                self.record("anomalia", detalhe="dois líderes no mesmo term",
                            term=view["term"])
            if view["consensus"] != previous["consensus"] and view["consensus"] is not None:
                self.record("consenso", ok=view["consensus"])
            before = {row["id"]: row["role"] for row in previous["nodes"]}
            for row in view["nodes"]:
                if before.get(row["id"]) != row["role"]:
                    self.record("no", no=row["id"], de=before.get(row["id"]), para=row["role"])
        self.previous = view
        self.update_measure(view)
        return view

    def outage(self, t0: float, moment: float) -> tuple[float, float, bool] | None:
        """Maior lacuna entre sondas bem-sucedidas desde a ação (início, fim, aberta)."""
        ends = sorted(e for (_s, e, ok, _n) in self.probe_log if ok and e > t0 - 5)
        before = [e for e in ends if e <= t0]
        points = ([before[-1]] if before else [t0]) + [e for e in ends if e > t0]
        if moment - points[-1] >= OUTAGE_MIN:
            points.append(moment)
        best = None
        for left, right in zip(points, points[1:]):
            if right - left >= OUTAGE_MIN and (best is None or right - left > best[1] - best[0]):
                best = (left, right, right == moment and moment - points[-2] >= OUTAGE_MIN)
        return best

    def update_measure(self, view: dict) -> None:
        with self.lock:
            m = self.measure
            if not m or m.get("fim"):
                return
            moment = view["t"]
            elapsed = moment - m["t0"]
            target = next(row for row in view["nodes"] if row["id"] == m["no"])
            if m["era_lider"] and m["novo_lider"] is None and \
                    view["leader"] not in (None, m["no"]):
                m["novo_lider"], m["s_novo_lider"] = view["leader"], round(elapsed, 3)
                m["term_novo"] = view["term"]
            gap = self.outage(m["t0"], moment)
            if gap:
                m["s_consenso_caiu"] = round(gap[0] - m["t0"], 3)
                m["s_consenso_voltou"] = None if gap[2] else round(gap[1] - m["t0"], 3)
                m["s_sem_consenso"] = round(gap[1] - gap[0], 3)
            else:
                m["s_consenso_caiu"] = m["s_consenso_voltou"] = m["s_sem_consenso"] = None
            if m["acao"] in ("stop", "pause") and not target["fresh"] and m["s_no_saiu"] is None:
                m["s_no_saiu"] = round(elapsed, 3)
            returning = m["acao"] in ("start", "unpause") or m["s_no_saiu"] is not None
            if returning and target["fresh"] and m["s_no_voltou"] is None:
                m["s_no_voltou"] = round(elapsed, 3)
            if m["s_no_voltou"] is not None and m["s_sincronizado"] is None and view["leader"]:
                leader_row = next(r for r in view["nodes"] if r["id"] == view["leader"])
                if view["leader"] == m["no"] or (
                        target["applied"] is not None and leader_row["commit"] is not None
                        and target["applied"] >= leader_row["commit"] - 1):
                    m["s_sincronizado"] = round(elapsed, 3)
            if elapsed > MEASURE_WINDOW or (elapsed >= 5 and self.measure_complete(m, view)):
                m["fim"] = True
            summary = self.summary(m)
            if summary != m.get("resumo") or m.get("fim"):
                m["resumo"] = summary
                self.record("medida", **{k: v for k, v in m.items() if k != "t0"})
            if not m.get("fim"):
                self.record("amostra", s=round(elapsed, 3), lider=view["leader"],
                            term=view["term"], consenso=view["consensus"],
                            nos={r["id"]: [r["role"], r["term"], r["applied"]]
                                 for r in view["nodes"]})

    @staticmethod
    def measure_complete(m: dict, view: dict) -> bool:
        if m["t_fim_agente"] is None or view["consensus"] is not True:
            return False
        if m["acao"] in ("start", "unpause", "pause"):
            if m["s_sincronizado"] is None:
                return False
        if m["era_lider"] and m["acao"] in ("stop", "pause") and m["novo_lider"] is None:
            return False
        if m["acao"] == "stop" and m["s_no_saiu"] is None:
            return False
        return True

    def summary(self, m: dict) -> str:
        label = self.nodes[m["no"]].label
        title = ACTIONS[m["acao"]][0]
        if m["acao"] == "pause":
            title += f" {m.get('segundos')} s"
        head = f"{title} {label}" + (" (líder)" if m["era_lider"] else "")
        if m.get("erro"):
            return f"{head}: falhou ({m['erro']})"
        parts = [head]
        if m["acao"] in ("stop", "pause"):
            if not m["era_lider"]:
                parts.append("líder mantido")
            elif m["novo_lider"]:
                parts.append(f"novo líder {self.nodes[m['novo_lider']].label} "
                             f"em {seconds(m['s_novo_lider'])}")
            else:
                parts.append("aguardando novo líder")
        if m["s_sem_consenso"] is not None:
            if m["s_consenso_voltou"] is None:
                parts.append(f"SEM CONSENSO há {seconds(m['s_sem_consenso'])}")
            else:
                parts.append(f"consenso fora ~{seconds(m['s_sem_consenso'])}")
        elif m["t_fim_agente"] is not None:
            parts.append("consenso sem queda")
        if m["s_no_voltou"] is not None:
            parts.append(f"nó de volta em {seconds(m['s_no_voltou'])}")
        if m["s_sincronizado"] is not None:
            parts.append(f"sincronizado em {seconds(m['s_sincronizado'])}")
        if m.get("fim"):
            parts.append("medição encerrada")
        return "; ".join(parts)

    def monitor(self) -> None:
        while not self.stop_event.is_set():
            try:
                self.tick()
                self.expire_nonces()
            except Exception as exc:  # noqa: BLE001 - o painel não pode morrer
                print(f"monitor: {type(exc).__name__}: {exc}", file=sys.stderr)
            self.nap(0.25, 2.0)

    def start(self) -> None:
        self.record("painel_iniciado", nos=self.order)
        for node in self.nodes.values():
            for target in (self.poll_status, self.poll_probe, self.poll_container):
                threading.Thread(target=target, args=(node,), daemon=True).start()
        threading.Thread(target=self.monitor, daemon=True).start()

    # -- ações -----------------------------------------------------------------
    def check(self, node_id: str, action: str, seconds_: int | None = None) -> str | None:
        node = self.nodes.get(node_id)
        if node is None or action not in ACTIONS:
            return "ação desconhecida"
        if node.busy:
            return f"{node.label}: ação em andamento"
        view = self.snapshot()
        row = next(r for r in view["nodes"] if r["id"] == node_id)
        if node.container is None:
            return f"{node.label}: estado do container desconhecido ({node.container_error or 'aguarde'})"
        if action in ("stop", "pause"):
            if action == "pause":
                if seconds_ not in self.pause_choices:
                    return "duração de pausa não permitida"
                if view["leader"] != node_id:
                    return f"{node.label} não é o líder"
                if node.container != "running":
                    return f"{node.label} não está rodando"
            elif node.container not in ("running", "paused"):
                return f"{node.label} já está parado"
            others = [n for n in view["up_voters"] if n != node_id]
            if len(others) < MIN_VOTERS_LEFT:
                return (f"bloqueado: sobrariam {len(others)} votante(s) ativo(s); "
                        f"o quorum exige {MIN_VOTERS_LEFT}")
            return None
        if action == "start" and node.container not in ("exited", "created"):
            return f"{node.label} não está parado"
        if action == "unpause" and node.container != "paused":
            return f"{node.label} não está pausado"
        return None

    def issue_nonce(self, node_id: str, action: str, seconds_: int | None) -> str:
        nonce = secrets.token_urlsafe(12)
        with self.lock:
            self.nonces[nonce] = {"no": node_id, "acao": action, "segundos": seconds_,
                                  "expira": self.clock() + NONCE_TTL}
        return nonce

    def expire_nonces(self) -> None:
        with self.lock:
            moment = self.clock()
            for key in [k for k, v in self.nonces.items() if v["expira"] < moment]:
                del self.nonces[key]

    def redeem(self, nonce: str) -> str:
        with self.lock:
            order = self.nonces.pop(nonce, None)
            if not order or order["expira"] < self.clock():
                return "confirmação expirada; tente de novo"
            problem = self.check(order["no"], order["acao"], order["segundos"])
            if problem:
                self.record("acao_recusada", no=order["no"], acao=order["acao"], motivo=problem)
                return problem
            node = self.nodes[order["no"]]
            node.busy = order["acao"]
            view = self.snapshot()
            self.measure = {
                "acao": order["acao"], "no": order["no"], "segundos": order["segundos"],
                "t0": self.clock(), "inicio": now_iso(), "lider_antes": view["leader"],
                "term_antes": view["term"], "era_lider": view["leader"] == order["no"],
                "novo_lider": None, "s_novo_lider": None, "term_novo": None,
                "s_consenso_caiu": None, "s_consenso_voltou": None, "s_sem_consenso": None,
                "s_no_saiu": None, "s_no_voltou": None, "s_sincronizado": None,
                "t_fim_agente": None, "erro": None,
            }
            self.touch()
        threading.Thread(target=self.execute, args=(node, order), daemon=True).start()
        verb = ACTIONS[order["acao"]][0]
        return f"{verb} {node.label}: enviado"

    def execute(self, node: Node, order: dict) -> None:
        args = [order["acao"]] + ([str(order["segundos"])] if order["acao"] == "pause" else [])
        started = self.clock()
        self.record("acao", no=node.id, acao=order["acao"], segundos=order["segundos"])
        try:
            state = node.run_agent(*args)
            with self.lock:
                node.container, node.container_at, node.container_error = state, self.clock(), None
                if self.measure:
                    self.measure["t_fim_agente"] = round(self.clock() - started, 3)
            self.record("acao_ok", no=node.id, acao=order["acao"], container=state,
                        duracao=round(self.clock() - started, 3))
            self.say(f"{node.label}: {CONTAINER_NAMES.get(state, state)}")
        except Exception as exc:  # noqa: BLE001
            with self.lock:
                if self.measure:
                    self.measure["erro"], self.measure["fim"] = str(exc)[:160], True
            self.record("acao_erro", no=node.id, acao=order["acao"], erro=str(exc)[:200])
            self.say(f"{node.label}: erro — {exc}")
        finally:
            with self.lock:
                node.busy = None


# -- HTML ------------------------------------------------------------------------
STYLE = """
html{background:#000;color:#eee;font:16px/1.3 system-ui,-apple-system,sans-serif}
body{margin:0;padding:12px 11% 24px;text-align:center}
h1{font-size:19px;margin:4px 0 2px}p{margin:4px 0}
a{color:inherit;text-decoration:none}
.ok{color:#4ade80}.bad{color:#f87171}.warn{color:#fbbf24}.dim{color:#9ca3af}
.n{display:block;border:1px solid #374151;border-radius:16px;padding:7px 6px;margin:7px 0}
.n b{display:block;font-size:17px}
.b{display:block;padding:12px 6px;margin:9px 0;border-radius:24px;font-weight:700;
   color:#000;background:#e5e7eb}
.red{background:#f87171}.yel{background:#fbbf24}.grn{background:#4ade80}
.f{background:#1f2937;border-radius:12px;padding:6px;margin:6px 0;font-size:14px}
small{font-size:13px}ul{list-style:none;padding:0;margin:0;text-align:left;font-size:13px}
li{border-bottom:1px solid #1f2937;padding:4px 0}
"""

ROLE_CLASS = {"líder": "ok", "seguidor": "ok", "candidato": "warn", "desligando": "warn",
              "pausado": "warn", "parado": "bad", "sem resposta": "bad"}


def page(title: str, body: str, refresh: int | None = None) -> bytes:
    meta = f'<meta http-equiv="refresh" content="{refresh}">' if refresh else ""
    return ("<!DOCTYPE html><html lang=pt-BR><head><meta charset=utf-8>"
            '<meta name=viewport content="width=device-width,initial-scale=1">'
            f"{meta}<title>{html.escape(title)}</title><style>{STYLE}</style></head>"
            f"<body>{body}</body></html>").encode()


def esc(value: object) -> str:
    return html.escape(str(value))


class Handler(BaseHTTPRequestHandler):
    panel: Panel
    token: str
    server_version = "cubs-chaos"
    sys_version = ""

    def log_message(self, *_args) -> None:  # não registra caminhos (contêm o token)
        return

    def send(self, status: int, body: bytes, kind: str = "text/html; charset=utf-8",
             location: str | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Referrer-Policy", "no-referrer")
        self.send_header("X-Robots-Tag", "noindex, nofollow")
        self.send_header("X-Frame-Options", "DENY")
        self.send_header("Content-Security-Policy",
                         "default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'")
        if location:
            self.send_header("Location", location)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(body)

    def route(self) -> list[str] | None:
        parts = [p for p in urlsplit(self.path).path.split("/") if p]
        if not parts or not hmac.compare_digest(parts[0].encode(), self.token.encode()):
            return None
        return parts[1:]

    def do_HEAD(self) -> None:
        self.do_GET()

    def do_POST(self) -> None:
        length = int(self.headers.get("Content-Length") or 0)
        if 0 < length <= 65536:
            self.rfile.read(length)
        self.do_GET()

    def do_GET(self) -> None:
        parts = self.route()
        if parts is None:
            self.send(404, b"nao encontrado", "text/plain; charset=utf-8")
            return
        base = f"/{self.token}"
        panel = self.panel
        panel.touch()
        try:
            if not parts:
                self.send(200, self.home(base))
            elif parts[0] == "n" and len(parts) == 2 and parts[1] in panel.nodes:
                self.send(200, self.node_page(base, parts[1]))
            elif parts[0] == "c" and len(parts) in (3, 4) and parts[1] in panel.nodes \
                    and parts[2] in ACTIONS:
                secs = int(parts[3]) if len(parts) == 4 and parts[3].isdigit() else None
                self.send(200, self.confirm_page(base, parts[1], parts[2], secs))
            elif parts[0] == "x" and len(parts) == 2:
                panel.say(panel.redeem(parts[1]))
                self.send(303, b"", location=f"{base}/")
            elif parts == ["log"]:
                self.send(200, self.log_page(base))
            elif parts == ["api"]:
                body = json.dumps({"view": panel.snapshot(), "medida": panel.measure},
                                  ensure_ascii=False, default=str).encode()
                self.send(200, body, "application/json; charset=utf-8")
            else:
                self.send(404, b"nao encontrado", "text/plain; charset=utf-8")
        except Exception as exc:  # noqa: BLE001
            print(f"http: {type(exc).__name__}: {exc}", file=sys.stderr)
            self.send(500, page("Erro", f"<h1>Erro</h1><p>{esc(exc)}</p>"
                                      f'<a class=b href="{base}/">Voltar</a>'))

    # -- páginas ---------------------------------------------------------------
    def flash_html(self) -> str:
        flash = self.panel.flash
        if flash and self.panel.clock() - flash[1] < 40:
            return f'<div class=f>{esc(flash[0])}</div>'
        return ""

    def home(self, base: str) -> bytes:
        view = self.panel.snapshot()
        up, total = len(view["up_voters"]), view["total_voters"]
        quorum_cls = "ok" if up >= MIN_VOTERS_LEFT else "bad"
        leader = self.panel.nodes[view["leader"]].label if view["leader"] else "sem líder"
        consensus = {True: ('<p class=ok>Consenso OK</p>'),
                     False: ('<p class=bad>SEM CONSENSO</p>'),
                     None: ('<p class=dim>Consenso: medindo…</p>')}[view["consensus"]]
        rows = []
        for row in view["nodes"]:
            star = "★ " if row["id"] == view["leader"] else ""
            busy = " ⏳" if row["busy"] else ""
            detail = f'{row["role"]}' + (f' · {row["applied"]}' if row["fresh"] else "")
            rows.append(f'<a class=n href="{base}/n/{esc(row["id"])}"><b>{star}{esc(row["label"])}'
                        f'{busy}</b><span class={ROLE_CLASS.get(row["role"], "dim")}>'
                        f'{esc(detail)}</span></a>')
        measure = self.panel.measure
        last = ""
        if measure:
            last = f'<p class=dim><small>{esc(self.panel.summary(measure))}</small></p>'
        warn = '<p class=bad>ALERTA: dois líderes no mesmo term</p>' if view["split"] else ""
        body = (f'<h1 class={quorum_cls}>Quorum {up}/{total}</h1>'
                f'<p>Líder: <b>{esc(leader)}</b>'
                + (f' · t{view["term"]}' if view["term"] is not None else "") + "</p>"
                + consensus + warn + self.flash_html() + "".join(rows) + last +
                f'<p><small><a href="{base}/log">eventos</a> · '
                f'{local_hms(view["t"])}</small></p>')
        return page("Cluster", body, refresh=3)

    def node_page(self, base: str, node_id: str) -> bytes:
        panel = self.panel
        node = panel.nodes[node_id]
        view = panel.snapshot()
        row = next(r for r in view["nodes"] if r["id"] == node_id)
        info = [f'<p class={ROLE_CLASS.get(row["role"], "dim")}><b>{esc(row["role"])}</b>'
                + (f' · term {row["term"]}' if row["fresh"] else "") + "</p>"]
        if row["fresh"]:
            info.append(f'<p><small>aplicado {row["applied"]} · commit {row["commit"]}</small></p>')
        info.append(f'<p class=dim><small>container: {esc(CONTAINER_NAMES.get(row["container"], row["container"] or "?"))}'
                    + (" · ação em andamento" if row["busy"] else "") + "</small></p>")
        if row["container_error"]:
            info.append(f'<p class=bad><small>{esc(row["container_error"])}</small></p>')
        buttons = []
        if not row["busy"]:
            if row["container"] in ("running", "paused"):
                buttons.append(f'<a class="b red" href="{base}/c/{esc(node_id)}/stop">Derrubar</a>')
            if row["container"] == "running" and view["leader"] == node_id:
                for secs in panel.pause_choices:
                    buttons.append(f'<a class="b yel" href="{base}/c/{esc(node_id)}/pause/{secs}">'
                                   f'Timeout {secs} s</a>')
            if row["container"] in ("exited", "created"):
                buttons.append(f'<a class="b grn" href="{base}/c/{esc(node_id)}/start">Levantar</a>')
            if row["container"] == "paused":
                buttons.append(f'<a class="b grn" href="{base}/c/{esc(node_id)}/unpause">Retomar já</a>')
        body = (f'<h1>{"★ " if view["leader"] == node_id else ""}{esc(node.label)}</h1>'
                f'<p class=dim><small>{esc(node_id)}</small></p>' + "".join(info)
                + self.flash_html() + "".join(buttons)
                + f'<a class=b href="{base}/">Voltar</a>')
        return page(node.label, body, refresh=3)

    def confirm_page(self, base: str, node_id: str, action: str, secs: int | None) -> bytes:
        panel = self.panel
        node = panel.nodes[node_id]
        title, explain = ACTIONS[action]
        label = f"{title} {secs} s" if action == "pause" else title
        problem = panel.check(node_id, action, secs)
        if problem:
            body = (f'<h1>{esc(label)}</h1><p class=bad>{esc(problem)}</p>'
                    f'<a class=b href="{base}/n/{esc(node_id)}">Voltar</a>')
            return page(label, body)
        nonce = panel.issue_nonce(node_id, action, secs)
        color = {"stop": "red", "pause": "yel"}.get(action, "grn")
        body = (f'<h1>{esc(label)}<br>{esc(node.label)}?</h1>'
                f'<p class=dim><small>{esc(explain)}</small></p>'
                f'<a class="b {color}" href="{base}/x/{nonce}">Confirmar</a>'
                f'<a class=b href="{base}/n/{esc(node_id)}">Cancelar</a>')
        return page(label, body)

    def log_page(self, base: str) -> bytes:
        names = {node_id: node.label for node_id, node in self.panel.nodes.items()}
        items = []
        for event in reversed(list(self.panel.events)[-25:]):
            kind = event["tipo"]
            when = local_hms(event["t"])
            if kind == "lider":
                text = f'líder: {names.get(event["de"], "—")} → {names.get(event["para"], "nenhum")}'
            elif kind == "no":
                text = f'{names.get(event["no"])}: {event["de"]} → {event["para"]}'
            elif kind == "consenso":
                text = "consenso voltou" if event["ok"] else "consenso perdido"
            elif kind == "medida":
                text = event["resumo"]
            elif kind.startswith("acao"):
                text = f'{kind}: {names.get(event.get("no"), "")} {event.get("acao", "")} ' \
                       f'{event.get("erro") or event.get("motivo") or event.get("container") or ""}'
            else:
                text = kind
            items.append(f"<li><span class=dim>{when}</span> {esc(text)}</li>")
        body = (f'<h1>Eventos</h1><ul>{"".join(items) or "<li>nenhum</li>"}</ul>'
                f'<a class=b href="{base}/">Voltar</a>')
        return page("Eventos", body, refresh=5)


# -- configuração / CLI ------------------------------------------------------------
def load(config_path: Path) -> tuple[dict, str, str | None]:
    config = json.loads(config_path.read_text(encoding="utf-8"))
    token = Path(os.path.expanduser(config["token_file"])).read_text(encoding="utf-8").strip()
    if len(token) < 24 or not token.replace("-", "").replace("_", "").isalnum():
        raise SystemExit("token ausente ou fraco: gere com secrets.token_urlsafe(24)")
    auth_header = None
    if config.get("auth_file"):
        users = json.loads(Path(os.path.expanduser(config["auth_file"])).read_text(encoding="utf-8"))
        entry = next((u for u in users if u.get("username") == config["auth_user"]), None)
        if entry is None:
            raise SystemExit(f"usuário {config['auth_user']} não está no arquivo de auth")
        raw = f'{entry["username"]}:{entry["password"]}'.encode()
        auth_header = "Basic " + base64.b64encode(raw).decode()
    return config, token, auth_header


def quick_tunnel_link(config: dict, token: str) -> str:
    metrics = config.get("tunnel_metrics", "127.0.0.1:20241")
    with urllib.request.urlopen(f"http://{metrics}/quicktunnel", timeout=5) as response:
        host = json.load(response).get("hostname")
    if not host:
        raise SystemExit("o túnel ainda não publicou o endereço; tente em alguns segundos")
    return f"https://{host}/{token}/"


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("command", choices=("serve", "link"))
    parser.add_argument("--config", type=Path,
                        default=Path("~/cubs-chaos/config.json").expanduser())
    args = parser.parse_args(argv)
    config, token, auth_header = load(args.config)
    if args.command == "link":
        print(quick_tunnel_link(config, token))
        return
    nodes = [Node(spec, auth_header) for spec in config["nodes"]]
    events = Path(os.path.expanduser(config.get("events_file", "~/cubs-chaos/events.jsonl")))
    events.parent.mkdir(parents=True, exist_ok=True)
    panel = Panel(nodes, events, [int(s) for s in config.get("pause_seconds", [15, 45])])
    panel.start()
    host, port = config.get("listen", "127.0.0.1:8787").rsplit(":", 1)
    handler = type("BoundHandler", (Handler,), {"panel": panel, "token": token})
    server = ThreadingHTTPServer((host, int(port)), handler)
    server.daemon_threads = True
    print(f"painel em http://{host}:{port}/<token>/ — {len(nodes)} nós", flush=True)
    try:
        server.serve_forever()
    finally:
        panel.stop_event.set()


if __name__ == "__main__":
    main()
