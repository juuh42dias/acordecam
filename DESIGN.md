# Design — AcordeCam

## Direção: cancioneiro risografado

**Tese.** Um cancioneiro risografado que funciona. A tablatura é o objeto central e a câmera é a prensa que a imprime em tempo real; o oposto do dashboard escuro com neon ou do papel envelhecido de app de música.

**Cena física.** Uma pessoa pratica violão à tarde, na sala, com o notebook apoiado e a câmera olhando o braço. A luz é clara; a tela precisa ser legível sem parecer um painel de banco. Por isso a superfície é papel claro com blocos de cor chapada, e não uma interface escura.

** Mundo visual.** Songbooks populares, zines e impressão risográfica de duas ou três tintas: papel paçoca, papel novo, tinta preta quente, rosa-urucum fluorescente, verde-petróleo e amarelo marca-texto. As cores fazem trabalho: teal é o painel do acorde, rosa é ação primária e foco de acento, amarelo é estado ativo/calibração/destaque, papel é a folha da tablatura. Granulação sutil de impressão cobre o fundo; marcas de registro aparecem no HUD e nos textos de procedência.

**Assinatura.** O carimbo gigante do acorde com sobreimpressão rosa deslocada, que entra com um golpe curto quando o acorde estabiliza, e a folha de tablatura onde cada acorde vira uma coluna de seis linhas, com a coluna mais recente marcada a marca-texto amarelo. No modo demonstração, o braço de madeira ilustrado recebe os marcadores numerados dos dedos, coerentes com o diagrama.

## Paleta

| Token | Hex | Uso |
| --- | --- | --- |
| `--paper` | `#F2E8D5` | fundo da página, chips de dedos |
| `--paper-hi` | `#FCF6E9` | painéis de leitura, textos claros sobre ink/teal |
| `--paper-sheet` | `#F7EFDF` | folha da tablatura e máscaras dos números |
| `--ink` | `#17130F` | texto, contornos de 2 px, botões primários |
| `--ink-soft` | `#584D40` | texto secundário (contraste ≥ 6,7:1 no papel) |
| `--pink` | `#FF4F6E` | ação primária, fantasma do carimbo, marcador do dedo 1, estado de demonstração |
| `--pink-ink` | `#B01C3C` | textos e símbolos `x` que precisam de contraste no papel |
| `--teal` | `#0A625B` | painel "Acorde agora" |
| `--teal-deep` | `#074943` | recipiente do diagrama |
| `--teal-muted` | `#CFE2DB` | texto secundário sobre teal (contraste 5,3:1) |
| `--yellow` | `#F7B733` | destaque da coluna recente, barra de confiança, ação secundária, foco |
| `--wood` | `#A36034` | madeira ilustrada no modo demo |
| `--pink-wash` | `#FFE1E6` | hover destrutivo leve |

Contraste verificado: ink/papel 15,2:1; ink-soft/papel 6,8:1; cream/teal 6,7:1; teal-muted/teal 5,3:1; ink/rosa 5,8:1; ink/amarelo 10,4:1. Amarelo e rosa não são usados como texto pequeno sobre teal.

## Tipografia

- **Display e títulos:** Bricolage Grotesque (variável 200–800), tracking apertado (-0,03 a -0,045em), pesos 700/800. É usada no wordmark, títulos de painel, carimbo do acorde (até 88 px), nomes dos acordes na tablatura e chamada inicial.
- **Texto e controles:** Public Sans (variável), 12–16 px, linhas de 1,4–1,55, medida de 42–54ch nos textos longos.
- **Dados e rótulos técnicos:** DM Mono 400/500 para rótulos de campo, números da tablatura, status, confiança, chips de dedos e HUD. Nunca é usada como fantasia "técnica" em textos corridos.

Fontes auto-hospedadas em `src/acordecam/web/fonts/` (subsets latin/latin-ext em woff2), com licenças OFL em `fonts/licenses/`.

## Espaçamento, forma e profundidade

