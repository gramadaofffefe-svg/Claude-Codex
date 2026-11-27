# Forja

Agente de codificação com chat, histórico, múltiplos provedores de IA, MCP,
conectores personalizados e ponte real com o Termux — empacotado como APK
Android via Capacitor + GitHub Actions.

## O que já funciona nesta versão

- **Chat com histórico** — sessões e mensagens salvas no aparelho (IndexedDB).
- **Multi-IA** — Gemini, OpenAI, Anthropic ou qualquer endpoint compatível com
  a API da OpenAI (OpenRouter, Groq, Ollama local etc.), trocável na hora.
- **MCP** — cadastre a URL de um servidor MCP remoto e as ferramentas dele
  aparecem automaticamente para o agente usar.
- **Conectores personalizados** — descreva uma API HTTP em JSON e ela vira
  ferramenta do agente, sem escrever código novo.
- **Ponte com Termux** — `run_shell`, `clone_repository`, `install_dependencies`,
  `read_file`, `write_file` rodam de verdade no Termux instalado no celular.
- **Plan Mode** — trava o agente em modo leitura/planejamento até você aprovar.
- **Auto Memory** — depois de cada sessão, extrai fatos duráveis e injeta nas
  próximas conversas.
- **Confirmação de operações perigosas** — comandos destrutivos (`rm -rf`,
  `git push`, etc.) pedem confirmação explícita antes de rodar.
- **Permission Rules / Sandbox Mode** — restringe o agente a pastas
  específicas e bloqueia padrões de comando, configurável em "Permissões".
- **Papéis de agente (Custom Agents)** — AI Developer, Architect, Auditor,
  Scientist, Strategist, CEO, selecionáveis por sessão, mais criação de
  papéis próprios via Marketplace.
- **Sistema multiagente** — `/pipeline` (planeja → desenvolve → revisa →
  documenta), `/compete <papel1,papel2|pedido>` (vários papéis respondem o
  mesmo pedido) e `/negotiate <papelA,papelB|tema>` (dois papéis debatem).
- **Projetos / Worktrees / FORJA.md** — associe cada sessão a uma pasta do
  Termux; se existir um `FORJA.md` na raiz, as instruções dele entram
  automaticamente no contexto daquela sessão.
- **Hooks** — dispara HTTP ou shell em `session_start`, `before_shell`,
  `after_shell`, `task_done`.
- **Comandos de barra** — `/security-review`, `/code-review`,
  `/deep-research`, `/insights`, `/team-onboarding`, `/dataviz`, `/plan`.
- **Mensageria entre sessões** — o agente pode ler o histórico de outra
  sessão pelo título.
- **Marketplace** — exporte/importe papéis, conectores e servidores MCP
  como um arquivo `.json` único.
- **MCP Resources** — além de ferramentas, o Forja também lista e lê
  recursos expostos por servidores MCP.

## Como colocar no GitHub e gerar o APK

1. Crie um repositório novo no GitHub e suba esta pasta inteira.
2. Vá em **Actions** no repositório — o workflow `Build APK` roda sozinho a
   cada push na branch `main` (ou dispare manualmente em "Run workflow").
3. Na **primeira** execução, a Action gera a pasta `android/` automaticamente
   e a commita de volta no repositório — isso é esperado, deixa rodar.
4. Quando o build terminar, abra a execução em Actions → baixe o artefato
   `forja-debug-apk` → é o `.apk` para instalar no celular (ative "fontes
   desconhecidas" para instalar fora da Play Store).

## Como ativar a ponte com o Termux (passo manual, uma vez)

Depois que a Action gerar a pasta `android/` pela primeira vez, siga as
instruções no topo de `android-plugin/TermuxBridgePlugin.java` para copiar o
plugin pra dentro do projeto Android e registrar ele. Sem esse passo manual,
o chat/IA/MCP/conectores funcionam normalmente, mas `run_shell`,
`clone_repository` e `install_dependencies` não vão ter o que chamar.

No celular, antes de usar:
- Instale o Termux (F-Droid ou GitHub — a versão da Play Store é antiga e não
  suporta comandos externos).
- Edite `~/.termux/termux.properties`, adicione `allow-external-apps = true`,
  rode `termux-reload-settings`.

## Rodando localmente para testar antes de gerar o APK

```bash
npx serve www
```

Abra no navegador — tudo funciona exceto a ponte com Termux (que só existe
dentro do APK Android instalado).

## Estrutura

```
forja/
├── www/                  # interface + lógica (vira o app dentro do WebView)
│   ├── index.html
│   ├── css/style.css
│   └── js/
│       ├── memory.js       # histórico + auto memory (IndexedDB)
│       ├── providers.js    # Gemini / OpenAI / Anthropic / custom
│       ├── mcp-client.js   # cliente MCP: tools + resources (JSON-RPC/HTTP)
│       ├── connectors.js   # conectores HTTP personalizados
│       ├── termux-bridge.js
│       ├── permissions.js  # Permission Rules / Sandbox Mode
│       ├── hooks.js        # HTTP/shell hooks
│       ├── roles.js        # Custom Agents / papéis (CEO, Architect...)
│       ├── project.js      # Projetos/worktrees + FORJA.md
│       ├── marketplace.js  # exportar/importar pacotes
│       ├── orchestrator.js # pipeline / competição / negociação
│       ├── commands.js     # comandos de barra (/security-review etc.)
│       ├── tools.js        # ferramentas internas do agente
│       ├── agent.js        # loop principal do agente
│       └── app.js          # liga tudo à interface
├── android-plugin/        # plugin nativo (ponte Termux) — instalação manual
├── .github/workflows/      # build automático do APK
└── docs/ROADMAP.md         # tudo que falta das funções pedidas, com status real
```

Veja `docs/ROADMAP.md` para o mapeamento completo de todas as funcionalidades
pedidas (estilo Claude Code) e o que ainda falta construir.
