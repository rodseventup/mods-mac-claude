# Mods para o Claude no Mac

> ⚠️ **Só para Mac** (macOS 14 Sonoma ou mais novo, Apple Silicon ou Intel). Não funciona no Windows.
>
> **Não precisa conectar nada:** usa os apps Lembretes e Calendário do próprio Mac (só pede permissão na primeira vez). Sem Gmail, sem conta, sem conector.

Dois mods para o Claude Code no Mac (app Claude, aba Code, ou `claude` no terminal).

- **monitor-mac**: na barra acima da caixa de mensagem mostra processador (CPU), RAM, swap, SSD livre,
  temperatura e quanto do contexto da conversa já foi usado. Logo abaixo ficam as sessões do
  Claude abertas, com quanta memória cada uma usa (clique para ir até ela, ✕ para fechar).
  O painel lateral **Monitor** (`/monitor`) traz os detalhes e os apps que mais consomem.
- **pendencias**: painel lateral **Pendências** (`/pendencias`) com a agenda de hoje e de amanhã,
  os lembretes do app Lembretes (a lista "Pendências" é a caixa de entrada) e as pendências
  que o Claude anotou na memória do projeto. Na barra: 🔔 com o número de lembretes de hoje e
  atrasados, ✎ com as pendências do Claude, e um aviso "🆕 Novo" quando aparece lembrete ou
  compromisso novo (fica até você clicar ✓ visto). Para anotar, é só pedir ao Claude
  ("anota aí: ligar pro contador amanhã") ou usar `/anotar`.

Funcionam juntos ou separados.

## Instalar do zero (uns 3 minutos)

**Antes:** Mac com macOS 14 ou mais novo e o Claude atualizado (o app, na aba **Code**, ou o `claude` no terminal).
Não precisa de conta no GitHub nem de chave.

Escolha **um** dos dois jeitos.

### Jeito 1: pelo app

1. Na aba **Code**, clique no **+** ao lado da caixa de mensagem › **Plugins** › **Add marketplace**.
2. Cole `rodseventup/mods-mac-claude` e confirme.
3. Clique em **Add plugin** no **monitor-mac** e depois no **pendencias**.
4. **Abra uma sessão nova.** As que já estavam abertas não mostram a barra.

### Jeito 2: pelo Terminal

Cole um comando por vez:

```
claude plugin marketplace add rodseventup/mods-mac-claude
```
```
claude plugin install monitor-mac@mods-mac
```
```
claude plugin install pendencias@mods-mac
```

Depois **abra uma sessão nova** do Claude.

### Na primeira vez

1. O macOS pede permissão para **Lembretes** e **Calendários**, em nome de "Monitor Mac": clique em
   **Permitir**. Sem isso, o painel Pendências abre vazio.
2. Deu certo quando aparecer a barra com `CPU`, `RAM` e `SSD` logo acima da caixa de mensagem.
3. Peça ao Claude: *"anota aí: testar os mods hoje"*. Isso cria a lista **Pendências** no app Lembretes, e o
   item aparece no painel (clique no 🔔 ou digite `/pendencias`).

Nada sai do seu Mac: tudo é lido localmente, e os dados ficam em `~/Library/Application Support/Monitor Mac`.

### Se algo não aparecer

| O que aconteceu | O que fazer |
|---|---|
| A barra não aparece | Abra uma sessão **nova** e digite `/monitor`. Se ainda não vier, atualize o Claude. |
| Só aparece um **⏻** no canto | O monitor está desligado: clique no ⏻. |
| Só aparecem os selos, sem as sessões | A barra está recolhida: clique na seta para cima, à direita. |
| O painel Pendências está vazio | Libere em Ajustes do Sistema › Privacidade e Segurança › **Lembretes** e **Calendários**. |
| O Mac pede para instalar as "ferramentas de desenvolvedor" | Aceite (é o `git`, da Apple) e repita a instalação. |

### Atualizar

```
claude plugin marketplace update mods-mac
```
```
claude plugin update monitor-mac@mods-mac
```
```
claude plugin update pendencias@mods-mac
```

Depois abra uma sessão nova.

### Desinstalar

```
claude plugin uninstall monitor-mac@mods-mac
```
```
claude plugin uninstall pendencias@mods-mac
```

Seus lembretes continuam no app Lembretes.

## Como usar

Tudo aparece na **barra acima da caixa de mensagem** e em **painéis na lateral direita** do app.
Os painéis **nunca abrem sozinhos**: só com um clique na barra ou com `/monitor` e `/pendencias`.

### Linha 1: selos do Mac

