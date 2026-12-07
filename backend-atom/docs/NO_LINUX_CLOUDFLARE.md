# Guia: transformar esta máquina Linux em um nó do Cub's com Cloudflare Tunnel

Objetivo: subir **rqlite + backend + frontend** em Docker nesta máquina (Zorin OS,
Docker Engine nativo) e publicá-los em **https://ifc-blumenau.cubsonline.com.br**
por um **Cloudflare Tunnel novo**, sem abrir nenhuma porta no roteador.

Decisões deste guia:

- **Nó novo e independente.** Banco rqlite novo (vazio), túnel novo e subdomínio
  próprio. O túnel antigo `cubsonline-wsl-prod` (PC Windows/WSL) não é usado.
- **Site e API no mesmo host.** O navegador fala só com
  `ifc-blumenau.cubsonline.com.br`, e o nginx encaminha `/api/v1`, `/socket.io` e
  `/health` para o backend.
- **Um único nó rqlite.** É um cluster Raft de 1 membro: funciona, mas não tolera
  falha. Entrar num cluster com outros campi é um passo posterior (seção 10).

Estado observado em 06/12/2026: a zona `cubsonline.com.br` está ativa na
Cloudflare (nameservers `emerson`/`sky.ns.cloudflare.com`). `cubsonline.com.br`,
`api`, `db` e `ifc-blumenau` respondem **erro 1033**, porque apontam para o túnel
antigo, que está sem conector (o PC WSL está desligado).

---

## 0. O que vamos montar

```text
Navegador ──HTTPS──► Cloudflare (borda; certificado *.cubsonline.com.br)
                          │
                          │  túnel "cubs-zorin-blumenau"
                          │  (conexão de SAÍDA desta máquina, porta 7844)
                          ▼
┌──────────── esta máquina — rede Docker "docker_default" ─────────────┐
│                                                                      │
│  cubs-cloudflared ──► cubs-frontend (nginx :80)                      │
│                          ├─ /             → SPA React (estático)     │
│                          ├─ /api/v1/      → cubs-backend :3000       │
│                          ├─ /socket.io/   → cubs-backend :3000 (WS)  │
│                          └─ /health/      → cubs-backend :3000       │
│                                                                      │
│  cubs-backend ──HTTP + Basic Auth──► cubs-rqlite :4001               │
│                                         └─ volume docker_rqlite_data │
└──────────────────────────────────────────────────────────────────────┘
Nenhuma porta publicada no host. Nada aberto no roteador.
```

---

## 1. Conceitos (leia uma vez)

### Docker

| Termo | O que é | Neste projeto |
| --- | --- | --- |
| **Imagem** | Pacote imutável com sistema + programa, gerado por um `Dockerfile` | `docker-rqlite`, `docker-backend`, `docker-frontend` |
| **Container** | Uma imagem em execução. Pode ser destruído e recriado | `cubs-rqlite`, `cubs-backend`, `cubs-frontend`, `cubs-cloudflared` |
| **Volume** | Disco persistente que sobrevive à recriação do container | `docker_rqlite_data`: **é o seu banco** |
| **Rede** | Rede virtual na qual containers se acham pelo **nome do serviço** | `docker_default`: o backend acessa `http://rqlite:4001` |
| **Compose** | Arquivo YAML que descreve vários containers juntos | `docker/docker-compose.prod.yml` |
| **Overlay** | Segundo YAML que **sobrescreve** partes do primeiro | `docker-compose.campus-transition.yml` troca o host público |
| **Projeto** (`-p`) | Prefixo dos nomes de rede e volume | `docker` → volume `docker_rqlite_data` |
| **Perfil** (`--profile`) | Serviço que só sobe se o perfil for pedido | `cloudflared` está no perfil `edge` |
| **`expose` × `ports`** | `expose` vale só dentro da rede Docker; `ports` abre no host | A produção usa só `expose` |
| **Healthcheck** | Comando que o Docker roda para saber se o serviço está saudável | O backend só sobe depois do rqlite `healthy` |

