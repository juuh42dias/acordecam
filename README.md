# AcordeCam

**Da câmera para a tablatura.** Aponte a webcam para o braço do violão ou da guitarra, forme um acorde e veja o nome, o diagrama e a tablatura aparecerem — tudo processado localmente no seu computador.

> **Projeto de estudos e hobby musical.** O AcordeCam foi feito para aprender e praticar música e visão computacional, sem fins comerciais. Use como ferramenta de estudo e experimente à vontade; a precisão depende da câmera, da luz e da calibração.

[![CI](https://github.com/juuh42dias/acordecam/actions/workflows/ci.yml/badge.svg)](https://github.com/juuh42dias/acordecam/actions/workflows/ci.yml)
![Python](https://img.shields.io/badge/Python-3.10%E2%80%933.12-17130F)
![Licença](https://img.shields.io/badge/licen%C3%A7a-MIT-FF4F6E)

![AcordeCam em modo de demonstração, com o acorde Am e a tablatura de C, G e Am](docs/screenshots/02-demo.webp)

> A imagem acima é o modo **demonstração**, com progressão sintética rotulada. Sem câmera disponível, é só clicar em **Ver demonstração**.

<p align="center">
  <img src="docs/screenshots/04-mobile-demo.webp" width="290" alt="AcordeCam em um celular durante a demonstração" />
  &nbsp;&nbsp;
  <img src="docs/screenshots/03-demo-completa.webp" width="560" alt="AcordeCam com a demonstração concluída e sete acordes na tablatura" />
</p>

### Câmera ao vivo com mini frame de rastreio

Ao abrir, o AcordeCam pede permissão para usar a câmera. Durante a leitura ao vivo, um **pequeno frame flutuante** no canto inferior esquerdo mostra a imagem da câmera com a grade do braço, o esqueleto da mão e **pontos numerados acompanhando as pontas dos dedos**, além do acorde atual. Ele pode ser minimizado pelo botão no cabeçalho.

![AcordeCam ao vivo com o mini frame mostrando os pontos dos dedos e o acorde G](docs/screenshots/05-ao-vivo.webp)

> Essas capturas usam uma cena de câmera desenhada e respostas de reconhecimento simuladas para documentar a interface; o fluxo real usa a webcam e o MediaPipe no seu computador.

### Calibração em qualquer ordem e orientação

Os quatro pontos podem ir para os cantos do braço em qualquer ordem. Ao reconhecer, o app ordena os cantos, estima o sentido do braço pelo espaçamento dos trastes e mostra a prévia abaixo; se a pestana ou as cordas ficarem invertidas, os botões **Inverter** corrigem antes de aplicar.

![Prévia de orientação do braço com os rótulos Pestana, 12ª casa, 6ª corda e 1ª corda](docs/screenshots/06-calibracao.webp)

## O que ele faz

- **Pede a câmera ao abrir:** o app dispara o pedido de permissão assim que carrega, com uma tela de "Permita o uso da câmera" e a opção "Ver demonstração sem câmera" enquanto o aviso do navegador está aberto.
- **Mini frame de rastreio:** durante a leitura ao vivo, um quadrinho flutuante e minimizável mostra a câmera, a grade do braço, o esqueleto da mão, os pontos numerados seguindo as pontas dos dedos e o acorde reconhecido.
- **Calibração independente da ordem e da orientação:** os quatro cantos do braço podem ser marcados na ordem que quiser e o braço pode aparecer deitado, em pé, de cabeça para baixo ou espelhado. O app ordena os cantos, usa o espaçamento dos trastes para descobrir onde está a pestana e mostra uma prévia com os rótulos **Pestana**, **12ª casa**, **6ª corda** e **1ª corda**; se precisar, dois botões invertem os lados antes de confirmar.
- **Lê a mão pela câmera:** depois de calibrado, projeta as pontas dos dedos sobre cordas e casas, seja qual for a rotação do braço na imagem, e usa a posição canônica para identificar o acorde.
- **Reconhece 169 formas de acordes** (96 nomes): maiores, menores, sétima, menores com sétima, sétima maior, sexta, suspensos (2 e 4) e nona adicionada, em posições abertas e pestanas de Mi e Lá nas 12 primeiras casas.
- **Mostra o acorde agora:** carimbo grande, nome por extenso em português, confiança, diagrama de cordas/trastes e leitura dos dedos detectados (dedo, corda e casa).
- **Escreve a tablatura:** cada acorde estável vira uma coluna de seis linhas, com `x` para corda abafada e destaque na coluna mais recente. Dá para **copiar em ASCII**, **baixar `.txt`**, **desfazer** e **limpar**.
- **Três afinações:** padrão (E A D G B E), meio tom abaixo (E♭ A♭ D♭ G♭ B♭ E♭) e um tom abaixo (D G C F A D), com nomes de acordes transpostos.
- **Modo demonstração:** progressão sintética C · G · Am · F · Dm · G · C com braço ilustrado e marcadores dos dedos, para explorar a interface sem câmera.
- **Local e privado:** os quadros vão apenas do navegador para o servidor Python na sua própria máquina (`localhost`). Nada é enviado para a nuvem, e o app não faz chamadas externas em tempo de execução.
- **Acessível e responsivo:** teclado com foco visível, handles de calibração operáveis por setas, anúncios via `aria-live`, suporte a `prefers-reduced-motion` e layout para desktop, tablet e celular.

## Como funciona

```text
webcam ──► navegador (captura em JPEG, ~10 fps) ──► WebSocket local
                                                     │
                                                     ▼
                     MediaPipe Hand Landmarker (até 2 mãos, 21 pontos)
                                                     │
                                                     ▼
     homografia inversa dos 4 pontos ──► (corda, casa contínua) por ponta de dedo
                                                     │
                                                     ▼
     casamento geométrico com 169 formas + hipótese "sem acorde"
                                                     │
                                                     ▼
     estabilização temporal (420 ms para adquirir, 620 ms para trocar, 950 ms para soltar)
                                                     │
                                                     ▼
                painel do acorde + coluna na tablatura + exportação ASCII
```

1. **Calibração:** os quatro cantos do braço (pestana e 12ª casa × 6ª e 1ª corda) definem uma homografia entre a imagem e o braço "retoificado". Os cantos são ordenados automaticamente; o par de lados mais longo indica o sentido do braço e o padrão de espaçamento dos trastes (mais largos perto da pestana, mais estreitos perto da 12ª casa) decide qual ponta é a pestana — a mesma matemática de `2 × (1 − 2^(−n/12))`. O resultado aparece numa prévia com rótulos e pode ser invertido antes de confirmar.
2. **Dedos:** as pontas de indicador, médio, anelar e mínimo são convertidas em coordenadas `(u, t)` do braço. `u` indica a corda; `t` vira casa contínua por `−12 × log₂(1 − t/2)`. O polegar é ignorado.
3. **Casamento:** cada forma é descrita por grupos de cordas, como um dedo em uma corda, uma pestana de indicador ou uma mini-pestana de 2 a 4 cordas. Uma programação dinâmica distribui as pontas detectadas entre os grupos e cobra por dedos não explicados, grupos sem dedo e dedos fora do dedo preferido. Formas com o mesmo nome (por exemplo, duas posições de Sol maior) competem entre si.
4. **Confiança:** combina o ajuste absoluto dos pontos e a margem contra a segunda melhor forma e contra a hipótese de "nenhum acorde". O valor exibido é essa confiança geométrica, não uma probabilidade estatística calibrationada em usuários reais.
5. **Estabilização:** o servidor acumula evidência com decaimento exponencial e só aceita um acorde depois de sustentado; cada nova aquisição recebe um `epoch`, que o navegador usa para registrar um evento sem duplicar enquanto a mão permanece na posição.
6. **Tablatura:** o navegador renderiza a folha em SVG e o servidor Python gera o texto ASCII de seis linhas. A câmera reconhece a **ordem** dos acordes; ritmo não é detectado.

## Instalação

**Requisitos:** Python **3.10, 3.11 ou 3.12** (o MediaPipe 0.10.21 ainda não oferece wheel para 3.13+), webcam, navegador moderno com `getUserMedia` (Chrome, Edge, Firefox ou Safari recentes) e sistema com porta local livre (padrão `8765`).

```bash
git clone https://github.com/juuh42dias/acordecam.git
cd acordecam

python3.12 -m venv .venv
source .venv/bin/activate          # Windows: .venv\Scripts\activate

python -m pip install --upgrade pip
pip install --only-binary=:all: -e .
```

O parâmetro `--only-binary=:all:` evita compilações locais de dependências como `sentencepiece`. Se preferir, `pip install -r requirements.txt` já traz essa opção e, em seguida, `pip install -e . --no-deps` instala o comando.

Depois:

```bash
acordecam
# ou: python -m acordecam
```

O navegador abre em <http://localhost:8765>. Opções: `--port 9000`, `--host 0.0.0.0`, `--no-browser`, `--model /caminho/hand_landmarker.task`.

> O modelo `hand_landmarker.task` (≈ 7,5 MB) já vem no repositório, assim como as fontes. Não é preciso baixar nada depois de instalar.

## Como usar

1. **Permita o uso da câmera.** O pedido aparece automaticamente ao abrir a página (o navegador mostra o próprio aviso de permissão). Se você ainda não quiser liberar, use **Ver demonstração sem câmera** na tela de permissão. Se a câmera for negada, ocupada ou não existir, o app explica o motivo e oferece tentar de novo ou abrir a demonstração.
2. **Calibre o braço, em qualquer ordem.** Arraste os quatro pontos **A, B, C e D** até os quatro cantos do braço (as interseções das cordas 6ª e 1ª com a pestana e com a 12ª casa). Não importa qual letra vai para qual canto, nem se o braço aparece deitado, em pé, invertido ou espelhado. Também dá para selecionar um ponto com `Tab` e ajustar com as setas (com `Shift`, o passo é maior).
3. **Confira a orientação.** Toque em **Reconhecer braço**. O app ordena os cantos e mostra uma prévia com a grade e os rótulos **Pestana**, **12ª casa**, **6ª corda** e **1ª corda**. Se a pestana ou as cordas estiverem trocadas, use **Inverter pestana ↔ 12ª** ou **Inverter 6ª ↔ 1ª** (ou **Voltar aos cantos** para reposicionar). Quando estiver certo, toque em **Usar esta orientação**. A calibração fica salva no navegador por câmera; **Recalibrar** refaz o processo quando quiser.
4. **Toque e segure.** Forme o acorde e mantenha a mão por cerca de meio segundo. O carimbo aparece, o diagrama é preenchido, os dedos detectados aparecem na parte de baixo do palco e a coluna entra na tablatura. O **mini frame "Câmera"** no canto inferior esquerdo acompanha a mão com pontos numerados sobre os dedos e mostra o acorde atual; use a seta no cabeçalho para minimizar ou reabrir.
5. **Troque de acorde** movendo a mão para a próxima forma. Para registrar o **mesmo acorde outra vez**, tire a mão do braço por cerca de um segundo e forme-o novamente.
6. **Exporte.** **Copiar ASCII** coloca o texto no clipboard; **Baixar .txt** salva `acordecam-tablatura.txt`. **Desfazer** remove o último acorde e **Limpar** esvazia a sessão. Mudar a afinação limpa a sessão e reinicia a leitura.

### Dicas para a câmera

- Aponte a câmera **de cima para baixo** para o braço, com a pestana e a 12ª casa inteiras no quadro.
- Prefira luz vinda de cima ou de frente; evite contraluz e sombras fortes dos dedos sobre as cordas.
- Deixe as **pontas dos dedos visíveis**, sem mangas compridas. Unhas muito longas e câmera muito de lado atrapalham a projeção.
- O app não espelha a imagem: o que aparece à esquerda na tela é o que está à esquerda no quadro da câmera. Os handles são arrastados sobre a própria prévia, então a calibração continua direta.
- Use o **mini frame** para conferir se os pontos estão caindo sobre as cordas certas. Se os pontos aparecerem deslocados dos dedos, clique em **Recalibrar** com a mão fora do braço e ajuste os quatro cantos.
- Se você usa **capotraste**, o reconhecimento continua lendo a forma dos dedos como se fosse a pestana; os nomes dos acordes ficarão relativos à afinação escolhida, não ao capotraste.

## Acordes e afinações

| Qualidade | Exemplos de nomes | Exemplos de formas |
| --- | --- | --- |
| Maior | C, G, D, A, E, F, B♭, F♯ | abertas + pestanas E/A |
| Menor | Am, Em, Dm, Bm, C#m, Gm | abertas + pestanas E/A |
| Sétima | C7, G7, D7, E7, B7, F7 | abertas + pestanas E/A |
| Menor com sétima | Am7, Em7, Dm7, Bm7 | abertas + pestanas E/A |
| Sétima maior | Cmaj7, Fmaj7, Dmaj7, Ebmaj7 | abertas + pestanas E/A |
| Sexta | A6, D6, E6, G6, B♭6 | abertas + pestana A |
| Suspensos | Asus2, Asus4, Dsus2, Dsus4, Gsus4, Csus2 | abertas + pestana A |
| Nona adicionada | Cadd9, Eadd9 | abertas |

As formas de pestana cobrem as casas 1 a 10 no molde de Mi (até a 12ª casa) e 1 a 9 no molde de Lá (até a 12ª casa). O catálogo fica em `src/acordecam/music/library.py` e pode ser estendido — cada forma é validada pelos testes.

Afinações disponíveis (deslocamento uniforme das seis cordas, com transposição dos nomes):

| ID | Nome na interface | Cordas (6ª → 1ª) |
| --- | --- | --- |
| `standard` | Padrão | E A D G B E |
| `half_down` | Meio tom abaixo | E♭ A♭ D♭ G♭ B♭ E♭ |
| `whole_down` | Um tom abaixo | D G C F A D |

## Exemplo de saída ASCII

```text
Tablatura — AcordeCam
Afinação: Padrão (E A D G B E)
Ordem dos acordes reconhecidos pela câmera; sem marcação de ritmo.

     C     G     Am    F
e |--0---|--3---|--0---|--1---|
B |--1---|--0---|--1---|--1---|
G |--0---|--0---|--2---|--2---|
D |--2---|--0---|--2---|--3---|
A |--3---|--2---|--0---|--3---|
E |--x---|--3---|--x---|--1---|
```

Cada sistema tem quatro colunas; a partir de nove acordes a folha rola verticalmente. `0` é corda solta, `x` é corda abafada e números de dois dígitos como `12` ocupam a mesma célula.

## Limitações honestas

O AcordeCam lê **geometria**, não som. Isso traz limites reais que estão visíveis na interface e documentados aqui:

- **Dedos escondidos mudam a resposta.** Se o indicador que prende a 1ª casa da corda Si em Dó maior não for detectado, as duas pontas restantes formam exatamente Cmaj7. O app mostra os dedos que viu e a confiança; mantenha as pontas visíveis para melhor precisão.
- **Pestanas e mini-pestanas são inferidas.** Uma mesma ponta de dedo pode cobrir duas, três ou quatro cordas. O casamento prefere formas mais comuns e cobra uma penalidade maior para pestanas que cobrem mais cordas: por exemplo, um único indicador deitado em Sol–Si–Mi na 2ª casa é lido como **Dmaj7** (Sol–Si–Mi), não como A6 (Ré–Sol–Si–Mi). Tocar A6 com os quatro dedos é reconhecido normalmente.
- **Cordas abafadas e não tocadas não são visíveis.** Os contatos de D5 e Dsus2, por exemplo, são idênticos para a câmera; o app prefere o acorde completo (Dsus2). O mesmo vale para E5/Em e A5/Asus2.
- **Sem ritmo, sem áudio.** A tablatura guarda a ordem dos acordes, não durações, batidas ou levadas. O app não usa microfone.
- **Sem detecção de capotraste, Drop D, DADGAD, viola caipira, baixo ou ukulele.** As três afinações disponíveis são transposições uniformes das seis cordas.
- **Sem polegar frettando** e sem acordes além da 12ª casa.
- **Desempenho varia com a máquina.** O MediaPipe roda em CPU a cada quadro; o navegador envia um quadro por vez, em torno de 10 fps, e mostra a latência do último quadro no HUD. Em computadores mais lentos, a resposta fica mais lenta, mas a estabilização em milissegundos se mantém.
- **A confiança é geométrica.** É útil para perceber ambiguidades e dedos faltando, mas não é uma probabilidade validada em um conjunto grande de mãos e câmeras reais.

Se quiser contribuir com dados reais de câmera (vídeos calibrados e acordes anotados), eles serão muito bem-vindos para calibrationar a confiança e evoluir o casamento.

## API e WebSocket

O servidor local expõe:

| Método e rota | Descrição |
| --- | --- |
| `GET /` | Interface web local |
| `GET /api/health` | Versão, status e se o modelo de mãos carregou |
| `GET /api/tunings` | Lista de afinações |
| `GET /api/chords` | Catálogo de formas de acordes e afinações |
| `GET /api/demo?tuning=standard` | Progressão sintética já transposta |
| `POST /api/calibration/overlay` | Valida a calibração e devolve a grade do braço, pontos e matriz 3×3 |
| `POST /api/export/ascii` | Gera a tablatura ASCII a partir dos eventos |
| `WS /ws/stream` | Configuração, quadros JPEG e resultados por quadro |

Mensagens do WebSocket (cliente → servidor):

- `{"type":"configure","calibration":{...},"tuning":"standard"}` — define calibração e afinação, zera o estabilizador e responde `{"type":"configured","overlay":{...}}` ou `error`.
- Quadros binários JPEG — processados apenas depois de `configure`; cada um recebe uma mensagem `frame`.
- `{"type":"ping"}` — responde `pong`.

Resposta de um quadro (`frame`):

```json
{
  "type": "frame",
  "frame_id": 42,
  "ts_ms": 12345.6,
  "width": 960,
  "height": 720,
  "state": "forming",
  "hand": {"label": "Left", "score": 0.98, "in_neck": true, "landmarks": [[0.4, 0.5]]},
  "fingers": [
    {"finger": 1, "name": "Indicador", "string": 4, "string_number": 2, "fret": 1, "confidence": 0.91, "x": 0.52, "y": 0.33}
  ],
  "raw": {"id": "Am_open", "name": "Am", "full_name": "Lá menor", "frets": [null, 0, 2, 2, 1, 0], "barre": null, "confidence": 0.96, "cost": 0.71},
  "candidates": [{"id": "Am_open", "name": "Am", "full_name": "Lá menor", "confidence": 0.96}],
  "stable": {"id": "Am_open", "name": "Am", "full_name": "Lá menor", "frets": [null, 0, 2, 2, 1, 0], "barre": null, "confidence": 0.96, "epoch": 1, "held_ms": 180},
  "latency_ms": 41.2
}
```

`state` é `listening`, `off_neck`, `forming` ou `holding`. `stable.epoch` muda a cada nova aquisição de acorde (inclusive o mesmo acorde depois de soltar), e é o que dispara uma nova coluna na tablatura. A documentação interativa fica em <http://localhost:8765/docs>.

## Estrutura do projeto

```text
acordecam/
├── src/acordecam/
│   ├── app.py                 # FastAPI, rotas, WebSocket
│   ├── cli.py / __main__.py   # comando `acordecam`
│   ├── demo.py                # progressão sintética
│   ├── music/
│   │   ├── library.py         # 169 formas de acordes + validação
│   │   ├── matcher.py         # casamento geométrico e confiança
│   │   ├── namer.py           # afinações, transposição, nomes em português
│   │   ├── stabilizer.py      # filtro temporal por epochs
│   │   └── tabs.py            # tablatura ASCII
│   ├── vision/
│   │   ├── calibration.py     # homografia, geometria dos trastes, overlay
│   │   ├── fingers.py         # pontas dos dedos → corda/casa
│   │   ├── hand_tracker.py    # wrapper do MediaPipe Hand Landmarker
│   │   └── processor.py       # pipeline por quadro e seleção de mão
│   ├── assets/models/         # hand_landmarker.task + licença Apache-2.0
│   └── web/                   # index.html, styles.css, app.js, fontes, imagens
├── tests/                     # 123 testes (pytest)
├── docs/screenshots/          # capturas do app em execução
├── PRODUCT.md                 # verdade de produto
├── DESIGN.md                  # sistema visual "cancioneiro risografado"
├── pyproject.toml / requirements.txt
├── THIRD_PARTY_NOTICES.md / LICENSE
└── .github/workflows/ci.yml
```

## Testes

```bash
pip install --only-binary=:all: -e ".[dev]"
python -m pytest
```

A suíte tem **123 testes** cobrindo geometria da calibração, mapeamento de dedos, integridade do catálogo, autoverificação das 169 formas com observações sintéticas, reconhecimento com o braço normal, vertical, de cabeça para baixo e espelhado, cenários de ambiguidade, estabilização temporal, renderização ASCII, transposição, pipeline por quadro, API HTTP e WebSocket, além de um teste de fumaça que carrega o modelo real do MediaPipe. O CI roda em Python 3.10, 3.11 e 3.12 no Ubuntu.

## Desenvolvimento

- **Ajustar tempos de estabilização:** constantes em `src/acordecam/music/stabilizer.py` (`DEFAULT_HOLD_MS`, `DEFAULT_SWITCH_MS`, `DEFAULT_RELEASE_MS`).
- **Ajustar rigor geométrico:** constantes em `src/acordecam/music/matcher.py` (`FRET_TOLERANCE`, margens de corda, penalidades).
- **Adicionar acordes:** edite `src/acordecam/music/library.py`; os testes de consistência e de autoverificação dizem imediatamente se grupos e trastes estão coerentes.
- **Mudar a interface:** `src/acordecam/web/` é HTML, CSS e JavaScript sem build; recarregue a página para ver mudanças.
- **Modo demo:** `python -m acordecam --no-browser --port 8765` e abra a demonstração; útil para testar a interface e a exportação sem webcam.

## Roadmap

- Calibração automática do braço e detecção de capotraste.
- Verificação opcional por áudio (microfone) para desambiguar pestanas e cordas abafadas.
- Mais afinações (Drop D, DADGAD), viola caipira e ukulele.
- Exportação em MusicXML/PDF e reprodução da progressão em áudio sintetizado.
- Conjunto público de vídeos calibrados para avaliar e calibrar a confiança.

## Licença e créditos

Código sob licença [MIT](LICENSE). O modelo Hand Landmarker do MediaPipe é Apache-2.0; as fontes Bricolage Grotesque, Public Sans e DM Mono são SIL Open Font License 1.1. Os textos completos e origens estão em [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) e nas pastas de licenças em `src/acordecam/`.

Feito por [Juliana Dias](https://github.com/juuh42dias) como projeto de estudos e hobby musical.