`400K 34%` `48°` `CPU 23%` `RAM 11 GB` `SWP 1,2 GB` `SSD 115 GB` │ `🔔 3` `✎ 2`

| Selo | O que é | Ao clicar |
|---|---|---|
| **Azul `400K 34%`** ou **`1KK 12%`** | Memória da conversa desta sessão: o tamanho máximo (K = mil tokens, KK = milhão; `1KK` = 1 milhão) e quanto já foi usado. Fica **laranja** a partir de 80%: perto de o Claude resumir a conversa sozinho. | Pergunta **"Compactar a conversa desta sessão agora?"** com **Compactar** ou **Cancelar**. Compactar resume a conversa para liberar espaço (o Claude segue com o resumo, sem o texto inteiro); não tem como desfazer. |
| **Temperatura** `48°` | Temperatura do chip. | Abre o painel **Monitor**. |
| **CPU** | Quanto do processador está em uso agora (0 a 100% do Mac, medido como no Monitor de Atividade). | Abre o painel **Monitor**. |
| **RAM** | Memória em uso. | Abre o painel **Monitor**. |
| **SWP** | Swap: memória que o Mac jogou no disco por falta de RAM (só aparece quando há). | Abre o painel **Monitor**. |
| **SSD** | Espaço livre no disco. | Abre o painel **Monitor**. |
| **🔔 número** | Lembretes de hoje e atrasados. | Abre o painel **Pendências**. |
| **✎ número** (laranja, cor do Claude) | Pendências que o Claude anotou na memória deste projeto. | Abre o painel **Pendências**. |

**Cores dos selos do Mac** (temperatura, CPU, RAM, SWP, SSD): vão do **verde** (tranquilo) ao **amarelo** (atenção) e ao **vermelho** (crítico).
Um **pontinho laranja** no 🔔 ou no ✎ quer dizer que chegou coisa nova que você ainda não viu.

**Botões no canto direito** (valem para **todas** as sessões):

- **seta para baixo**: recolhe a barra e deixa só os selos (somem a linha das sessões, o aviso que gira e o
  "🆕 Novo"; o pontinho laranja no 🔔 continua avisando). Vira **seta para cima**, que abre de novo.
- **×**: desliga, ou seja, para de medir o Mac. Sobra um **⏻** (e os selos 🔔 e ✎); clique nele, ou use
  `/monitor`, para voltar. No painel Monitor, é o **⏻ desligar**.

**Muitas sessões abertas?** Os mods só trabalham na sessão que está **na sua tela**. As que ficam em
segundo plano (ou que outra sessão abriu) não medem nada nem leem os Lembretes; ao voltar para uma
delas, a barra se atualiza em poucos segundos. A leitura sai a cada 3 segundos e fica mais espaçada
(até 30) quando o Mac está sobrecarregado.

### Linha 2: sessões do Claude abertas

`● 📡 Revisar relatório – 1,4 GB` `● Site novo – 0,8 GB ✕`

- **Clicar no nome** leva direto para aquela sessão (troca de conversa sem procurar na lista lateral).
- **Bolinha ● e cor do nome**:
  - **azul** = o Claude está trabalhando nessa sessão;
  - **laranja** = está **esperando você**: uma pergunta, uma decisão ou uma permissão para continuar;
  - **verde** = **acabou de trabalhar e você ainda não abriu**. Some quando você clica nela, quando
    escreve nela ou quando ela volta a trabalhar;
  - **cinza** = parada, e você já viu.
- A sessão **em negrito** (cor normal do texto: branco no modo escuro) é a que você está usando agora.
  Quando ela termina, só a **bolinha** fica verde; some quando você escreve nela ou clica no nome dela.
- **📡 (antena)**: a sessão está com o **Controle Remoto** ligado, ou seja, dá para continuar
  ela pelo celular ou pelo claude.ai.
- **GB**: quanta memória (RAM) aquela sessão está usando.
- **✕**: **fecha** a sessão para liberar memória. Só aparece em sessão **parada** e nunca na que
  você está usando. **Não arquiva nem apaga nada**: a conversa continua na lista do app e,
  ao abrir de novo, volta de onde parou.

### Linha "🆕 Novo"

Quando aparece um lembrete ou compromisso novo, surge uma linha laranja "🆕 Novo: …".
Ela **fica até você clicar ✓ visto** (ou clicar nela, que também abre o painel Pendências).

Logo abaixo, um aviso vai **girando** a cada 10 segundos com o que é para hoje e os atrasados.

### Painel Monitor