### rqlite

- O rqlite é um **SQLite distribuído**: cada nó guarda uma cópia, e o **Raft**
  garante que todos concordem com a ordem das escritas.
- **4001** é a API HTTP (SQL em JSON). **4002** é a porta Raft, usada entre nós.
  Com um nó só, a 4002 não recebe ninguém.
- **Um nó sozinho** é líder de si mesmo, com quórum 1. Se ele cair, o sistema cai.
  Para tolerar uma falha são necessários 3 votantes.
- **Endereço anunciado** (`-http-adv-addr`/`-raft-adv-addr`): é como o nó se
  apresenta aos outros. Ele fica gravado no estado Raft, então escolha um valor
  estável (aqui usaremos o nome `rqlite`).
- **Autenticação**: o arquivo `rqlite-auth.json` define dois usuários do banco,
  `cubs_user` (lê e escreve, usado pelo backend) e `cubs_reader` (só lê, usado
  pelo healthcheck). Eles não são contas de login do site.

### Cloudflare Tunnel

- O `cloudflared` roda nesta máquina e **abre conexões de saída** até a
  Cloudflare. Os visitantes chegam pela Cloudflare, que devolve o tráfego por
  essas conexões. Por isso não é preciso IP fixo, port forwarding ou porta aberta.
- **Token do túnel**: é a credencial que diz "este conector é o túnel X". Quem tem
  o token consegue servir o seu domínio. Trate como senha.
- **Rota publicada** (*Published application*): diz "o hostname H vai para o
  serviço S, visto de dentro do conector". Aqui, `ifc-blumenau…` → `http://frontend:80`.
  O nome `frontend` funciona porque o `cloudflared` está na mesma rede Docker.
- Ao criar a rota, a Cloudflare cria um **DNS CNAME** `ifc-blumenau` →
  `<UUID-do-túnel>.cfargotunnel.com` com a **nuvem laranja** (proxied).
- **Certificado**: o Universal SSL gratuito cobre `cubsonline.com.br` e
  `*.cubsonline.com.br`, mas só **um nível**. `ifc-blumenau.cubsonline.com.br` é
  coberto; `x.ifc-blumenau.cubsonline.com.br` não seria.
- Erros típicos: **1033** = túnel sem conector online. **502** = conector online,
  mas o serviço de destino não responde.

---

## 2. Conferir a máquina

```bash
docker --version && docker compose version   # Engine e Compose v2+
systemctl is-enabled docker                  # "enabled": sobe sozinho no boot
id -nG | grep -w docker                      # seu usuário está no grupo docker
```

Em 06/12/2026: Docker 29.10.1, Compose v5.8.1, serviço `enabled`, usuário no
grupo `docker`. Se faltar o grupo: `sudo usermod -aG docker "$USER"` e depois
faça logout e login.

**Convivência com o `~/cubs` (dev com Postgres).** A stack `cubs-dev` usa as
portas `127.0.0.1:3000/5173/5432/3900`. A produção deste guia **não publica
nenhuma porta** e usa nomes de container diferentes (`cubs-backend` ×
`cubs-backend-dev`), então as duas podem rodar ao mesmo tempo. Se quiser
liberar RAM, rode `docker compose -f ~/cubs/backend/docker/docker-compose.dev.yml stop`.

---

## 3. Arquivos de configuração

Todos ficam em `backend-atom/docker/` e **nenhum vai para o Git** (o
`.gitignore` já ignora `docker/*.prod.env` e `docker/.generated/`).

