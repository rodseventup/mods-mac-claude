# Mods para o Claude no Mac

> ⚠️ **Só para Mac** (macOS 14 Sonoma ou mais novo, Apple Silicon ou Intel). Não funciona no Windows.
>
> **Não precisa conectar nada:** usa os apps Lembretes e Calendário do próprio Mac (só pede permissão na primeira vez). Sem Gmail, sem conta, sem conector.

Dois mods para o Claude Code no Mac (app Claude, aba Code, ou `claude` no terminal).

- **monitor-mac**: na barra acima da caixa de mensagem mostra RAM, swap, SSD livre,
  temperatura e quanto do contexto da conversa já foi usado. Logo abaixo ficam as sessões do
  Claude abertas, com quanta memória cada uma usa (clique para ir até ela, ✕ para fechar).
  O painel lateral **Monitor** (`/monitor`) traz os detalhes e os apps que mais consomem.
- **pendencias**: painel lateral **Pendências** (`/pendencias`) com a agenda de hoje e de amanhã,
  os lembretes do app Lembretes (a lista "Pendências" é a caixa de entrada) e as pendências
  que o Claude anotou na memória do projeto. Na barra: 🔔 com o número de lembretes de hoje e
  atrasados, ✎ com as pendências do Claude, e um aviso "🆕 Novo" quando aparece lembrete ou
  compromisso novo (fica até você clicar ✓ visto). `/anotar ligar pro contador amanhã` cria
  o lembrete direto.

Funcionam juntos ou separados.

## Instalar

**No app Claude (aba Code):** clique no **+** ao lado da caixa de mensagem › **Plugins** ›
**Add marketplace**, cole `rodseventup/mods-mac-claude` e depois **Add plugin** em cada um dos dois.

**No terminal**, dentro do `claude`:

```
/plugin install monitor-mac --marketplace rodseventup/mods-mac-claude
/plugin install pendencias --marketplace rodseventup/mods-mac-claude
```

Responda `y` para adicionar o catálogo e Enter para instalar para o seu usuário.

## Como usar

Tudo aparece na **barra acima da caixa de mensagem** e em **painéis na lateral direita** do app.
Os painéis abrem com um clique na barra ou com `/monitor` e `/pendencias`.

### Linha 1: selos do Mac

`400K 34%` `48°` `RAM 11 GB` `SWP 1,2 GB` `SSD 115 GB` │ `🔔 3` `✎ 2`

| Selo | O que é | Ao clicar |
|---|---|---|
| **Azul `400K 34%`** ou **`1KK 12%`** | Memória da conversa desta sessão: o tamanho máximo (K = mil tokens, KK = milhão; `1KK` = 1 milhão) e quanto já foi usado. Fica **laranja** a partir de 80%: perto de o Claude resumir a conversa sozinho. | Pergunta **"Compactar a conversa desta sessão agora?"** com **Compactar** ou **Cancelar**. Compactar resume a conversa para liberar espaço (o Claude segue com o resumo, sem o texto inteiro); não tem como desfazer. |
| **Temperatura** `48°` | Temperatura do chip. | Abre o painel **Monitor**. |
| **RAM** | Memória em uso. | Abre o painel **Monitor**. |
| **SWP** | Swap: memória que o Mac jogou no disco por falta de RAM (só aparece quando há). | Abre o painel **Monitor**. |
| **SSD** | Espaço livre no disco. | Abre o painel **Monitor**. |
| **🔔 número** | Lembretes de hoje e atrasados. | Abre o painel **Pendências**. |
| **✎ número** | Pendências que o Claude anotou na memória deste projeto. | Abre o painel **Pendências**. |

**Cores dos selos do Mac** (temperatura, RAM, SWP, SSD): vão do **verde** (tranquilo) ao **amarelo** (atenção) e ao **vermelho** (crítico).
Um **pontinho laranja** no 🔔 ou no ✎ quer dizer que chegou coisa nova que você ainda não viu.

### Linha 2: sessões do Claude abertas

`● 📡 Revisar relatório – 1,4 GB` `● Site novo – 0,8 GB ✕`

- **Clicar no nome** leva direto para aquela sessão (troca de conversa sem procurar na lista lateral).
- **Bolinha ● e cor do nome**:
  - **azul** = o Claude está trabalhando nessa sessão;
  - **laranja** = está **esperando você**: uma pergunta, uma decisão ou uma permissão para continuar;
  - **cinza** = parada, sem nada acontecendo.
- A sessão **em destaque** (cor e negrito) é a que você está usando agora.
- **📡 (antena)**: a sessão está com o **Controle Remoto** ligado, ou seja, dá para continuar
  ela pelo celular ou pelo claude.ai.
- **GB**: quanta memória (RAM) aquela sessão está usando.
- **✕**: **fecha** a sessão para liberar memória. Só aparece em sessão **parada** e nunca na que
  você está usando. **Não arquiva nem apaga nada**: a conversa continua na lista do app e,
  ao abrir de novo, volta de onde parou.

### Linha "🆕 Novo"

Quando aparece um lembrete ou compromisso novo, surge uma linha laranja "🆕 Novo: …".
Ela **fica até você clicar ✓ visto** (ou clicar nela, que também abre o painel Pendências).

Logo abaixo, um aviso vai **girando** a cada 5 segundos com o que é para hoje e os atrasados.

### Painel Monitor

Barras de RAM, swap e disco, temperatura, pressão de memória, histórico do uso de RAM,
**apps que mais consomem** memória e swap, e a lista das sessões (com o mesmo ✕ para fechar as paradas).

### Painel Pendências

- **Agenda**: compromissos de hoje e amanhã. O ✓ só tira o compromisso do aviso da barra
  (não mexe na agenda); clicar de novo devolve.
- **Pendências de hoje**: lista "Pendências" do app Lembretes mais os lembretes de outras
  listas que vencem hoje. **✓ conclui** o lembrete; **🗑 apaga**. Sincroniza com o iPhone pelo iCloud.
- **Atrasados em outras listas**: o que venceu e ficou para trás.
- **Pendências Claude**: itens da memória do Claude neste projeto que dizem que algo ficou
  pendente. Clique no título para ler; **↩ Conversar** escreve o assunto na caixa de mensagem;
  **✓ Resolvido** marca como feito; **🗄 Arquivar** tira da memória (dá para voltar: o arquivo vai
  para `memory/arquivo/`).
- **`/anotar o que fazer [hoje | amanhã | dd/mm]`** cria o lembrete na lista Pendências.
  Ex.: `/anotar ligar pro contador amanhã`.

## Primeira vez

- O Pendências pede permissão para **Lembretes** e **Calendários** (janela do macOS em nome de
  "Monitor Mac"). Sem permissão o painel abre, mas vazio. Para liberar depois:
  Ajustes do Sistema › Privacidade e Segurança › Lembretes / Calendários.
- A lista "Pendências" do app Lembretes é criada no primeiro `/anotar`.
- Nada sai do seu Mac: tudo é lido localmente (os dados ficam em
  `~/Library/Application Support/Monitor Mac`).

## Recompilar os programinhas (opcional)

Os binários já vêm prontos. Para gerar de novo a partir do código Swift:
`sh monitor-mac/tools/build.sh` e `sh pendencias/tools/build.sh` (precisa do Xcode ou das
Command Line Tools).
