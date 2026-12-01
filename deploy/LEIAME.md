# Deploy do Park Flash na VPS (hitmanpark.com)

VPS Hostinger KVM 2 · `srv1637921.hstgr.cloud` · IP `2.24.64.11` · Ubuntu + nginx.
Hoje o hitmanpark.com serve o sistema antigo (Hitman Park/ValetGest).

## Como funciona

O Park Flash sobe **ao lado** do sistema antigo, sem desligá-lo:

| | Sistema antigo | Park Flash |
|---|---|---|
| API | como já está (porta 8080, provavelmente) | serviço `parkflash`, porta **8081** |
| Site | como já está | `/var/www/parkflash` |
| Banco | o atual, **nunca alterado** | banco novo `parkflash` |
| Endereço | hitmanpark.com | homologação: `https://srv1637921.hstgr.cloud` → depois hitmanpark.com |

Senhas e segredos (`JWT_SEGREDO`, `PIX_SEGREDO`, senha do banco) são gerados **dentro da VPS**, em `/etc/parkflash/parkflash.env`. Nunca troque o `PIX_SEGREDO`: sem ele, as chaves Pix salvas ficam ilegíveis.

Backups automáticos ficam em `/root/backups/` (banco antigo antes de cada importação, configuração do nginx antes da virada).

## Antes de começar

- **Renove a VPS** (vence em 30/12/2026; renovação automática desligada — ative em Billing → Subscriptions no hPanel). Backups semanais da Hostinger ficam fora do servidor (VPS → Manage → Backups & Monitoring).
- O banco antigo precisa ser PostgreSQL nesta VPS. Os scripts conferem isso e param se não for.

## Passo a passo

**1. No Mac**, na pasta do projeto: testa, compila e envia o pacote.
```bash
./deploy/publicar.sh
```

**2. Na VPS** (`ssh root@2.24.64.11`), uma vez só:
```bash
cd /root/parkflash-pacote
./vps-preparar.sh                              # Java, usuário, banco novo, serviço, site de homologação
certbot --nginx -d srv1637921.hstgr.cloud      # HTTPS da homologação
./vps-instalar.sh                              # coloca o Park Flash no ar na homologação
sudo -u postgres psql -lqt | cut -d'|' -f1     # descobre o nome do banco antigo
./vps-importar.sh NOME_DO_BANCO_ANTIGO         # importa uma cópia dos dados atuais
```
Leia o relatório que aparece no fim: a coluna `confere` precisa estar toda `t`.

**3. Homologar** em `https://srv1637921.hstgr.cloud`, entrando com o seu login e senha de hoje. Confira:
- [ ] fichas e totais dos últimos meses iguais aos do sistema antigo
- [ ] relatórios, PDF e Excel
- [ ] divisão de lucro (ajuste em Sócios as unidades que não somam 100%)
- [ ] um gerente vê só a unidade dele
- [ ] lançar uma ficha nova e cadastrar a chave Pix de um manobrista
- [ ] no celular

Pode repetir o `./vps-importar.sh` quantas vezes quiser. Ele recomeça do zero.

**4. Virada** (à noite, sem ninguém lançando fichas):
```bash
cd /root/parkflash-pacote
./vps-virada.sh NOME_DO_BANCO_ANTIGO
```
O script:
1. Guarda a configuração atual do nginx.
2. Aponta o hitmanpark.com para o Park Flash, com os mesmos certificados HTTPS. A partir daqui, o sistema antigo não recebe mais lançamentos.
3. Reimporta os dados, com tudo o que foi lançado até agora.

**Se algo der errado:**
```bash
./vps-voltar.sh            # hitmanpark.com volta para o sistema antigo, como estava
```

## Atualizações futuras

```bash
./deploy/publicar.sh                                  # no Mac
cd /root/parkflash-pacote && ./vps-instalar.sh        # na VPS
./vps-instalar.sh voltar                              # se a versão nova der problema
```

## Segurança e backup (uma vez, depois da virada)