| Arquivo | Conteúdo | Quem lê |
| --- | --- | --- |
| `rqlite.prod.env` | ID do nó, endereço anunciado, usuários e senhas do banco | Compose (interpolação `${…}`) |
| `campus.prod.env` | `CLUSTER_PUBLIC_HOST` (o subdomínio) | Compose (overlay de transição) |
| `backend.prod.env` | JWT, SMTP, CORS, URL pública | Container do backend |
| `cloudflare.prod.env` | `TUNNEL_TOKEN` do túnel novo | Container do cloudflared |
| `.generated/rqlite-auth.json` | Usuários e permissões do rqlite (gerado) | rqlite (secret) |
| `.generated/rqlite-health.curl` | Credencial do healthcheck (gerado) | rqlite (secret) |
| `docker-compose.local.yml` | Corrige o caminho do frontend neste monorepo | Compose |

### 3.1 Copiar os modelos

```bash
cd ~/tcc2026-atom/backend-atom
cp -n docker/rqlite.prod.env.example     docker/rqlite.prod.env
cp -n docker/backend.prod.env.example    docker/backend.prod.env
cp -n docker/cloudflare.prod.env.example docker/cloudflare.prod.env
chmod 600 docker/*.prod.env
```

`-n` não sobrescreve um arquivo que já exista. `chmod 600` deixa o arquivo
legível só por você.

### 3.2 rqlite: endereço estável e senhas

```bash
sed -i 's/^RQLITE_ADVERTISE_IP=.*/RQLITE_ADVERTISE_IP=rqlite/' docker/rqlite.prod.env
```

Por quê: vazio, o nó anunciaria o IP interno do container (ex.: `172.19.0.2`),
que pode mudar se a rede for recriada. O nome `rqlite` é resolvido pelo DNS do
Docker e não muda. Deixe `NODE_ID=1` e `JOIN_NODE=` vazio: este é o primeiro e
único nó, então não entra em ninguém.

Gere as duas senhas e os arquivos de autenticação com a ferramenta do projeto:

```bash
bash scripts/deploy-prod.sh --bootstrap-auth --check all
```

O que acontece:

1. Um container Node descartável, **sem rede**, roda `scripts/deploy/config.mjs`.
2. Ele preenche `RQLITE_PASSWORD` e `RQLITE_READER_PASSWORD` (64 hex cada) em
   `rqlite.prod.env`, sem imprimir as senhas.
3. Ele gera `.generated/rqlite-auth.json` e `.generated/rqlite-health.curl` com
   permissão 600.
4. O `--check` só valida o Compose e **não sobe nada**.

Saída esperada:

```text
Credentials ready for cubs_user, cubs_reader; passwords were not printed.
Credential preparation, permissions and Compose validation passed; no services changed.
```

Para conferir sem expor as senhas (deve imprimir `2`):

```bash
grep -cE '^RQLITE_(READER_)?PASSWORD=[0-9a-f]{64}$' docker/rqlite.prod.env
```

> O `deploy-prod.sh` **sem** `--check` não deve ser usado nesta máquina. Ele não
> conhece os overlays deste guia, reconstruiria o frontend apontando para
> `api.cubsonline.com.br` e testa URLs do PC antigo.

### 3.3 Subdomínio

```bash
printf 'CLUSTER_PUBLIC_HOST=ifc-blumenau.cubsonline.com.br\n' > docker/campus.prod.env
chmod 600 docker/campus.prod.env
```

O overlay `docker-compose.campus-transition.yml` usa essa variável para:

- compilar o frontend com `VITE_CUBS_API_URL=https://ifc-blumenau…/api/v1`;
- trocar o nginx pelo `nginx/campus.conf.template`, que serve só esse host e
  responde 404 para qualquer outro;
- definir `CORS_ORIGINS` e `APP_PUBLIC_URL` do backend com esse host;
- forçar `CUBS_CLUSTER_ENABLED=false`, porque não há Valkey/Sentinel num nó único.

### 3.4 Backend: segredos JWT, URL e SMTP

