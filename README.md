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