No topo, **5 mini-cards lado a lado** — TEMP, CPU, RAM, SWAP e SSD — cada um com o número na cor
do risco e uma barrinha; embaixo, pressão de memória, núcleos e carga do processador. Depois,
histórico do uso de RAM, **apps que mais consomem** CPU (100% = um núcleo inteiro), memória e swap,
e a lista das sessões (com o mesmo ✕ para fechar as paradas).

### Painel Pendências

- **Agenda**: compromissos de hoje e amanhã. O ✓ só tira o compromisso do aviso da barra
  (não mexe na agenda); clicar de novo devolve.
- **Pendências de hoje**: lista "Pendências" do app Lembretes mais os lembretes de outras
  listas que vencem hoje. **✓ conclui** o lembrete; **🗑 apaga**. Sincroniza com o iPhone pelo iCloud.
- **Pendências programadas** (roxo): o que tem data futura. Começa **recolhido**, mostrando só
  quantas são e a data da próxima; clique no título (▸) para abrir. Cada item tem **↑ trazer para
  hoje** (muda a data no Lembretes), **✓ concluir** e **🗑 apagar**.
- **Atrasados em outras listas**: o que venceu e ficou para trás.
- **Pendências Claude**: itens da memória do Claude neste projeto que dizem que algo ficou
  pendente (palavras como "falta", "pendente", "agendado"). Clique no título para ler; **↩ Conversar** escreve o assunto na caixa de mensagem;
  **✓ Resolvido** marca como feito; **🗄 Arquivar** tira da memória (dá para voltar: o arquivo vai
  para `memory/arquivo/`).

### Anotar pendências

**É só pedir ao Claude, do seu jeito**, em qualquer conversa:

- "Anota aí: ligar pro contador amanhã."
- "Me lembra de pagar a conta de luz dia 10."
- "Inclui nas pendências: revisar o contrato sexta às 15h."

O Claude anota sozinho (o mod traz uma ferramenta de anotar que ele já conhece; não precisa
configurar nada) e responde em uma linha o que foi anotado e para quando. Sem data, fica para hoje.
O lembrete vai para a lista **Pendências** do app Lembretes: aparece no painel e no iPhone.

**Atalho sem passar pelo Claude:** `/anotar o que fazer [hoje | amanhã | dd/mm]`.
Ex.: `/anotar ligar pro contador amanhã`. Anota na hora, sem gastar uma resposta do Claude.

## Personalizar do seu jeito

Não precisa saber programar: **peça ao próprio Claude**, na aba Code, em português normal.
Fale "mod" e o nome dele (`monitor-mac` ou `pendencias`) para ele saber do que se trata.

**Exemplos de pedido:**

- "No mod monitor-mac, tira o selo de temperatura da barra."
- "No mod monitor-mac, deixa o selo de contexto laranja a partir de 70%, não 80%."
- "No mod monitor-mac, mostra a bateria do lado da temperatura."
- "No mod pendencias, usa a minha lista 'Tarefas' do Lembretes no lugar de 'Pendências'."
- "No mod pendencias, mostra a agenda dos próximos 3 dias, não só hoje e amanhã."
- "No mod pendencias, tira o aviso que fica girando na barra."

**Como funciona:**

1. O Claude faz uma **cópia sua** do mod e muda essa cópia.
2. Na primeira vez o app pergunta **"Turn on the mods Claude writes in this session?"**:
   clique em **Turn them on**. A mudança aparece quando o Claude termina a resposta.
3. Peça para ele **deixar a cópia ligada em todas as sessões**.
4. Depois **desinstale a versão do catálogo** para não aparecer tudo duas vezes:
   `/plugin uninstall monitor-mac` (ou pelo **+ › Plugins** no app).
   A partir daí, atualizações deste repositório não chegam mais na sua cópia.

**Dicas:**

- Um pedido por vez, e confira na tela antes do próximo.
- Não gostou? "Volta o mod como estava antes da última mudança."
- Peça "explica o que esse mod faz antes de mudar" se quiser entender primeiro.
- Mods rodam com as permissões do seu usuário no Mac: instale só de quem você confia.

**Documentação oficial (em inglês):**

- Plugins do Claude Code: https://code.claude.com/docs/en/plugins
- Mods (painéis, barra acima da caixa de mensagem): https://code.claude.com/docs/en/plugins/mods/overview.md
- Instalar e gerenciar plugins: https://code.claude.com/docs/en/plugins/install.md

## Recompilar os programinhas (opcional)

Os binários já vêm prontos. Para gerar de novo a partir do código Swift:
`sh monitor-mac/tools/build.sh` e `sh pendencias/tools/build.sh` (precisa do Xcode ou das
Command Line Tools).