```bash
sed -i "s|^JWT_ACCESS_SECRET=.*|JWT_ACCESS_SECRET=$(openssl rand -hex 64)|"   docker/backend.prod.env
sed -i "s|^JWT_REFRESH_SECRET=.*|JWT_REFRESH_SECRET=$(openssl rand -hex 64)|" docker/backend.prod.env
sed -i 's|^CORS_ORIGINS=.*|CORS_ORIGINS=https://ifc-blumenau.cubsonline.com.br|'     docker/backend.prod.env
sed -i 's|^APP_PUBLIC_URL=.*|APP_PUBLIC_URL=https://ifc-blumenau.cubsonline.com.br|' docker/backend.prod.env
```

Os JWT assinam as sessões. Se mudarem, todos são deslogados. O overlay já força
CORS e URL, mas deixar o arquivo coerente evita confusão.

**SMTP é obrigatório para criar a primeira conta.** O cadastro
(`POST /api/v1/auth/register`) recebe só nome e email, e a senha é definida pelo
link enviado por email. Abra o arquivo e descomente as linhas `SMTP_*`:

```bash
nano docker/backend.prod.env
```

Exemplo para uma caixa de email da Hostinger (o MX do domínio aponta para lá).
Ajuste ao seu provedor:

```dotenv
SMTP_HOST=smtp.hostinger.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_REQUIRE_TLS=true
SMTP_USER=convites@cubsonline.com.br
SMTP_PASSWORD=senha-da-caixa
SMTP_FROM_NAME=Cub's
SMTP_FROM_EMAIL=convites@cubsonline.com.br
```

Porta 465 exige `SMTP_SECURE=true`. Porta 587 usa `SMTP_SECURE=false` (STARTTLS).

### 3.5 Caminho do frontend neste monorepo

Os YAMLs foram escritos para repositórios separados e procuram o frontend em
`../../cubs-frontend`, que não existe aqui. O `config` passa, mas o **build
falha**. Crie um overlay local:

```bash
cat > docker/docker-compose.local.yml <<'EOF'
# Overlay local (fora do Git): neste monorepo o frontend fica em frontend-atom/.
services:
  frontend:
    build:
      context: ../../frontend-atom
EOF
echo 'backend-atom/docker/docker-compose.local.yml' >> ../.git/info/exclude
```

Caminhos relativos no Compose partem da pasta do **primeiro** arquivo
(`backend-atom/docker/`), então `../../frontend-atom` aponta para
`tcc2026-atom/frontend-atom`. O `.git/info/exclude` funciona como um
`.gitignore` só desta cópia do repositório.

### 3.6 Atalhos de terminal

O comando completo do Compose é longo. Crie duas funções:

```bash
cat >> ~/.bashrc <<'EOF'

# Cub's produção — nó ifc-blumenau (guia backend-atom/docs/NO_LINUX_CLOUDFLARE.md)
# Desde 2026-12-07 o rqlite anuncia o IP da Mesh (100.96.0.1): o overlay
# cluster-origin-mesh e seu env entram em TODO comando, inclusive deploys só de app.
cubsprod() {
  (cd ~/tcc2026-atom/backend-atom && docker compose -p docker \
    --env-file docker/rqlite.prod.env --env-file docker/campus.prod.env \
    --env-file docker/.generated/cluster.origin-mesh.env \
    -f docker/docker-compose.prod.yml \
    -f docker/docker-compose.campus-transition.yml \
    -f docker/docker-compose.local.yml \
    -f docker/docker-compose.cluster-origin-mesh.yml \
    --profile edge "$@")
}
# CLI de migrations do rqlite, rodando na imagem do backend (não sobe o servidor).
cubsmig() {
  cubsprod run --rm --no-deps --entrypoint /app/node_modules/.bin/rqlite backend \
    "$@" --config /app/dist/rqlite.config.js --environment production
}
EOF
source ~/.bashrc
```

Valide a combinação dos quatro YAMLs (não imprime segredos):

```bash
cubsprod config --quiet && echo OK
```

Cuidado: variáveis **exportadas no shell** têm prioridade sobre `--env-file`.
Nunca rode `export RQLITE_PASSWORD=…` neste terminal.