```bash
scp deploy/vps-endurecer.sh root@2.24.64.11:/root/ && ssh root@2.24.64.11 /root/vps-endurecer.sh
```
Agenda o backup diário do banco (03:00, 14 dias em `/root/backups/diario`), limita o login a 10 tentativas/min por IP, põe cabeçalhos de segurança no nginx e liga o fail2ban no SSH. Pode rodar de novo sem efeito colateral.

## Acesso SSH

Desde 24/11/2026 a VPS aceita **só chave SSH** (a do Mac, cadastrada no hPanel em VPS → Manage → Settings → SSH keys). Entrada por senha está desligada em `/etc/ssh/sshd_config.d/00-parkflash.conf`.

Sem o Mac, entre pelo terminal do navegador no hPanel (VPS → Manage → Terminal do navegador) e, se precisar religar a senha:
```bash
rm /etc/ssh/sshd_config.d/00-parkflash.conf && systemctl reload ssh
```

## Google Calendar em tempo real

**O que é.** Cada evento e escala salvo no Park Flash aparece na hora numa agenda do Google (uma agenda por unidade), com título, local, equipe e o link "Abrir no Park Flash". É mão única: Park Flash → Google. Mudar algo na agenda do Google não volta para o sistema. Cancelar apaga o item do Google. Se o Google estiver fora do ar, o sistema segue normal e reenvia sozinho a cada 10 minutos.

**1. Criar a chave (uma vez, no navegador).**
1. Em console.cloud.google.com crie um projeto e ative a **Google Calendar API**.
2. Em IAM e administrador → Contas de serviço, crie uma conta (ex.: `parkflash-agenda`) e, em Chaves, gere uma chave **JSON**. Anote o e-mail da conta de serviço (`...@...iam.gserviceaccount.com`).
3. No Google Agenda, para cada unidade: crie uma agenda, abra Configurações da agenda → **Compartilhar com pessoas específicas** → adicione o e-mail da conta de serviço com a permissão **Fazer alterações nos eventos**. Em Integrar agenda, copie o **ID da agenda**.

**2. Instalar a chave na VPS.**
```bash
scp google-calendar.json root@2.24.64.11:/etc/parkflash/google-calendar.json
ssh root@2.24.64.11 'chown parkflash /etc/parkflash/google-calendar.json && chmod 600 /etc/parkflash/google-calendar.json'
```

**3. Ligar.** Em `/etc/parkflash/parkflash.env`:
```
GOOGLE_CALENDAR_ATIVO=true
GOOGLE_CALENDAR_CREDENCIAIS=/etc/parkflash/google-calendar.json
# opcional; padrão https://hitmanpark.com (usado no link "Abrir no Park Flash")
PARKFLASH_URL_PUBLICA=https://hitmanpark.com
```
```bash
systemctl restart parkflash
journalctl -u parkflash -n 50 | grep "Google Calendar"
```
Deve aparecer "Google Calendar ligado". "desligado" ou "arquivo de credenciais não foi encontrado" significa que nada será sincronizado (o sistema funciona normalmente).

**4. Apontar cada unidade.** No Park Flash, Unidades → Editar → "ID da agenda do Google" (só o proprietário vê e edita). Ao salvar, os eventos e escalas de hoje em diante dessa unidade são publicados na agenda; se a unidade já tinha outra agenda, saem da antiga. Ligue a integração (passo 3) **antes** de preencher o ID: itens criados com a integração desligada não são enviados depois.

**Problemas.** `journalctl -u parkflash | grep "Google Calendar"` mostra avisos como "HTTP 404" (ID errado ou agenda não compartilhada com a conta de serviço) ou "HTTP 403" (permissão insuficiente). Os itens que falharam ficam marcados como pendentes e são reenviados a cada 10 minutos até dar certo.

**Desligar.** `GOOGLE_CALENDAR_ATIVO=false` (ou remova a linha) e `systemctl restart parkflash`. Os eventos já criados permanecem no Google.

**O link .ics continua existindo** (Agenda → link de assinatura) e não depende desta integração; os dois podem funcionar juntos.

## Comandos úteis na VPS

```bash
systemctl status parkflash
journalctl -u parkflash -f            # log da API
ls -lh /root/backups/
```
