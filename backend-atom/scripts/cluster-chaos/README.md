# Painel de falhas do cluster (relógio/celular)

Página HTML sem JavaScript que lista os 3 nós rqlite e permite **Derrubar**,
**Levantar**, **Timeout** (só no líder) e **Retomar**. Mede o tempo até o novo
líder, a janela sem consenso e a volta/sincronização do nó, e grava tudo em
`~/cubs-chaos/events.jsonl` (eventos + amostras a cada ~0,25 s durante 180 s
após cada ação), pronto para virar gráfico na monografia.

| Ação | O que faz | O que testa |
|---|---|---|
| Derrubar | `docker stop` do container rqlite | Se for líder, o rqlite 10.3.3 faz stepdown antes de parar (`-raft-shutdown-stepdown`): passagem de liderança |
| Timeout 15/45 s | `docker pause`, retomada automática **no próprio host** | Líder congelado: os seguidores param de receber heartbeats e elegem outro (eleição por expiração). Ao voltar, o ex-líder vê o term maior e vira seguidor |
| Levantar | `docker start` do mesmo container | Volta como seguidor e alcança o log |
| Retomar já | `docker unpause` | Cancela a pausa antes do prazo |

Travas: só age sobre o container `rqlite` (confere o rótulo do Compose), nunca
recria/remove container nem volume; recusa derrubar ou pausar se sobrarem menos
de 2 votantes ativos; toda ação exige confirmação com código de uso único (120 s).
`docker start` reaproveita o container criado pelo Compose com o overlay da Mesh
— nunca troque por `compose up` sem o overlay.

## Peças

- `chaos_panel.py` — servidor (stdlib), roda em Blumenau como
  `systemctl --user ... cubs-chaos-panel` em `127.0.0.1:8787`.
- `cubs-chaos-agent` — agente: `state | stop | start | pause N | unpause`.
  Local em Blumenau; nas VMs fica em `/usr/local/bin` e a chave
  `~/.ssh/cubs-chaos_ed25519` só consegue executá-lo (forced command + `restrict`).
- `instalar-agentes.sh` — instala o agente e a chave restrita nas VMs.
- Túnel: container `cubs-chaos-tunnel` (Quick Tunnel `*.trycloudflare.com`, sem
  domínio). O acesso é protegido por um token aleatório no caminho
  (`~/cubs-chaos/token`); sem ele a resposta é 404.

## Operação

```bash
python3 ~/cubs-chaos/bin/chaos_panel.py link      # link completo (muda se o túnel reiniciar)
systemctl --user status cubs-chaos-panel
journalctl --user -u cubs-chaos-panel -f
docker logs cubs-chaos-tunnel
# desligar tudo depois dos testes
systemctl --user disable --now cubs-chaos-panel && docker rm -f cubs-chaos-tunnel
```

Status e sondas usam o usuário `cubs_reader` (status/query) pela Mesh. A sonda
de consenso é `SELECT 1` com `level=linearizable`: confirma a liderança com a
maioria sem gravar no log do Raft. Sem ninguém olhando por 5 min, o painel entra
em modo ocioso (consulta a cada 10 s).

Testes: `python3 -m unittest test_chaos_panel` (agente com Docker falso, painel
com relógio falso, HTTP com token). Ensaio feito em 2026-12-07 num cluster
descartável de 3 nós: timeout 8 s no líder → novo líder em 3,1 s e ~3 s sem
consenso; derrubar o líder → novo líder em 0,3 s sem queda de consenso.