---

## 4. Subir a stack localmente (sem internet pública ainda)

### 4.1 Construir as imagens

```bash
cubsprod build rqlite backend frontend
```

A primeira vez leva alguns minutos (baixa imagens base, roda `npm ci`, compila
TypeScript e Vite). O `cloudflared` não é construído: ele usa uma imagem pronta,
fixada por digest.

### 4.2 Banco

```bash
cubsprod up -d rqlite
cubsprod ps            # espere "healthy" em cubs-rqlite (~10–20 s)
```

Teste a autenticação de dentro do container:

```bash
# Sem credencial: deve imprimir 401
docker exec cubs-rqlite curl -s -o /dev/null -w '%{http_code}\n' http://127.0.0.1:4001/readyz
# Com a credencial de leitura: deve dizer "[+]node ok" e "[+]leader ok"
docker exec cubs-rqlite curl -s --config /run/secrets/rqlite_health http://127.0.0.1:4001/readyz
# Membros do cluster: um só, id "1", voter true, leader true
docker exec cubs-rqlite curl -s --config /run/secrets/rqlite_health 'http://127.0.0.1:4001/nodes?nonvoters&pretty'
```

### 4.3 Migrations (criar as tabelas)

```bash
cubsmig migrate status
```

Num banco novo, todas as migrations aparecem em `pending`. O CLI classifica cada
uma como `safe`, `manual` ou `destructive`. As duas últimas exigem autorização
explícita por flag, porque em um banco com dados poderiam perder informação.

```bash
cubsmig migrate          # aplica; se recusar citando manual/destructive, veja abaixo
cubsmig migrate status   # objetivo: "pending": []
```

Se recusar, e **somente porque este banco acabou de nascer vazio**:

```bash
cubsmig migrate --allow-manual --allow-destructive
cubsmig migrate status   # "pending": []
```

Num banco com dados reais, nunca use essas flags sem ler o SQL da migration.
Não existe rollback automático.

### 4.4 Backend e frontend

```bash
cubsprod up -d backend   # entrypoint: espera o banco, migra (nada pendente), checa schema
cubsprod ps              # espere cubs-backend "healthy"
cubsprod up -d frontend
```

Teste pelo nginx, simulando o host público com o cabeçalho `Host`:

```bash
H='Host: ifc-blumenau.cubsonline.com.br'
docker exec cubs-frontend nginx -t
docker exec cubs-frontend wget -qO- --header "$H" http://127.0.0.1/health/ready ; echo
docker exec cubs-frontend wget -qO- --header "$H" http://127.0.0.1/ | head -c 200 ; echo
docker exec cubs-frontend wget -qO- --header "$H" 'http://127.0.0.1/socket.io/?EIO=4&transport=polling' | head -c 20 ; echo
docker exec cubs-frontend wget -qO- http://127.0.0.1/   # sem Host: deve falhar com 404
```

Esperado: JSON de prontidão com o banco pronto, HTML do SPA, resposta do
Socket.IO começando com `0{`, e 404 para hosts desconhecidos.

Se algo falhar: `cubsprod logs --tail=100 backend` (veja a seção 8).

---

## 5. Cloudflare

Os nomes dos menus mudam de vez em quando. Se um rótulo não bater exatamente,
procure o equivalente.

### 5.1 Liberar o nome `ifc-blumenau` do túnel antigo

Hoje `ifc-blumenau.cubsonline.com.br` já tem DNS apontando para o túnel antigo.
Um hostname só pode ter um destino.

1. Em **Back to Domains** (conta), menu lateral **Zero Trust** → **Networks** →
   **Tunnels** (pode estar em *Connectors → Cloudflare Tunnels*).
2. Abra `cubsonline-wsl-prod` → **Edit/Configure** → aba **Published application
   routes** (ou *Public Hostname*).