- Grid principal: largura máxima 1720 px, padding 20 px 28 px 30 px, duas colunas `minmax(0, 1.52fr) / minmax(400px, 1fr)`, gap 20 px. Em ≤ 1060 px vira uma coluna (máx. 880 px). Em ≤ 720 px, padding 12 px e gap 14 px.
- Painéis: raio 14 px, borda ink de 2 px, sombra suave de papel `0 22px 36px -28px rgba(23,19,15,.58)`; nunca sombra dura deslocada.
- Botões: altura 38 px (32 px pequenos, 46 px grandes), raio 8–10 px, borda ink de 2 px, sombra de 2 px; hover ergue 1 px, ativo desce 1 px. Botões de chip têm 30 px e borda 1,5 px.
- Carimbo do acorde: 58–88 px, linha 0,86; fantasma rosa deslocado 4 px.
- Folha de tablatura: altura fixa de 328 px no desktop (304 px no celular), sistema de 4 colunas por linha, 6 linhas de corda com espaçamento 18 px, números DM Mono 15,5 px sobre máscaras de papel, barras de compasso de 1,5–1,8 px e barra final dupla.
- Diálogo de ajuda: largura máx. 780 px, cabeçalho amarelo, corpo em duas colunas, caixa de "Limites honestos" em papel.

## Movimento

Uma única gramática de movimento, com curva `cubic-bezier(0.16, 1, 0.3, 1)`:

- Carimbo: `stampIn` (escala 1,16 → 1, rotação -2,5° → 0, desfoque 2 px → 0) em 0,48 s; fantasma acompanha.
- Coluna nova da tablatura: `tabColIn` (opacidade 0 → 1, deslocamento 5 px → 0) em 0,42 s, com rolagem suave até o fim da folha quando necessário.
- Marcadores dos dedos no modo demo: entrada com `easeOutBack` em 0,32 s.
- Pulso de estado ao vivo: anel rosa expansivo em 1,8 s; ponto de calibração pisca em 1,2 s.
- Diálogo: `dialogIn` 0,26 s.
- `prefers-reduced-motion: reduce` desliga animações e transições; a tablatura aparece visível de imediato e o loader fica estático.

## Estados e conteúdo

