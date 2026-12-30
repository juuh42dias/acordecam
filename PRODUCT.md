# Produto — AcordeCam

<!-- impeccable:product-schema 1 -->

## Plataforma

web

## Stack

delegated: Python 3.10–3.12 (FastAPI + WebSocket) serve o app local e roda OpenCV + MediaPipe; o navegador captura a webcam e desenha a interface com HTML, CSS e JavaScript sem etapa de build. Escolhido para manter a câmera acessível, o pipeline de visão em Python e a interface local sem dependências de front-end.

## Pessoas usuárias

Violonistas e guitarristas iniciantes ou intermediários que praticam em casa e querem ver em tempo real qual acorde a mão está formando e transformar a sequência tocada em tablatura. Inferido do pedido: uma pessoa, um violão ou guitarra de seis cordas, notebook com webcam ou webcam externa apontada para o braço.

## Propósito do produto

Transformar a câmera do computador em um leitor de acordes para instrumentos de seis cordas. O app acompanha a mão que forma o acorde contra um braço calibrado, identifica o acorde, mostra o diagrama e o nome e escreve cada mudança estável na tablatura de seis linhas. Sucesso é calibrar uma vez, ver o acorde mudar conforme a mão muda e sair com uma tablatura legível para copiar ou baixar.

Projeto pessoal para fins de estudos e hobby musical, sem fins comerciais.

## Posicionamento

Ferramenta de prática local e camera-first: sem captador, sem microfone e sem envio de imagem para a nuvem. Lê a geometria dos dedos no braço e escreve tablatura, ao contrário de detectores de acorde que dependem só do áudio.

## Contexto de uso

A câmera olha o braço de cima para baixo, com a pestana e a 12ª casa visíveis para a calibração. A pessoa toca acordes abertos e pestanas nas 12 primeiras casas. O app roda em `localhost`, no navegador, e pede permissão de câmera. Fora do escopo desta primeira versão: transcrição de áudio, detecção de ritmo, instrumentos além de seis cordas, contas na nuvem e gravação de vídeo.

## Capacidades e restrições

- Vídeo ao vivo da webcam no navegador; os quadros são processados localmente pelo backend Python via WebSocket.
- Calibração do braço em quatro pontos: pestana e 12ª casa nas cordas 6ª e 1ª; calibração salva por câmera no navegador.
- Afinações: padrão (E A D G B E), meio tom abaixo (E♭ A♭ D♭ G♭ B♭ E♭) e um tom abaixo (D G C F A D).
- Rastreamento de mãos com MediaPipe Hand Landmarker; mapeamento das pontas dos dedos para corda e casa por homografia; casamento contra 169 formas de acordes com estabilização temporal.
- Acordes reconhecidos: maiores, menores, sétima, menores com sétima, sétima maior, sexta, suspensos (2 e 4) e nona adicionada, em posições abertas e pestanas nos moldes de Mi e Lá.
- Painel "Acorde agora" com carimbo, nome por extenso, confiança, diagrama e leitura dos dedos detectados.
- Tablatura de seis linhas com sequência de acordes, destaque do mais recente, exportação em ASCII (copiar/baixar `.txt`) e limpeza/desfazer.
- Modo demonstração com progressão sintética rotulada (Dó, Sol, Lá menor, Fá, Ré menor, Sol, Dó), sem câmera.
- A precisão depende de ângulo, luz e visibilidade das pontas dos dedos; o app mostra a confiança e orientações de calibração em vez de prometer reconhecimento perfeito.
- Nenhuma chamada de rede em tempo de execução; fontes, modelo do MediaPipe e interface são servidos localmente.

## Compromissos de marca

Nome: AcordeCam. Textos da interface em português brasileiro. Sem identidade visual preexistente; a direção visual está registrada em `DESIGN.md`.

## Evidências disponíveis

Não existem gravações reais de usuários, depoimentos, benchmarks ou marcas existentes. A progressão da demonstração é material sintético e está rotulada como tal. O modelo Hand Landmarker do MediaPipe é Apache-2.0 e está em `src/acordecam/assets/models/`; as fontes são OFL e estão em `src/acordecam/web/fonts/` com licenças.

## Princípios de produto

1. Mostrar o mecanismo primeiro: câmera, braço calibrado e acorde ao vivo no centro da tela, sem marketing ao redor.
2. Tornar a leitura legível: exibir dedos detectados, confiança e o que o app entendeu para que erros sejam diagnosticáveis.
3. A tablatura é a entrega: todo acorde reconhecido vira uma coluna limpa e exportável de seis cordas.
4. Local e privado por construção: os quadros da câmera não saem do computador.
5. Honestidade sobre limites: a câmera lê geometria, não som; o ritmo não é detectado e pestanas ambíguas são assumidas pela forma mais provável.

## Acessibilidade e inclusão

Controles alcançáveis por teclado com foco visível, contraste AA para texto e controles, rótulos ARIA em canvases e seletores, suporte a `prefers-reduced-motion`, handles de calibração operáveis por setas (Shift move mais rápido), avisos via região `aria-live` e layout utilizável em notebook, tablet e celular.