3. Apague **só** a linha `ifc-blumenau.cubsonline.com.br`. **Não** mexa em
   `cubsonline.com.br`, `api` e `db`.
4. Volte em **cubsonline.com.br → DNS → Records**, procure `ifc-blumenau` e, se
   ainda houver um CNAME para `…cfargotunnel.com`, apague-o. Apagar a rota nem
   sempre apaga o DNS.
5. **Não toque** nos registros MX, TXT (SPF/DMARC), `hostingermail-*._domainkey`,
   `autodiscover` e `autoconfig`, que mantêm o email funcionando.

### 5.2 Criar o túnel novo

1. **Zero Trust → Networks → Tunnels → Create a tunnel**.
2. Tipo **Cloudflared**. Nome: `cubs-zorin-blumenau`. **Save tunnel**.
3. Na tela *Install and run a connector*, escolha **Docker**. Ela mostra algo como
   `docker run cloudflare/cloudflared:latest tunnel --no-autoupdate run --token eyJh…`.
   **Não rode esse comando.** Copie só o valor depois de `--token`.
4. Grave o token no arquivo, sem passar pelo histórico do shell:

   ```bash
   nano ~/tcc2026-atom/backend-atom/docker/cloudflare.prod.env
   # deixe UMA linha:  TUNNEL_TOKEN=eyJh...(o token inteiro)
   chmod 600 ~/tcc2026-atom/backend-atom/docker/cloudflare.prod.env
   ```

   Nunca cole o token em chat, commit, print ou documentação. Se vazar, use
   **Refresh token** no painel do túnel.

5. Clique **Next**.

### 5.3 Criar a rota do subdomínio

Na etapa de rota (*Route traffic* / *Published application*):

| Campo | Valor |
| --- | --- |
| Subdomain | `ifc-blumenau` |
| Domain | `cubsonline.com.br` |
| Path | vazio |
| Service → Type | `HTTP` |
| Service → URL | `frontend:80` |

**Save**. A Cloudflare cria o CNAME proxied automaticamente.

- Use `HTTP`, e não `HTTPS`: o TLS termina na borda da Cloudflare, e o trecho
  túnel→nginx já viaja dentro do túnel criptografado. O nginx não tem certificado.
- Use `frontend:80`, e não `localhost:80`: `localhost`, dentro do container do
  cloudflared, é o próprio cloudflared.
- Se aparecer *"A record with that host already exists"*, volte ao passo 5.1, item 4.

### 5.4 Ligar o conector

```bash
cubsprod up -d cloudflared
cubsprod logs cloudflared | grep -i 'registered tunnel connection'
```

Devem aparecer cerca de 4 linhas `Registered tunnel connection` (conexões
redundantes com data centers diferentes). No painel, o túnel fica **HEALTHY**.

### 5.5 Ajustes da zona (uma vez)

- **SSL/TLS → Edge Certificates → Always Use HTTPS: On**. O cookie de sessão
  `__Host-` só existe em HTTPS: via `http://` o login não sobrevive ao F5.
- **SSL/TLS → Edge Certificates**: confira que o certificado Universal lista
  `*.cubsonline.com.br`.
- **Network → WebSockets: On** (padrão). O Socket.IO precisa disso.

---

## 6. Testes de ponta a ponta

De qualquer máquina:

```bash
U=https://ifc-blumenau.cubsonline.com.br
dig +short ifc-blumenau.cubsonline.com.br                     # IPs da Cloudflare (104.21.x / 172.67.x)
curl -sI "$U" | head -1                                        # HTTP/2 200
curl -s "$U/health/ready" ; echo                               # banco pronto
curl -s "$U/socket.io/?EIO=4&transport=polling" | head -c 20 ; echo   # começa com 0{
curl -s -o /dev/null -w '%{http_code}\n' "$U/api/v1/auth/me"   # 401 (sem sessão: correto)
```

No navegador:

