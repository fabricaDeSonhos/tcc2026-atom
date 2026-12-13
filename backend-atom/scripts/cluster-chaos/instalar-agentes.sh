#!/bin/sh
# Instala o cubs-chaos-agent em Videira (AWS) e Rio do Sul (Azure) e autoriza a
# chave ~/.ssh/cubs-chaos_ed25519 SOMENTE para ele (forced command + restrict:
# sem shell, sem pty, sem encaminhamento). Idempotente; guarda cópia do
# authorized_keys em ~/.ssh/authorized_keys.antes-cubs-chaos em cada VM.
# Rodar em Blumenau:  sh backend-atom/scripts/cluster-chaos/instalar-agentes.sh [videira] [riodosul]
set -eu
agent=${CUBS_CHAOS_AGENT:-$HOME/cubs-chaos/bin/cubs-chaos-agent}
key=$HOME/.ssh/cubs-chaos_ed25519
[ -x "$agent" ] || { echo "agente ausente: $agent" >&2; exit 1; }
[ -s "$key.pub" ] || { echo "chave ausente: $key.pub" >&2; exit 1; }
pub=$(cat "$key.pub")

install_on() {  # chave-admin destino container
  admin=$HOME/.ssh/$1 target=$2 container=$3
  echo "== $target ($container)"
  scp -q -o BatchMode=yes -i "$admin" "$agent" "$target:/tmp/cubs-chaos-agent"
  ssh -o BatchMode=yes -i "$admin" "$target" sh -s "$container" "$pub" <<'REMOTE'
set -eu
container=$1; shift; pub=$*
sudo install -o root -g root -m 755 /tmp/cubs-chaos-agent /usr/local/bin/cubs-chaos-agent
rm -f /tmp/cubs-chaos-agent
keys=$HOME/.ssh/authorized_keys
[ -e "$keys.antes-cubs-chaos" ] || cp -p "$keys" "$keys.antes-cubs-chaos"
{ grep -v ' cubs-chaos-panel$' "$keys" || true
  printf 'restrict,command="CUBS_CHAOS_CONTAINER=%s /usr/local/bin/cubs-chaos-agent" %s\n' "$container" "$pub"
} > "$keys.novo"
cat "$keys.novo" > "$keys"
rm -f "$keys.novo"
echo "authorized_keys: $(wc -l < "$keys") linhas"
REMOTE
  # prova: a chave nova só executa o agente
  printf 'estado pela chave restrita: '
  ssh -o BatchMode=yes -o IdentitiesOnly=yes -i "$key" "$target" state
  printf 'shell pela chave restrita (deve falhar): '
  ssh -o BatchMode=yes -o IdentitiesOnly=yes -i "$key" "$target" id 2>&1 | tail -1
}

# Sem argumentos: os dois. Ou só um: videira | riodosul
for site in ${*:-videira riodosul}; do
  case "$site" in
    videira) install_on cubs-aws.pem ubuntu@100.96.0.2 cubs-aws-rqlite-1 ;;
    riodosul) install_on cubs-riodosul_key.pem azureuser@100.96.0.3 cubs-ifc-riodosul-rqlite-1 ;;
    *) echo "uso: $0 [videira] [riodosul]" >&2; exit 2 ;;
  esac
done
echo "pronto: o painel passa a ver os containers remotos em poucos segundos"