- **Inicial / permissão:** ao carregar, o app dispara o pedido de câmera do navegador; o palco mostra o overlay "Permita o uso da câmera", instrução do aviso de permissão e o botão "Ver demonstração sem câmera". O chip de status vira "Solicitando câmera…" e o painel do acorde mostra "Aguardando permissão". Se a permissão for negada, ocupada ou negada pelo navegador, o estado de erro explica o motivo e oferece tentar novamente ou abrir a demonstração.
- **Mini câmera (ao vivo):** quadrinho flutuante fixo no canto inferior esquerdo (252 px no desktop, 174 px no celular), com cabeçalho em tinta, ponto rosa pulsante, título "Câmera", selo amarelo do acorde atual (tracejado quando ainda é provisório) e botão de minimizar/expandir. O corpo desenha em canvas a imagem da câmera, a grade do braço, o esqueleto da mão e os pontos numerados dos dedos; sem mão, mostra o convite "Aponte a mão para o braço". Quando minimizado, resta uma pílula com o cabeçalho e o selo do acorde.
- **Inicial (câmera desligada):** palco escuro com chamada "Aponte a câmera. Toque. A tablatura se escreve.", três passos, CTA rosa "Ligar câmera" e secundário contornado "Ver demonstração"; ilustração autoral de braço com carimbo "Am"; painel de acorde com "?" e grade vazia; folha com arte de tablatura e convite.
- **Solicitando câmera:** overlay escuro com loader e instrução de permissão.
- **Calibrando (cantos):** vídeo ao vivo, quatro handles circulares rosas com as letras A, B, C e D (sem função fixa: qualquer letra pode ir para qualquer canto), contorno tracejado do quadrilátero atual, faixa de instrução "em qualquer ordem" e botões Cancelar / Reconhecer braço. Os cantos são ordenados por ângulo; o par de lados mais longo indica o eixo do braço; o perfil de gradientes ao longo do braço é correlacionado com as posições esperadas dos trastes `2 × (1 − 2^(−n/12))` para descobrir qual ponta é a pestana; a lateral da 6ª corda usa a orientação do vetor pestana → 12ª casa como palpite inicial.
- **Calibrando (revisão de orientação):** a grade do braço é desenhada sobre o vídeo com os rótulos **Pestana** e **12ª casa** (pílulas amarelas) e **6ª corda** e **1ª corda** (pílulas rosas). Os handles somem e entram os botões Voltar aos cantos, Inverter pestana ↔ 12ª, Inverter 6ª ↔ 1ª e Usar esta orientação. Inverter recalcula a calibração canônica e redesenha a prévia; o servidor valida e salva somente ao confirmar.
- **Ao vivo:** grade do braço em canvas (cordas creme, trastes amarelos, pestana creme, pontos rosa, números de casa em mono), esqueleto da mão em creme translúcido, marcadores numerados por dedo; HUD "Câmera 01" e latência; painel de acorde em `listening`, `forming`, `holding` ou `uncertain`; chips de dedos com corda e casa.
- **Demonstração:** cena de madeira e corpo de violão desenhada em canvas, grade e marcadores simulados, chips de demonstração e HUD de passo; Tab badge "Demonstração" e fonte "Demonstração sintética"; conclusão com "fim" e convite para sair.
- **Erro de câmera:** cartão central com ícone, título e mensagem específicos (permissão negada, nenhuma câmera, câmera ocupada, timeout) e ações Tentar novamente / Ver demonstração.
- **Vazio, carregando, hover, foco, desabilitado, reduzido:** definidos em CSS; botões de exportação e desfazer ficam desabilitados sem eventos.

## Voz e microcopy

Português brasileiro direto, com verbos no imperativo e explicações curtas. "Acorde firme. Já está na tablatura." em vez de "Sucesso!". Erros nomeiam o problema e a recuperação. O modo demo é sempre rotulado como sintético. A ajuda termina com "Limites honestos" em vez de promessas.

## Responsividade

- ≥ 1061 px: duas colunas; palco e painel de acorde/lado a lado; tablatura abaixo do acorde.
- 721–1060 px: uma coluna; tablatura e acorde em largura total; topbar compacta.
- ≤ 900 px: topbar quebra em duas linhas e esconde o subtítulo da marca.
- ≤ 840 px: palco inicial passa a altura automática para o texto respirar.
- ≤ 720 px: topbar estática, CTAs empilhados, arte do palco vira textura de fundo, tablatura com altura 304 px, ajuda em uma coluna, toast com raio 14 px.
- ≤ 420 px: ajustes finos de carimbo, diagrama e botões.

Testado em 1440×900, 1024×768, 768×1024 e 390×844 (paisagem e retrato de página inteira).

## Acessibilidade

- Foco visível global: contorno ink de 3 px + anel amarelo de 5 px.
- Handles de calibração são botões com rótulos ARIA e suporte a setas; `Shift` amplia o passo.
- Região `aria-live` anuncia acordes reconhecidos, inclusão na tablatura, demonstração e limpeza.
- Canvas têm equivalentes textuais (painel de acorde, chips de dedos, SVG da tablatura com `aria-label` descritivo).
- Diálogo nativo `<dialog>` com Escape e retorno de foco.

## Arquivos de implementação

- `src/acordecam/web/index.html` — estrutura e SVG autoral.
- `src/acordecam/web/styles.css` — tokens, componentes, animações e responsividade.
- `src/acordecam/web/app.js` — estado, câmera, WebSocket, canvas, SVG da tablatura e exportação.
- `src/acordecam/web/fonts/` — fontes e licenças.
- `docs/screenshots/` — capturas do app em execução (inicial, demonstração, demonstração completa e celular).