1. Abra `https://ifc-blumenau.cubsonline.com.br` e crie uma conta.
2. Abra o email recebido, defina a senha e entre.
3. Aperte F5: a sessão precisa continuar.
4. Abra uma página em duas abas e edite: a outra aba deve atualizar (realtime).

Se o DNS ainda não resolver, espere alguns minutos (cache negativo) ou rode
`resolvectl flush-caches`.

---

## 7. Operação do dia a dia

| Tarefa | Comando |
| --- | --- |
| Estado e saúde | `cubsprod ps` |
| Logs ao vivo | `cubsprod logs -f --tail=100 backend` (ou `rqlite`, `frontend`, `cloudflared`) |
| CPU e RAM | `docker stats` |
| Parar tudo (mantém containers e dados) | `cubsprod stop` |
| Ligar de novo | `cubsprod start` |
| Remover containers (**mantém** o volume) | `cubsprod down` |
| Recriar depois do `down` | `cubsprod up -d` |

**Depois de reiniciar o PC**, tudo volta sozinho: o serviço Docker está
`enabled` e os containers têm `restart: unless-stopped`. Exceção: o que você
parou com `stop` continua parado.

**Para o site ficar no ar**, a máquina precisa estar ligada, com internet e sem
suspender. No Zorin: *Configurações → Energia →* desligue **Suspensão
automática**. Se for notebook, configure também o comportamento ao fechar a
tampa.

### Atualizar o código

```bash
cd ~/tcc2026-atom && git pull
cubsprod build backend frontend
cubsmig migrate status                 # com a imagem NOVA; esperado "pending": []
cubsprod up -d --no-deps backend       # --no-deps: não recria o rqlite
cubsprod ps                            # backend healthy
cubsprod up -d --no-deps frontend
docker exec cubs-frontend nginx -s reload
```

Se o `status` mostrar pendências, o backend aplica as `safe` sozinho ao
iniciar. Uma `manual`/`destructive` bloqueia a subida: leia o SQL antes de
autorizar, porque agora o banco tem dados.

### Backup frio do banco (curta indisponibilidade)

```bash
mkdir -p -m 700 ~/backups-cubs
cubsprod stop backend rqlite
docker run --rm \
  --mount type=volume,src=docker_rqlite_data,dst=/data,readonly \
  -v ~/backups-cubs:/backup alpine \
  tar -czf "/backup/rqlite-$(date -u +%Y%m%dT%H%M%SZ).tar.gz" -C /data .
cubsprod start rqlite backend
```

Guarde cópias fora desta máquina. Um backup que só existe no mesmo disco não
protege contra perda do disco.

### Nunca faça

- `cubsprod down -v`, `docker volume rm docker_rqlite_data` ou
  `docker system prune --volumes`: **apagam o banco**.
- Rodar o mesmo `TUNNEL_TOKEN` em duas máquinas: o túnel distribuiria visitantes
  entre dois bancos diferentes.
- Compartilhar `docker/*.prod.env` ou `docker/.generated/`.
- `bash scripts/deploy-prod.sh` sem `--check` nesta máquina (ver 3.2).
- Publicar portas (`ports:`) para "consertar" um 502: o problema está entre o
  túnel e o container.

---

## 8. Problemas comuns

| Sintoma | Causa provável | O que verificar |
| --- | --- | --- |
| **Erro 1033** | Túnel sem conector online | `cubsprod ps cloudflared`; logs; token certo; a rota está no túnel **novo** |
| **Erro 502** | Conector ok, destino não responde | `cubsprod ps frontend`; Service URL é `http://frontend:80` (não https, não localhost) |
| **404 do nginx** | Host diferente de `CLUSTER_PUBLIC_HOST` | `docker/campus.prod.env`; depois `cubsprod up -d --force-recreate frontend` |
| Backend não fica `healthy` | Migration bloqueada, JWT curto, SMTP/CORS inválido, senha do banco | `cubsprod logs --tail=200 backend` |
| `Required rqlite authentication file is missing` | Arquivos de `.generated/` ausentes | Repita `bash scripts/deploy-prod.sh --bootstrap-auth --check all` |
| `Credential preparation failed` | Chave duplicada ou senha inválida em `rqlite.prod.env` | Uma linha por chave; senhas com 64 hex |
| Frontend falha no build com *context not found* | Faltou o overlay da 3.5 | `docker/docker-compose.local.yml` existe e a função o inclui |
| Login some no F5 | Acesso por `http://` ou por outro host | Use `https://ifc-blumenau…`; *Always Use HTTPS* ligado |
| Email não chega | SMTP incorreto | `cubsprod logs backend \| grep -i smtp`; porta 465 com `SMTP_SECURE=true` |
| `permission denied … docker.sock` | Usuário fora do grupo `docker` | `sudo usermod -aG docker "$USER"` e novo login |
| DNS não resolve | Registro ausente ou cache negativo | Painel DNS; `dig +short …`; `resolvectl flush-caches` |

---

## 9. (Opcional) Acessar o banco pelo Dataflare

Mesmo padrão do `RQLITE_DEPLOY.md`, com outro nome para não colidir com o
`db` antigo. Isso expõe a API SQL na internet, protegida só pelas senhas do
rqlite. Só faça se precisar.

1. No túnel `cubs-zorin-blumenau`, adicione uma rota: Subdomain `db-blumenau`,
   Domain `cubsonline.com.br`, Type `HTTP`, URL `rqlite:4001`.
2. Teste: `curl -s -o /dev/null -w '%{http_code}\n' https://db-blumenau.cubsonline.com.br/readyz`
   deve retornar `401`.
3. No Dataflare: driver rqlite, Protocol HTTPS, Host `db-blumenau.cubsonline.com.br`,
   Port 443, usuário `cubs_reader` (consultas) ou `cubs_user` (edição), com a
   senha correspondente de `docker/rqlite.prod.env`.

---

## 10. Próximo passo: ser um nó de um cluster de verdade

Este guia cria um cluster de **1 votante**. Para virar membro de um cluster com
outros campi (3 votantes, quórum 2, tolerância a 1 falha), é necessário:

- **Rede privada entre as máquinas.** O Tunnel público só leva HTTP de fora para
  dentro. O Raft precisa de TCP bidirecional nas portas 4001/4002 entre os nós,
  o que no projeto é feito com **Cloudflare Mesh** (IP privado por máquina).
- **Endereço anunciado roteável.** `rqlite` só existe dentro desta rede Docker.
  Num cluster, cada nó anuncia o próprio IP Mesh, e mudar o endereço de um nó já
  inicializado exige um plano de migração, não uma simples troca de env.
- **Conta de JOIN** (`cubs_cluster_join`) no arquivo de auth de todos os nós,
  `-join` apontando para `IP:4002` dos membros existentes, e começar como
  *non-voter* antes de virar votante.
- **Coordenação** (Valkey + Sentinel) para rate limit e realtime entre APIs.

O roteiro completo e testado está em
`backend-atom/.agents/skills/cubs-linux-cluster-deploy/` (`SKILL.md` e
`references/cluster.md`, `networking.md`, `applications.md`).

---

## Checklist final

- [ ] `cubsprod ps`: rqlite e backend `healthy`; frontend e cloudflared `Up`
- [ ] `cubsmig migrate status` → `"pending": []`
- [ ] Túnel `cubs-zorin-blumenau` **HEALTHY** no painel
- [ ] `ifc-blumenau` removido do túnel antigo; CNAME aponta para o túnel novo
- [ ] `https://ifc-blumenau.cubsonline.com.br` abre; `/health/ready` ok; Socket.IO `0{`
- [ ] Conta criada pelo email, login persiste após F5, realtime entre abas
- [ ] Suspensão automática desligada; primeiro backup feito e copiado para fora
- [ ] Nenhum `*.prod.env`, token ou senha no Git (`git status` limpo)
