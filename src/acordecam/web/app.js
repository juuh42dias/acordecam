/* AcordeCam — interface local: câmera, calibração, acorde ao vivo e tablatura. */
(() => {
  'use strict';

  // ------------------------------------------------------------------ utils

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const TAU = Math.PI * 2;
  const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');
  const STABILIZE_DELAY = 420;
  const TARGET_FRAME_MS = 90;
  const MAX_FRAME_WAIT_MS = 8000;
  const CAL_PREFIX = 'acordecam.calibration.v1:';
  const TUNING_KEY = 'acordecam.tuning.v1';

  const COLORS = {
    paper: '#f2e8d5',
    paperHi: '#fcf6e9',
    paperSheet: '#f7efdf',
    ink: '#17130f',
    inkSoft: '#584d40',
    pink: '#ff4f6e',
    pinkInk: '#b01c3c',
    teal: '#0a625b',
    tealDeep: '#074943',
    tealMuted: '#cfe2db',
    yellow: '#f7b733',
    cream: '#fcf6e9',
    wood: '#a36034',
  };
  const FINGER_COLORS = { 1: '#ff4f6e', 2: '#f7b733', 3: '#62cfc4', 4: '#fcf6e9' };
  const FINGER_NAMES = { 1: 'Indicador', 2: 'Médio', 3: 'Anelar', 4: 'Mínimo' };
  const HAND_CONNECTIONS = [
    [0, 1], [1, 2], [2, 3], [3, 4],
    [0, 5], [5, 6], [6, 7], [7, 8],
    [5, 9], [9, 10], [10, 11], [11, 12],
    [9, 13], [13, 14], [14, 15], [15, 16],
    [13, 17], [17, 18], [18, 19], [19, 20],
    [0, 17],
  ];

  const FALLBACK_TUNINGS = [
    { id: 'standard', label: 'Padrão (E A D G B E)', semitone_offset: 0, strings: ['E', 'A', 'D', 'G', 'B', 'E'], ascii_labels_high_to_low: ['e', 'B', 'G', 'D', 'A', 'E'] },
    { id: 'half_down', label: 'Meio tom abaixo (E♭ A♭ D♭ G♭ B♭ E♭)', semitone_offset: -1, strings: ['E♭', 'A♭', 'D♭', 'G♭', 'B♭', 'E♭'], ascii_labels_high_to_low: ['Eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb'] },
    { id: 'whole_down', label: 'Um tom abaixo (D G C F A D)', semitone_offset: -2, strings: ['D', 'G', 'C', 'F', 'A', 'D'], ascii_labels_high_to_low: ['D', 'A', 'F', 'C', 'G', 'D'] },
  ];

  const DEFAULT_CALIBRATION = {
    nut_low: [0.2, 0.72],
    nut_high: [0.21, 0.36],
    twelfth_low: [0.82, 0.69],
    twelfth_high: [0.8, 0.38],
  };
  const DEMO_CALIBRATION = {
    nut_low: [0.11, 0.75],
    nut_high: [0.14, 0.3],
    twelfth_low: [0.92, 0.69],
    twelfth_high: [0.87, 0.36],
  };
  const CALIBRATION_KEYS = ['nut_low', 'nut_high', 'twelfth_low', 'twelfth_high'];
  const CALIBRATION_CORNERS_HINT =
    'Arraste os quatro pontos <strong>A–D</strong> até os cantos do braço — <strong>pestana</strong> e <strong>12ª casa</strong>, nas cordas 6ª e 1ª — <strong>em qualquer ordem</strong>.';
  const CALIBRATION_REVIEW_HINT =
    'O app reconheceu o braço. Confira os rótulos na prévia: <strong>Pestana</strong>, <strong>12ª casa</strong>, <strong>6ª corda</strong> e <strong>1ª corda</strong>. Se algo estiver trocado, use os botões <strong>Inverter</strong>.';

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
  const round4 = (value) => Math.round(value * 10000) / 10000;
  const cloneCal = (cal) => {
    const copy = {};
    for (const key of CALIBRATION_KEYS) copy[key] = [cal[key][0], cal[key][1]];
    return copy;
  };
  const fretToT = (fret) => 2 * (1 - Math.pow(2, -fret / 12));

  function debounce(fn, wait) {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  }

  function fmtTuning(label) {
    return String(label || '').replace(' (', ' · ').replace(')', '');
  }

  function svgEl(tag, attrs = {}, text) {
    const node = document.createElementNS(SVG_NS, tag);
    for (const [key, value] of Object.entries(attrs)) {
      if (value !== undefined && value !== null) node.setAttribute(key, String(value));
    }
    if (text !== undefined) node.textContent = text;
    return node;
  }

  function htmlEl(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text !== undefined) node.textContent = text;
    return node;
  }

  async function fetchJSON(url, options) {
    const response = await fetch(url, options);
    if (!response.ok) {
      let message = `HTTP ${response.status}`;
      try {
        const data = await response.json();
        const detail = data && (data.detail || data.message);
        if (detail && typeof detail === 'object' && detail.message) message = detail.message;
        else if (typeof detail === 'string') message = detail;
        else if (data && typeof data.message === 'string') message = data.message;
      } catch (error) {
        /* resposta sem JSON */
      }
      const failure = new Error(message);
      failure.status = response.status;
      throw failure;
    }
    return response.json();
  }

  // --------------------------------------------------------------- elements

  const dom = {};
  function cacheDom() {
    const ids = [
      'tuning-select', 'camera-select', 'camera-select-wrap', 'help-open', 'help-dialog', 'help-close', 'help-done',
      'stage', 'camera', 'demo-canvas', 'overlay', 'stage-empty', 'btn-start-camera', 'btn-start-demo',
      'stage-loading', 'loading-text', 'loading-subtext', 'btn-skip-camera', 'stage-error', 'error-title', 'error-message', 'btn-retry-camera',
      'btn-error-demo', 'hud-live', 'hud-demo', 'hud-latency', 'hud-demo-step', 'calibration-layer', 'calib-hint',
      'finger-readout', 'btn-cancel-calibration', 'btn-confirm-calibration', 'btn-recalibrate', 'btn-stop-camera',
      'btn-exit-demo', 'stage-status', 'stage-status-text', 'chord-panel', 'conf-wrap', 'conf-value', 'conf-bar',
      'conf-bar-fill', 'chord-stamp', 'chord-ghost', 'chord-ink', 'chord-full', 'chord-hint', 'chord-diagram',
      'sense-status', 'sense-text', 'btn-undo', 'tab-demo-badge', 'btn-copy', 'btn-download', 'btn-clear',
      'tab-tuning', 'tab-count', 'tab-source', 'tab-sheet', 'tab-empty', 'tab-svg', 'tab-scroll-hint', 'toast', 'a11y-live',
      'mini-cam', 'mini-cam-chord', 'mini-cam-canvas', 'mini-cam-empty', 'mini-cam-toggle',
      'btn-back-corners', 'btn-flip-nut', 'btn-flip-strings', 'btn-apply-calibration',
    ];
    for (const id of ids) dom[id.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = document.getElementById(id);
    dom.video = dom.camera;
    dom.demoCanvas = dom.demoCanvas || document.getElementById('demo-canvas');
    dom.handles = $$('.calib-handle');
  }

  // ------------------------------------------------------------------ state

  const state = {
    mode: 'idle',
    sessionMode: null, // 'camera' | 'demo' | null (origem da sessão atual)
    tuningId: 'standard',
    tunings: [],
    health: { model_ready: true, model_error: null },
    ws: null,
    wsReady: false,
    wsConnectPromise: null,
    pendingConfigure: null,
    cameras: [],
    currentCameraId: null,
    stream: null,
    calibration: null,
    calibrationCorners: null,
    calibrationStage: 'corners',
    calibrationReview: null,
    calibrationPreviewOverlay: null,
    calibrationPreviewSeq: 0,
    previousLiveCalibration: null,
    calibratingFromLive: false,
    calibrationNeedsReconfigure: false,
    calibrationDrag: null,
    overlay: null,
    demoOverlay: null,
    demoOverlayPromise: null,
    live: {
      runId: 0,
      inFlight: false,
      paused: true,
      intervalId: null,
      timeoutTimer: null,
      lastResult: null,
      captureCanvas: null,
      captureCtx: null,
    },
    miniCam: {
      rafId: null,
      lastDraw: 0,
      collapsed: false,
    },
    demo: {
      runId: 0,
      active: false,
      completed: false,
      progression: [],
      index: 0,
      epochCounter: 0,
      epoch: 0,
      current: null,
      stable: false,
      slotStart: 0,
      holdMs: 2500,
      timers: [],
      rafId: null,
      overlayRafId: null,
      markerTips: [],
      overlayUntil: 0,
    },
    events: [],
    eventSeq: 0,
    lastAddedEpoch: null,
    activeStable: null,
    lastHoldKey: null,
    lastDiagramKey: null,
    animateTabId: null,
    toastTimer: null,
    announceTimer: null,
    resizeTimer: null,
    transientLoading: false,
  };

  function getTuning(id = state.tuningId) {
    return state.tunings.find((tuning) => tuning.id === id) || FALLBACK_TUNINGS.find((tuning) => tuning.id === id) || null;
  }

  function tuningList() {
    return state.tunings.length ? state.tunings : FALLBACK_TUNINGS;
  }

  // ---------------------------------------------------------- small UI bits

  function toast(message) {
    if (!dom.toast) return;
    dom.toast.textContent = message;
    dom.toast.classList.add('is-visible');
    clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => dom.toast.classList.remove('is-visible'), 3200);
  }

  function announce(message) {
    if (!dom.a11yLive) return;
    clearTimeout(state.announceTimer);
    dom.a11yLive.textContent = '';
    state.announceTimer = setTimeout(() => {
      dom.a11yLive.textContent = message;
    }, 40);
  }

  const LOADING_PERMISSION_SUB =
    'Escolha “Permitir” no aviso do navegador. A imagem é processada só neste computador.';

  function setLoadingText(text) {
    if (dom.loadingText) dom.loadingText.textContent = text;
  }

  function setLoadingCopy(title, sub) {
    if (dom.loadingText) dom.loadingText.textContent = title;
    if (dom.loadingSubtext) dom.loadingSubtext.textContent = sub || '';
  }

  function showTransientLoading(text, sub = 'Aguarde um instante.') {
    setLoadingCopy(text, sub);
    if (dom.btnSkipCamera) dom.btnSkipCamera.hidden = true;
    dom.stageLoading.hidden = false;
    state.transientLoading = true;
  }

  function hideTransientLoading() {
    state.transientLoading = false;
    dom.stageLoading.hidden = true;
  }

  function updateSessionChrome() {
    const tuning = getTuning();
    dom.tabTuning.textContent = tuning ? fmtTuning(tuning.label) : 'Padrão · E A D G B E';
    const fromDemo = state.sessionMode === 'demo';
    dom.tabDemoBadge.hidden = !fromDemo;
    dom.tabSource.textContent = fromDemo ? 'Demonstração sintética' : 'Câmera';
  }

  function applyTuningChrome() {
    const list = tuningList();
    dom.tuningSelect.replaceChildren(
      ...list.map((tuning) => {
        const option = document.createElement('option');
        option.value = tuning.id;
        option.textContent = tuning.label;
        return option;
      })
    );
    if (!list.some((tuning) => tuning.id === state.tuningId)) state.tuningId = list[0] ? list[0].id : 'standard';
    dom.tuningSelect.value = state.tuningId;
    updateSessionChrome();
  }

  function saveTuningPreference(id) {
    try {
      localStorage.setItem(TUNING_KEY, id);
    } catch (error) {
      /* armazenamento indisponível */
    }
  }

  function loadTuningPreference() {
    try {
      const saved = localStorage.getItem(TUNING_KEY);
      if (saved && FALLBACK_TUNINGS.some((tuning) => tuning.id === saved)) return saved;
    } catch (error) {
      /* armazenamento indisponível */
    }
    return 'standard';
  }

  // -------------------------------------------------------------- mode / UI

  const MODE_STATUS = {
    idle: ['idle', 'Câmera desligada'],
    requesting: ['requesting', 'Solicitando câmera…'],
    calibrating: ['calibrating', 'Calibrando'],
    live: ['live', 'Ao vivo'],
    demo: ['demo', 'Demonstração'],
    error: ['error', 'Câmera indisponível'],
  };

  function setMode(mode) {
    state.mode = mode;
    dom.stage.dataset.mode = mode;
    state.transientLoading = false;
    const isIdle = mode === 'idle';
    const isRequesting = mode === 'requesting';
    const isCalibrating = mode === 'calibrating';
    const isLive = mode === 'live';
    const isDemo = mode === 'demo';
    const isError = mode === 'error';

    dom.stageEmpty.hidden = !isIdle;
    dom.stageLoading.hidden = !isRequesting;
    dom.stageError.hidden = !isError;
    dom.calibrationLayer.hidden = !isCalibrating;
    dom.video.hidden = !(isCalibrating || isLive);
    dom.demoCanvas.hidden = !isDemo;
    dom.hudLive.hidden = !isLive;
    dom.hudLatency.hidden = !isLive;
    dom.hudDemo.hidden = !isDemo;
    dom.hudDemoStep.hidden = !isDemo;
    dom.overlay.hidden = !(isCalibrating || isLive || isDemo);

    dom.btnCancelCalibration.hidden = !isCalibrating;
    dom.btnConfirmCalibration.hidden = !isCalibrating;
    dom.btnRecalibrate.hidden = !isLive;
    dom.btnStopCamera.hidden = !isLive;
    dom.btnExitDemo.hidden = !isDemo;
    dom.btnBackCorners.hidden = true;
    dom.btnFlipNut.hidden = true;
    dom.btnFlipStrings.hidden = true;
    dom.btnApplyCalibration.hidden = true;

    const status = MODE_STATUS[mode] || MODE_STATUS.idle;
    dom.stageStatus.dataset.state = status[0];
    dom.stageStatusText.textContent = status[1];

    if (isIdle || isDemo || isError) dom.stage.style.aspectRatio = '';
    if (isDemo) setOverlaySize(1280, 800);
    if (isIdle || isError || isRequesting) clearOverlay();

    dom.tuningSelect.disabled = isRequesting;
    dom.cameraSelect.disabled = isRequesting || isDemo;

    if (dom.btnSkipCamera) dom.btnSkipCamera.hidden = true;
    dom.miniCam.hidden = !isLive;
    if (isLive) {
      resetMiniCamUI();
      startMiniCamLoop();
    } else {
      stopMiniCamLoop();
    }
    if (!isLive) stopLiveLoop();
  }

  function setStatusChip(stateName, text) {
    dom.stageStatus.dataset.state = stateName;
    dom.stageStatusText.textContent = text;
  }

  // ------------------------------------------------------ chord diagrams SVG

  function renderChordDiagram(chord) {
    const svg = dom.chordDiagram;
    while (svg.firstChild) svg.removeChild(svg.firstChild);
    const gridX0 = 34;
    const gridX1 = 124;
    const gridTop = 30;
    const fretGap = 21;
    const stringGap = (gridX1 - gridX0) / 5;
    const xOf = (index) => gridX0 + index * stringGap;

    if (!chord || !Array.isArray(chord.frets)) {
      svg.setAttribute('aria-label', 'Diagrama de acorde vazio');
      const group = svgEl('g', { opacity: '0.38', fill: 'none', stroke: COLORS.cream, 'stroke-width': '1.4', 'stroke-linecap': 'round' });
      for (let i = 0; i < 6; i += 1) {
        group.appendChild(svgEl('line', { x1: xOf(i), y1: gridTop, x2: xOf(i), y2: gridTop + fretGap * 5 }));
      }
      for (let row = 0; row <= 5; row += 1) {
        group.appendChild(svgEl('line', { x1: gridX0, y1: gridTop + row * fretGap, x2: gridX1, y2: gridTop + row * fretGap, 'stroke-width': row === 0 ? '3' : '1.4' }));
      }
      svg.appendChild(group);
      return;
    }

    const frets = chord.frets;
    const positive = frets.filter((fret) => typeof fret === 'number' && fret > 0);
    const maxFret = positive.length ? Math.max(...positive) : 1;
    const base = maxFret <= 5 ? 1 : maxFret - 4;
    svg.setAttribute('aria-label', `Diagrama do acorde ${chord.full_name || chord.name || ''} (${chord.name || ''})`);

    const grid = svgEl('g', { fill: 'none', stroke: COLORS.cream, 'stroke-linecap': 'round' });
    // Cordas: 6ª (esquerda) até 1ª (direita)
    for (let i = 0; i < 6; i += 1) {
      grid.appendChild(svgEl('line', { x1: xOf(i), y1: gridTop, x2: xOf(i), y2: gridTop + fretGap * 5, 'stroke-width': '1.35', opacity: '0.8' }));
    }
    for (let row = 0; row <= 5; row += 1) {
      const y = gridTop + row * fretGap;
      if (row === 0 && base === 1) {
        grid.appendChild(svgEl('line', { x1: gridX0 - 2, y1: y, x2: gridX1 + 2, y2: y, 'stroke-width': '4.6', 'stroke-linecap': 'butt' }));
      } else {
        grid.appendChild(svgEl('line', { x1: gridX0, y1: y, x2: gridX1, y2: y, 'stroke-width': '1.35', opacity: '0.62' }));
      }
    }
    svg.appendChild(grid);

    if (base > 1) {
      svg.appendChild(svgEl('text', {
        x: 4, y: gridTop + 16, fill: COLORS.tealMuted,
        'font-family': "'DM Mono', monospace", 'font-size': '8.5', 'letter-spacing': '0.04em',
      }, 'casa'));
      svg.appendChild(svgEl('text', {
        x: 4, y: gridTop + 30, fill: COLORS.cream,
        'font-family': "'DM Mono', monospace", 'font-size': '12.5', 'font-weight': '500',
      }, String(base)));
    }

    const bar = chord.barre && typeof chord.barre.fret === 'number' ? chord.barre : null;
    const rowCenter = (fret) => gridTop + (fret - base + 0.5) * fretGap;

    for (let string = 0; string < 6; string += 1) {
      const fret = frets[string];
      const x = xOf(string);
      if (fret === null || fret === undefined) {
        const y = gridTop - 11;
        const g = svgEl('g', { stroke: COLORS.yellow, 'stroke-width': '2', 'stroke-linecap': 'round' });
        g.appendChild(svgEl('line', { x1: x - 4.5, y1: y - 4.5, x2: x + 4.5, y2: y + 4.5 }));
        g.appendChild(svgEl('line', { x1: x + 4.5, y1: y - 4.5, x2: x - 4.5, y2: y + 4.5 }));
        svg.appendChild(g);
      } else if (fret === 0) {
        svg.appendChild(svgEl('circle', { cx: x, cy: gridTop - 11, r: 4, fill: 'none', stroke: COLORS.cream, 'stroke-width': '1.9' }));
      }
    }

    let barreDrawn = false;
    for (let string = 0; string < 6; string += 1) {
      const fret = frets[string];
      if (typeof fret !== 'number' || fret <= 0) continue;
      if (bar && fret === bar.fret && string >= bar.first && string <= bar.last) {
        if (!barreDrawn) {
          barreDrawn = true;
          const x1 = xOf(bar.first);
          const x2 = xOf(bar.last);
          const cy = rowCenter(bar.fret);
          svg.appendChild(svgEl('rect', {
            x: x1 - 7, y: cy - 7.5, width: x2 - x1 + 14, height: 15, rx: 7.5,
            fill: COLORS.pink, stroke: COLORS.cream, 'stroke-width': '2',
          }));
        }
        continue;
      }
      if (fret < base || fret > base + 4) continue;
      const cy = rowCenter(fret);
      svg.appendChild(svgEl('circle', { cx: xOf(string), cy, r: 7.7, fill: COLORS.pink, stroke: COLORS.cream, 'stroke-width': '2' }));
    }
  }

  // -------------------------------------------------------- chord panel UI

  function defaultIdlePanel(hint) {
    return {
      state: 'idle',
      chord: null,
      confidence: 0,
      fullName: 'Nenhum acorde ainda',
      hint: hint || 'Ligue a câmera ou veja a demonstração para começar.',
      senseState: 'idle',
      senseText: 'Câmera desligada',
    };
  }

  function initialLivePanel() {
    return {
      state: 'listening',
      chord: null,
      confidence: 0,
      fullName: 'Nenhum acorde ainda',
      hint: 'Aponte a mão esquerda para o braço e segure um acorde.',
      senseState: 'listening',
      senseText: 'Ouvindo o braço',
    };
  }

  function calibratingPanel() {
    const inReview = state.calibrationStage === 'review';
    return {
      state: 'idle',
      chord: null,
      confidence: 0,
      fullName: inReview ? 'Confira a orientação' : 'Calibrando o braço',
      hint: inReview
        ? 'Pestana, 12ª casa, 6ª e 1ª corda devem estar do lado certo. Inverta se precisar e toque em “Usar esta orientação”.'
        : 'Arraste os quatro cantos (A–D) até o braço, em qualquer ordem, e toque em “Reconhecer braço”.',
      senseState: 'idle',
      senseText: inReview ? 'Confirme a orientação do braço' : 'Calibração em andamento',
    };
  }

  function demoDonePanel(chord, epoch) {
    return {
      state: 'holding',
      chord,
      confidence: 0.97,
      epoch,
      fullName: chord.full_name,
      hint: 'Demonstração concluída. Saia para usar a sua câmera.',
      senseState: 'holding',
      senseText: 'Demonstração concluída',
    };
  }

  function replayStampAnimation() {
    dom.chordStamp.classList.remove('is-stamped');
    void dom.chordStamp.offsetWidth;
    dom.chordStamp.classList.add('is-stamped');
  }

  function renderChordPanel(display) {
    const panelState = display.state || 'idle';
    const chord = display.chord || null;
    const confidence = clamp(Number(display.confidence ?? (chord ? chord.confidence : 0)) || 0, 0, 1);
    const pct = chord ? Math.round(confidence * 100) : 0;

    dom.chordPanel.dataset.state = panelState;

    const label = chord && chord.name ? chord.name : '?';
    if (dom.chordInk.textContent !== label) {
      dom.chordInk.textContent = label;
      dom.chordGhost.textContent = label;
    }
    dom.chordStamp.dataset.empty = chord ? 'false' : 'true';
    dom.chordFull.textContent = chord ? (chord.full_name || display.fullName || '') : (display.fullName || 'Nenhum acorde ainda');
    dom.chordHint.textContent = display.hint || '';
    dom.confValue.textContent = chord ? `${pct}%` : '—';
    dom.confWrap.dataset.empty = chord ? 'false' : 'true';
    dom.confBarFill.style.width = `${pct}%`;
    dom.confBar.setAttribute('aria-valuenow', String(pct));

    const diagramKey = chord
      ? `${chord.id || chord.name || ''}|${JSON.stringify(chord.frets || null)}|${JSON.stringify(chord.barre || null)}`
      : 'none';
    if (diagramKey !== state.lastDiagramKey) {
      state.lastDiagramKey = diagramKey;
      renderChordDiagram(chord);
    }

    if (panelState === 'holding' && chord) {
      const holdKey = `${chord.id || chord.name || ''}:${display.epoch ?? ''}`;
      if (holdKey !== state.lastHoldKey) {
        state.lastHoldKey = holdKey;
        replayStampAnimation();
        announce(`Acorde reconhecido: ${chord.full_name || chord.name}.`);
      }
    }

    dom.senseStatus.dataset.state = display.senseState || 'idle';
    dom.senseText.textContent = display.senseText || 'Câmera desligada';
  }

  function renderFingerReadoutMessage(message) {
    dom.fingerReadout.replaceChildren(htmlEl('span', 'finger-readout__empty', message));
  }

  function renderFingerChips(fingers) {
    if (!fingers || !fingers.length) {
      renderFingerReadoutMessage('Os dedos reconhecidos no braço aparecem aqui.');
      return;
    }
    const fragment = document.createDocumentFragment();
    for (const finger of fingers) {
      const chip = htmlEl('span', 'finger-chip');
      chip.dataset.finger = String(finger.finger);
      const num = htmlEl('span', 'finger-chip__num', String(finger.finger));
      const name = htmlEl('b', '', finger.name || FINGER_NAMES[finger.finger] || `Dedo ${finger.finger}`);
      const meta = htmlEl('span', '', `${finger.string_number}ª corda · casa ${finger.fret}`);
      chip.append(num, name, meta);
      fragment.appendChild(chip);
    }
    dom.fingerReadout.replaceChildren(fragment);
  }

  function renderFingerReadoutFromFrame(result) {
    if (result.fingers && result.fingers.length) {
      renderFingerChips(result.fingers);
      return;
    }
    if (result.hand && result.state === 'off_neck') {
      renderFingerReadoutMessage('Mão detectada fora do braço calibrado. Reaproxime ou recalibre os quatro pontos.');
    } else if (result.state === 'listening' || !result.hand) {
      renderFingerReadoutMessage('Nenhuma mão no braço. Posicione a mão esquerda sobre as cordas.');
    } else {
      renderFingerReadoutMessage('Aponte os dedos para as cordas dentro do braço calibrado.');
    }
  }

  function panelFromFrame(result) {
    if (result.stable) {
      const recorded = hasCurrentEvent('camera', state.live.runId, result.stable.epoch);
      return {
        state: 'holding',
        chord: result.stable,
        confidence: result.stable.confidence,
        epoch: result.stable.epoch,
        fullName: result.stable.full_name,
        hint: recorded ? 'Acorde firme. Já está na tablatura.' : 'Acorde firme. Segure um novo acorde para gravar.',
        senseState: 'holding',
        senseText: 'Acorde firme · segurando',
      };
    }
    const raw = result.raw;
    if (result.state === 'forming' && raw && raw.confidence >= 0.35) {
      return {
        state: 'forming',
        chord: raw,
        confidence: raw.confidence,
        epoch: null,
        fullName: raw.full_name,
        hint: 'Segure a posição por um instante para registrar.',
        senseState: 'forming',
        senseText: 'Lendo a mão…',
      };
    }
    if (result.hand) {
      return {
        state: 'uncertain',
        chord: null,
        confidence: 0,
        fullName: 'Quase lá',
        hint: 'Dedos detectados, mas o acorde ainda não ficou claro. Encoste os dedos junto ao traste.',
        senseState: 'forming',
        senseText: 'Lendo a mão…',
      };
    }
    return {
      state: 'listening',
      chord: null,
      confidence: 0,
      fullName: 'Nenhum acorde ainda',
      hint: 'Posicione a mão esquerda sobre o braço calibrado.',
      senseState: 'listening',
      senseText: 'Ouvindo o braço',
    };
  }

  // ------------------------------------------------------------- tab events

  function hasCurrentEvent(mode, runId, epoch) {
    return state.events.some((event) => event.mode === mode && event.runId === runId && event.epoch === epoch);
  }

  function currentHeldEpoch() {
    if (state.mode === 'live' && state.activeStable) return state.activeStable.epoch;
    if (state.mode === 'demo' && state.demo.active && state.demo.current) return state.demo.epoch;
    return null;
  }

  function refreshHeldHint() {
    if (state.mode === 'live' && state.activeStable) {
      const recorded = hasCurrentEvent('camera', state.live.runId, state.activeStable.epoch);
      dom.chordHint.textContent = recorded
        ? 'Acorde firme. Já está na tablatura.'
        : 'Acorde firme. Segure um novo acorde para gravar.';
    } else if (state.mode === 'demo' && state.demo.active && state.demo.current && state.demo.stable) {
      const recorded = hasCurrentEvent('demo', state.demo.runId, state.demo.epoch);
      dom.chordHint.textContent = recorded
        ? 'Acorde firme. Já está na tablatura.'
        : 'Segure um novo acorde para gravar.';
    }
  }

  function addTabEvent(event) {
    const item = {
      id: ++state.eventSeq,
      mode: event.mode,
      runId: event.mode === 'demo' ? state.demo.runId : state.live.runId,
      epoch: event.epoch,
      shapeId: event.shapeId,
      name: event.name,
      fullName: event.fullName || event.name,
      frets: Array.isArray(event.frets) ? event.frets.slice() : [null, null, null, null, null, null],
      barre: event.barre || null,
      confidence: event.confidence ?? 0,
    };
    state.events.push(item);
    state.animateTabId = item.id;
    renderTab({ scrollToBottom: true });
    announce(`${item.fullName} adicionado à tablatura.`);
  }

  function tabEventsForExport() {
    return state.events.map((event) => ({ name: event.name, frets: event.frets }));
  }

  function tabActionsState() {
    const has = state.events.length > 0;
    dom.btnCopy.disabled = !has;
    dom.btnDownload.disabled = !has;
    dom.btnClear.disabled = !has;
    dom.btnUndo.disabled = !has;
  }

  function renderTab(options = {}) {
    const { scrollToBottom = false, preserveScroll = false } = options;
    const hasEvents = state.events.length > 0;
    const count = state.events.length;
    dom.tabCount.textContent = `${count} ${count === 1 ? 'acorde' : 'acordes'}`;
    tabActionsState();
    dom.tabEmpty.hidden = hasEvents;
    dom.tabSvg.toggleAttribute('hidden', !hasEvents);

    if (!hasEvents) {
      dom.tabSvg.replaceChildren();
      dom.tabSvg.setAttribute('aria-label', 'Tablatura da sessão vazia');
      state.animateTabId = null;
      if (!preserveScroll) dom.tabSheet.scrollTop = 0;
      updateScrollHint();
      return;
    }

    const svg = dom.tabSvg;
    const scrollBefore = dom.tabSheet.scrollTop;
    const innerWidth = Math.max(280, Math.floor(dom.tabSheet.clientWidth - 24));
    const cols = 4;
    const gutter = innerWidth < 340 ? 24 : 28;
    const rightPad = 5;
    const colWidth = (innerWidth - gutter - rightPad) / cols;
    const systemHeight = 136;
    const systems = [];
    for (let i = 0; i < state.events.length; i += cols) systems.push(state.events.slice(i, i + cols));
    const height = 10 + systems.length * systemHeight + 16;
    const labels = getTuning() && getTuning().ascii_labels_high_to_low
      ? getTuning().ascii_labels_high_to_low
      : ['e', 'B', 'G', 'D', 'A', 'E'];

    svg.setAttribute('viewBox', `0 0 ${innerWidth} ${height}`);
    svg.setAttribute('width', String(innerWidth));
    svg.setAttribute('height', String(height));
    svg.setAttribute('aria-label', `Tablatura com ${count} ${count === 1 ? 'acorde' : 'acordes'}: ${state.events.map((event) => event.fullName).join(', ')}.`);

    const children = [];
    const newest = state.events[state.events.length - 1];
    const fontDisplay = "'Bricolage Grotesque', 'Public Sans', sans-serif";
    const fontMono = "'DM Mono', ui-monospace, monospace";

    systems.forEach((chunk, systemIndex) => {
      const y0 = 10 + systemIndex * systemHeight;
      const lineTop = y0 + 25;
      const spacing = 18;
      const lineBottom = lineTop + spacing * 5;
      const contentRight = gutter + colWidth * chunk.length;

      // Linhas das cordas
      for (let lineIndex = 0; lineIndex < 6; lineIndex += 1) {
        const y = lineTop + lineIndex * spacing;
        children.push(svgEl('line', {
          x1: gutter, y1: y, x2: contentRight, y2: y, stroke: COLORS.ink, 'stroke-width': '1.25', opacity: '0.9',
        }));
      }

      // Rótulos das cordas
      labels.forEach((labelText, lineIndex) => {
        children.push(svgEl('text', {
          x: gutter - 7, y: lineTop + lineIndex * spacing + 4, 'text-anchor': 'end',
          fill: COLORS.inkSoft, 'font-family': fontMono, 'font-size': '11', 'font-weight': '500',
        }, labelText));
      });

      // Barras de compasso (a última do sistema é dupla)
      for (let boundary = 0; boundary <= chunk.length; boundary += 1) {
        const x = gutter + boundary * colWidth;
        const isFinal = boundary === chunk.length;
        children.push(svgEl('line', {
          x1: x, y1: lineTop - 7, x2: x, y2: lineBottom + 7, stroke: COLORS.ink,
          'stroke-width': isFinal ? '1.8' : '1.5', 'stroke-linecap': 'square',
        }));
        if (isFinal) {
          children.push(svgEl('line', {
            x1: x + 3.4, y1: lineTop - 7, x2: x + 3.4, y2: lineBottom + 7, stroke: COLORS.ink,
            'stroke-width': '1.8', 'stroke-linecap': 'square',
          }));
        }
      }

      // Conteúdo de cada coluna (animado apenas na coluna recém-adicionada)
      chunk.forEach((event, colIndex) => {
        const center = gutter + colWidth * (colIndex + 0.5);
        const isNewest = event === newest;
        const isAnimated = state.animateTabId === event.id;
        const group = svgEl('g', { class: `tab-col is-visible${isAnimated ? ' is-new' : ''}` });

        if (isNewest) {
          const highlightWidth = Math.min(colWidth - 10, Math.max(42, String(event.name).length * 9.4 + 18));
          group.appendChild(svgEl('rect', {
            x: center - highlightWidth / 2, y: y0 + 1, width: highlightWidth, height: 20, rx: 3.5,
            fill: COLORS.yellow, opacity: '0.92',
          }));
        }
        group.appendChild(svgEl('text', {
          x: center, y: y0 + 16, 'text-anchor': 'middle', fill: COLORS.ink,
          'font-family': fontDisplay, 'font-size': '15.5', 'font-weight': '700', 'letter-spacing': '-0.2',
        }, event.name));

        for (let lineIndex = 0; lineIndex < 6; lineIndex += 1) {
          const stringIndex = 5 - lineIndex;
          const fret = event.frets[stringIndex];
          const token = fret === null || fret === undefined ? 'x' : String(fret);
          const y = lineTop + lineIndex * spacing;
          const boxW = token.length > 1 ? 22 : 17;
          group.appendChild(svgEl('rect', {
            x: center - boxW / 2, y: y - 8.5, width: boxW, height: 17, rx: 2.5, fill: COLORS.paperSheet,
          }));
          group.appendChild(svgEl('text', {
            x: center, y: y + 5.4, 'text-anchor': 'middle',
            fill: token === 'x' ? COLORS.pinkInk : COLORS.ink,
            'font-family': fontMono, 'font-size': '15.5', 'font-weight': '500',
          }, token));
        }
        children.push(group);
      });
    });

    const provenance = state.sessionMode === 'demo' ? 'ACORDECAM · DEMONSTRAÇÃO SINTÉTICA' : 'ACORDECAM · SESSÃO AO VIVO';
    children.push(svgEl('text', {
      x: innerWidth - rightPad, y: height - 3, 'text-anchor': 'end', fill: COLORS.inkSoft, opacity: '0.72',
      'font-family': fontMono, 'font-size': '8.5', 'letter-spacing': '0.7',
    }, provenance));

    svg.replaceChildren(...children);
    state.animateTabId = null;

    if (scrollToBottom) {
      requestAnimationFrame(() => {
        dom.tabSheet.scrollTo({ top: dom.tabSheet.scrollHeight, behavior: REDUCED_MOTION.matches ? 'auto' : 'smooth' });
        setTimeout(updateScrollHint, 60);
        setTimeout(updateScrollHint, 380);
      });
    } else if (preserveScroll) {
      dom.tabSheet.scrollTop = Math.min(scrollBefore, Math.max(0, dom.tabSheet.scrollHeight - dom.tabSheet.clientHeight));
      updateScrollHint();
    } else {
      updateScrollHint();
    }
  }

  function updateScrollHint() {
    const sheet = dom.tabSheet;
    const overflow = sheet.scrollHeight > sheet.clientHeight + 3;
    const nearBottom = sheet.scrollTop + sheet.clientHeight >= sheet.scrollHeight - 12;
    dom.tabScrollHint.hidden = !(overflow && !nearBottom);
  }

  function updateUndoAfterChange() {
    tabActionsState();
    refreshHeldHint();
  }

  function clearSessionByUser() {
    const held = currentHeldEpoch();
    state.events = [];
    state.animateTabId = null;
    state.lastAddedEpoch = held;
    if (state.mode === 'idle' || state.mode === 'error') state.sessionMode = null;
    renderTab();
    updateSessionChrome();
    updateUndoAfterChange();
    toast('Sessão limpa.');
    announce('Sessão de tablatura limpa.');
  }

  function undoLastEvent() {
    if (!state.events.length) return;
    state.events.pop();
    state.animateTabId = null;
    renderTab();
    updateSessionChrome();
    updateUndoAfterChange();
    toast('Último acorde removido.');
    announce('Último acorde removido da tablatura.');
  }

  // -------------------------------------------------------- export actions

  async function fetchAscii() {
    const response = await fetch('/api/export/ascii', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ events: tabEventsForExport(), tuning: state.tuningId, per_system: 4 }),
    });
    if (!response.ok) {
      let message = 'Não foi possível gerar a tablatura.';
      try {
        const data = await response.json();
        if (data && data.detail && data.detail.message) message = data.detail.message;
      } catch (error) {
        /* sem JSON */
      }
      throw new Error(message);
    }
    return response.text();
  }

  async function copyAscii() {
    if (!state.events.length) return;
    try {
      const text = await fetchAscii();
      if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
        await navigator.clipboard.writeText(text);
      } else {
        const area = document.createElement('textarea');
        area.value = text;
        area.setAttribute('readonly', '');
        area.style.position = 'fixed';
        area.style.opacity = '0';
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand('copy');
        area.remove();
        if (!ok) throw new Error('O navegador bloqueou a cópia.');
      }
      toast('Tablatura copiada em ASCII.');
      announce('Tablatura copiada em ASCII.');
    } catch (error) {
      toast(`Não foi possível copiar: ${error.message || 'tente baixar o arquivo .txt'}.`);
    }
  }

  async function downloadAscii() {
    if (!state.events.length) return;
    try {
      const text = await fetchAscii();
      const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'acordecam-tablatura.txt';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1200);
      toast('Tablatura baixada em acordecam-tablatura.txt.');
    } catch (error) {
      toast(`Não foi possível baixar: ${error.message || 'erro inesperado'}.`);
    }
  }

  // --------------------------------------------------- calibration storage

  function deviceStorageKey() {
    return `${CAL_PREFIX}${state.currentCameraId || 'default'}`;
  }

  function validCalibrationShape(cal) {
    if (!cal || typeof cal !== 'object') return false;
    for (const key of CALIBRATION_KEYS) {
      const point = cal[key];
      if (!Array.isArray(point) || point.length !== 2 || !point.every((value) => Number.isFinite(value))) return false;
    }
    return true;
  }

  function loadSavedCalibration() {
    try {
      const raw = localStorage.getItem(deviceStorageKey());
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      return validCalibrationShape(parsed) ? cloneCal(parsed) : null;
    } catch (error) {
      return null;
    }
  }

  function saveCalibration(cal) {
    try {
      localStorage.setItem(deviceStorageKey(), JSON.stringify(cal));
    } catch (error) {
      /* armazenamento indisponível */
    }
  }

  // --------------------------------------------------------- overlay canvas

  function setOverlaySize(width, height) {
    if (dom.overlay.width !== width) dom.overlay.width = width;
    if (dom.overlay.height !== height) dom.overlay.height = height;
  }

  function overlayContext() {
    return dom.overlay.getContext('2d');
  }

  function clearOverlay() {
    const ctx = overlayContext();
    ctx.clearRect(0, 0, dom.overlay.width, dom.overlay.height);
  }

  function applyMatrix(matrix, x, y) {
    const w = matrix[2][0] * x + matrix[2][1] * y + matrix[2][2];
    return [
      (matrix[0][0] * x + matrix[0][1] * y + matrix[0][2]) / w,
      (matrix[1][0] * x + matrix[1][1] * y + matrix[1][2]) / w,
    ];
  }

  function drawGrid(ctx, width, height, overlay, options = {}) {
    const { alpha = 1, labels = true, scale: scaleOption } = options;
    const scale = scaleOption || Math.max(width, height) / 1280;
    const toPx = (point) => [point[0] * width, point[1] * height];

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
    ctx.shadowBlur = 4 * scale;
    ctx.shadowOffsetY = 1 * scale;

    const stringWidths = [3.2, 2.7, 2.2, 1.8, 1.4, 1.2];
    overlay.strings.forEach((string, index) => {
      const [x1, y1] = toPx(string.points[0]);
      const [x2, y2] = toPx(string.points[1]);
      ctx.strokeStyle = `rgba(252, 246, 233, ${0.63 * alpha})`;
      ctx.lineWidth = stringWidths[index] * scale;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    });

    overlay.frets.forEach((fret) => {
      const [x1, y1] = toPx(fret.points[0]);
      const [x2, y2] = toPx(fret.points[1]);
      const isTwelfth = fret.fret === 12;
      ctx.strokeStyle = `rgba(247, 183, 51, ${(isTwelfth ? 0.96 : 0.8) * alpha})`;
      ctx.lineWidth = (isTwelfth ? 2.7 : 1.7) * scale;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    });

    const [nx1, ny1] = toPx(overlay.strings[0].points[0]);
    const [nx2, ny2] = toPx(overlay.strings[5].points[0]);
    ctx.strokeStyle = `rgba(23, 19, 15, ${0.8 * alpha})`;
    ctx.lineWidth = 7 * scale;
    ctx.beginPath();
    ctx.moveTo(nx1, ny1);
    ctx.lineTo(nx2, ny2);
    ctx.stroke();
    ctx.strokeStyle = `rgba(252, 246, 233, ${0.96 * alpha})`;
    ctx.lineWidth = 3.8 * scale;
    ctx.beginPath();
    ctx.moveTo(nx1, ny1);
    ctx.lineTo(nx2, ny2);
    ctx.stroke();
    ctx.restore();

    overlay.dots.forEach((dot) => {
      const [x, y] = toPx(dot.xy);
      ctx.save();
      ctx.fillStyle = `rgba(255, 79, 110, ${0.75 * alpha})`;
      ctx.strokeStyle = 'rgba(23, 19, 15, 0.55)';
      ctx.lineWidth = 1.4 * scale;
      ctx.beginPath();
      ctx.arc(x, y, 3.7 * scale, 0, TAU);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    });

    if (labels) {
      ctx.save();
      ctx.font = `500 ${Math.max(11, Math.round(14 * scale))}px "DM Mono", ui-monospace, monospace`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = `rgba(252, 246, 233, ${0.86 * alpha})`;
      ctx.shadowColor = 'rgba(0, 0, 0, 0.85)';
      ctx.shadowBlur = 4 * scale;
      overlay.frets.forEach((fret) => {
        const [x, y] = toPx(fret.label);
        if (x >= 4 && x <= width - 14) ctx.fillText(String(fret.fret), x, y);
      });
      ctx.restore();
    }
  }

  function drawFingerMarker(ctx, width, height, xNorm, yNorm, finger, pop = 1, options = {}) {
    const { scale: scaleOption, size = 1 } = options;
    const scale = scaleOption || Math.max(width, height) / 1280;
    const base = Math.max(15, Math.min(width, height) * 0.031) * size;
    const radius = base * Math.max(0.05, pop);
    const x = xNorm * width;
    const y = yNorm * height;
    const color = FINGER_COLORS[finger] || COLORS.cream;

    ctx.save();
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 8 * scale;
    ctx.shadowOffsetY = 3 * scale;
    ctx.beginPath();
    ctx.arc(x, y, radius, 0, TAU);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 3 * scale;
    ctx.strokeStyle = COLORS.ink;
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(x, y, radius + 2.6 * scale, 0, TAU);
    ctx.lineWidth = 1.3 * scale;
    ctx.strokeStyle = 'rgba(252, 246, 233, 0.7)';
    ctx.stroke();
    ctx.fillStyle = COLORS.ink;
    ctx.font = `500 ${Math.round(radius * 1.05)}px "DM Mono", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(finger), x, y + radius * 0.06);
    ctx.restore();
  }

  function drawHandSkeleton(ctx, width, height, landmarks, scaleOption) {
    if (!Array.isArray(landmarks) || landmarks.length < 21) return;
    const scale = scaleOption || Math.max(width, height) / 1280;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = 'rgba(252, 246, 233, 0.34)';
    ctx.lineWidth = 2.1 * scale;
    ctx.shadowColor = 'rgba(0, 0, 0, 0.45)';
    ctx.shadowBlur = 3 * scale;
    for (const [a, b] of HAND_CONNECTIONS) {
      const pa = landmarks[a];
      const pb = landmarks[b];
      if (!pa || !pb) continue;
      ctx.beginPath();
      ctx.moveTo(pa[0] * width, pa[1] * height);
      ctx.lineTo(pb[0] * width, pb[1] * height);
      ctx.stroke();
    }
    ctx.shadowColor = 'transparent';
    ctx.fillStyle = 'rgba(252, 246, 233, 0.58)';
    landmarks.forEach((point) => {
      ctx.beginPath();
      ctx.arc(point[0] * width, point[1] * height, 2.3 * scale, 0, TAU);
      ctx.fill();
    });
    ctx.restore();
  }

  function drawLiveOverlay(result) {
    const canvas = dom.overlay;
    const ctx = overlayContext();
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    if (!state.overlay || !state.overlay.matrix) return;
    drawGrid(ctx, width, height, state.overlay, { alpha: 0.96, labels: true });
    if (result && result.hand) drawHandSkeleton(ctx, width, height, result.hand.landmarks);
    if (result && Array.isArray(result.fingers)) {
      result.fingers.forEach((finger) => {
        drawFingerMarker(ctx, width, height, finger.x, finger.y, finger.finger, 1);
      });
    }
  }

  // --------------------------------------------------------- mini câmera

  function updateMiniCamGeometry(vw, vh) {
    const width = 480;
    const height = Math.max(2, Math.round((width * vh) / vw / 2) * 2);
    if (dom.miniCamCanvas.width !== width) dom.miniCamCanvas.width = width;
    if (dom.miniCamCanvas.height !== height) dom.miniCamCanvas.height = height;
  }

  function resetMiniCamUI() {
    dom.miniCamChord.hidden = true;
    dom.miniCamChord.textContent = '';
    dom.miniCamChord.dataset.provisional = 'false';
    dom.miniCamEmpty.hidden = false;
    dom.miniCamEmpty.textContent = 'Aponte a mão para o braço';
    dom.miniCamCanvas.setAttribute('aria-label', 'Prévia da câmera; aguardando a primeira leitura.');
  }

  function updateMiniCamUI(result) {
    const chord = result.stable || (result.raw && result.raw.confidence >= 0.35 ? result.raw : null);
    if (chord && chord.name) {
      dom.miniCamChord.hidden = false;
      dom.miniCamChord.textContent = chord.name;
      dom.miniCamChord.dataset.provisional = result.stable ? 'false' : 'true';
    } else {
      dom.miniCamChord.hidden = true;
      dom.miniCamChord.textContent = '';
      dom.miniCamChord.dataset.provisional = 'false';
    }
    const fingers = Array.isArray(result.fingers) ? result.fingers : [];
    if (fingers.length) {
      dom.miniCamEmpty.hidden = true;
    } else if (result.hand) {
      dom.miniCamEmpty.hidden = false;
      dom.miniCamEmpty.textContent = 'Mão fora do braço';
    } else {
      dom.miniCamEmpty.hidden = false;
      dom.miniCamEmpty.textContent = 'Aponte a mão para o braço';
    }
    dom.miniCamCanvas.setAttribute(
      'aria-label',
      fingers.length
        ? `Prévia da câmera: ${fingers.length} ${fingers.length === 1 ? 'dedo detectado' : 'dedos detectados'} no braço${chord ? `; acorde ${chord.full_name || chord.name}` : ''}.`
        : 'Prévia da câmera sem dedos dentro do braço calibrado.'
    );
  }

  function drawMiniCam() {
    const canvas = dom.miniCamCanvas;
    const ctx = canvas.getContext('2d');
    const width = canvas.width;
    const height = canvas.height;
    const result = state.live.lastResult;
    ctx.fillStyle = '#14110e';
    ctx.fillRect(0, 0, width, height);
    if (dom.video.readyState >= 2 && dom.video.videoWidth) {
      try {
        ctx.drawImage(dom.video, 0, 0, width, height);
      } catch (error) {
        return;
      }
    }
    if (!state.overlay) return;
    drawGrid(ctx, width, height, state.overlay, { alpha: 0.9, labels: false, scale: 0.82 });
    if (!result) return;
    if (result.hand) drawHandSkeleton(ctx, width, height, result.hand.landmarks, 0.95);
    if (Array.isArray(result.fingers)) {
      result.fingers.forEach((finger) => {
        drawFingerMarker(ctx, width, height, finger.x, finger.y, finger.finger, 1, { scale: 0.8, size: 1.45 });
      });
    }
  }

  function startMiniCamLoop() {
    if (state.miniCam.rafId !== null || state.miniCam.collapsed) return;
    if (state.mode !== 'live') return;
    const step = (now) => {
      state.miniCam.rafId = null;
      if (state.mode !== 'live' || state.miniCam.collapsed) return;
      if (now - state.miniCam.lastDraw >= 33) {
        state.miniCam.lastDraw = now;
        drawMiniCam();
      }
      state.miniCam.rafId = requestAnimationFrame(step);
    };
    drawMiniCam();
    state.miniCam.rafId = requestAnimationFrame(step);
  }

  function stopMiniCamLoop() {
    if (state.miniCam.rafId !== null) {
      cancelAnimationFrame(state.miniCam.rafId);
      state.miniCam.rafId = null;
    }
  }

  function toggleMiniCam() {
    const collapsed = dom.miniCam.classList.toggle('is-collapsed');
    state.miniCam.collapsed = collapsed;
    dom.miniCamToggle.setAttribute('aria-expanded', String(!collapsed));
    const label = collapsed ? 'Expandir câmera' : 'Minimizar câmera';
    dom.miniCamToggle.setAttribute('aria-label', label);
    dom.miniCamToggle.title = label;
    if (collapsed) {
      stopMiniCamLoop();
    } else {
      startMiniCamLoop();
    }
  }

  // ----------------------------------------------------------- demo drawing

  function easeOutBack(value) {
    const c1 = 1.70158;
    const c3 = c1 + 1;
    const t = clamp(value, 0, 1);
    return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
  }

  function drawStaticDemoScene(overlay) {
    const canvas = dom.demoCanvas;
    const width = canvas.width;
    const height = canvas.height;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#1b1611';
    ctx.fillRect(0, 0, width, height);

    // Trama de pontos (meio-tom) ao fundo
    ctx.fillStyle = 'rgba(252, 246, 233, 0.075)';
    for (let y = 14; y < height; y += 22) {
      const offset = Math.round(y / 22) % 2 ? 11 : 22;
      for (let x = offset; x < width; x += 22) {
        ctx.beginPath();
        ctx.arc(x, y, 1.45, 0, TAU);
        ctx.fill();
      }
    }

    // Corpo do violão aparecendo à direita
    const bodyX = width * 1.045;
    const bodyY = height * 0.6;
    ctx.save();
    ctx.fillStyle = '#5e321d';
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.ellipse(bodyX, bodyY, 300, 255, -0.06, 0, TAU);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(252, 246, 233, 0.22)';
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.ellipse(bodyX, bodyY, 236, 198, -0.06, 0, TAU);
    ctx.stroke();
    ctx.fillStyle = '#120d09';
    ctx.beginPath();
    ctx.ellipse(bodyX - 30, bodyY - 4, 96, 88, -0.06, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = 'rgba(252, 246, 233, 0.45)';
    ctx.lineWidth = 6;
    ctx.stroke();
    ctx.strokeStyle = 'rgba(255, 79, 110, 0.65)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(bodyX - 30, bodyY - 4, 108, 100, -0.06, 0, TAU);
    ctx.stroke();
    ctx.restore();

    const bounds = overlay.bounds.map((point) => [point[0] * width, point[1] * height]);

    // Sombra do braço
    ctx.save();
    ctx.translate(10, 16);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.38)';
    ctx.beginPath();
    bounds.forEach((point, index) => (index ? ctx.lineTo(point[0], point[1]) : ctx.moveTo(point[0], point[1])));
    ctx.closePath();
    ctx.fill();
    ctx.restore();

    // Madeira do braço
    ctx.save();
    ctx.beginPath();
    bounds.forEach((point, index) => (index ? ctx.lineTo(point[0], point[1]) : ctx.moveTo(point[0], point[1])));
    ctx.closePath();
    ctx.fillStyle = COLORS.wood;
    ctx.fill();
    ctx.strokeStyle = COLORS.ink;
    ctx.lineWidth = 7;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Veios da madeira
    ctx.lineCap = 'round';
    const grainUs = [0.2, 0.42, 0.58, 0.76, 0.9];
    grainUs.forEach((u, index) => {
      const start = applyMatrix(overlay.matrix, u, -0.035 + index * 0.006);
      const end = applyMatrix(overlay.matrix, u, 1.14 - index * 0.008);
      ctx.strokeStyle = index % 2 ? 'rgba(23, 19, 15, 0.18)' : 'rgba(252, 246, 233, 0.11)';
      ctx.lineWidth = index % 2 ? 2.6 : 3.4;
      ctx.beginPath();
      ctx.moveTo(start[0] * width, start[1] * height);
      ctx.lineTo(end[0] * width, end[1] * height);
      ctx.stroke();
    });

    // Realce superior e sombra inferior para dar volume
    const topStart = applyMatrix(overlay.matrix, 5, -0.03);
    const topEnd = applyMatrix(overlay.matrix, 5, 1.13);
    ctx.strokeStyle = 'rgba(252, 246, 233, 0.2)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(topStart[0] * width, topStart[1] * height);
    ctx.lineTo(topEnd[0] * width, topEnd[1] * height);
    ctx.stroke();
    const lowStart = applyMatrix(overlay.matrix, 0.04, -0.03);
    const lowEnd = applyMatrix(overlay.matrix, 0.04, 1.13);
    ctx.strokeStyle = 'rgba(23, 19, 15, 0.28)';
    ctx.lineWidth = 16;
    ctx.beginPath();
    ctx.moveTo(lowStart[0] * width, lowStart[1] * height);
    ctx.lineTo(lowEnd[0] * width, lowEnd[1] * height);
    ctx.stroke();
    ctx.restore();
  }

  function demoTipsForChord(item, overlay) {
    const tips = [];
    const used = new Set();
    const groups = Array.isArray(item.groups) ? item.groups : [];
    let nextFinger = 1;
    const takeFinger = (preferred) => {
      if (preferred && !used.has(preferred)) {
        used.add(preferred);
        return preferred;
      }
      while (used.has(nextFinger) && nextFinger <= 4) nextFinger += 1;
      const value = Math.min(nextFinger, 4);
      used.add(value);
      return value;
    };
    groups.forEach((group) => {
      const width = group.last - group.first + 1;
      let u;
      let finger;
      if (width === 1) {
        u = group.first;
        finger = takeFinger(group.finger);
      } else if (group.finger === 1 && width >= 5) {
        u = group.last + 0.03;
        finger = takeFinger(1);
      } else {
        u = group.last + 0.02;
        finger = takeFinger(group.finger);
      }
      const fretCont = group.fret - 0.2;
      const t = fretToT(fretCont);
      const mapped = applyMatrix(overlay.matrix, u, t);
      const stringIndex = clamp(Math.round(u), 0, 5);
      tips.push({
        finger,
        x: mapped[0],
        y: mapped[1],
        popStart: 0,
        readout: {
          finger,
          name: FINGER_NAMES[finger] || `Dedo ${finger}`,
          string_number: 6 - stringIndex,
          fret: group.fret,
        },
      });
    });
    return tips;
  }

  function renderDemoOverlay(now) {
    const overlay = state.demoOverlay;
    if (!overlay || !overlay.matrix) return;
    const canvas = dom.overlay;
    const ctx = overlayContext();
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    drawGrid(ctx, width, height, overlay, { alpha: 1, labels: true });
    const elapsed = now - state.demo.slotStart;
    const progress = REDUCED_MOTION.matches ? 1 : clamp(elapsed / 320, 0, 1);
    const pop = easeOutBack(progress);
    state.demo.markerTips.forEach((tip) => {
      drawFingerMarker(ctx, width, height, tip.x, tip.y, tip.finger, pop);
    });
  }

  function scheduleDemoOverlayFrames(duration = 420) {
    state.demo.overlayUntil = performance.now() + duration;
    if (state.demo.overlayRafId !== null) return;
    const step = (now) => {
      state.demo.overlayRafId = null;
      if (!state.demo.active || state.mode !== 'demo') return;
      renderDemoOverlay(now);
      if (performance.now() < state.demo.overlayUntil && !REDUCED_MOTION.matches) {
        state.demo.overlayRafId = requestAnimationFrame(step);
      }
    };
    state.demo.overlayRafId = requestAnimationFrame(step);
  }

  async function getDemoOverlay() {
    if (state.demoOverlay) return state.demoOverlay;
    if (!state.demoOverlayPromise) {
      state.demoOverlayPromise = fetchJSON('/api/calibration/overlay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ calibration: DEMO_CALIBRATION, max_fret: 12 }),
      })
        .then((payload) => {
          state.demoOverlay = payload.overlay;
          return payload.overlay;
        })
        .catch((error) => {
          state.demoOverlayPromise = null;
          throw error;
        });
    }
    return state.demoOverlayPromise;
  }

  // ----------------------------------------------------------- demo runtime

  function stopDemoTimers() {
    state.demo.timers.forEach((timer) => clearTimeout(timer));
    state.demo.timers = [];
    if (state.demo.overlayRafId !== null) {
      cancelAnimationFrame(state.demo.overlayRafId);
      state.demo.overlayRafId = null;
    }
  }

  function stopDemo() {
    stopDemoTimers();
    state.demo.active = false;
    state.demo.completed = false;
    state.demo.stable = false;
    state.demo.current = null;
    state.demo.markerTips = [];
  }

  function runDemoSlot(index) {
    if (!state.demo.active || state.mode !== 'demo') return;
    const item = state.demo.progression[index];
    if (!item) return;
    const epoch = ++state.demo.epochCounter;
    state.demo.index = index;
    state.demo.current = item;
    state.demo.epoch = epoch;
    state.demo.stable = false;
    state.demo.slotStart = performance.now();
    state.demo.markerTips = demoTipsForChord(item, state.demoOverlay);
    dom.hudDemoStep.textContent = `${index + 1} / ${state.demo.progression.length}`;
    renderFingerChips(state.demo.markerTips.map((tip) => tip.readout));
    renderChordPanel({
      state: 'forming',
      chord: item,
      confidence: 0.93,
      epoch: null,
      fullName: item.full_name,
      hint: 'Mão simulada na posição. Segure para registrar.',
      senseState: 'forming',
      senseText: 'Demonstração sintética',
    });
    scheduleDemoOverlayFrames(430);

    const stabilizeTimer = setTimeout(() => {
      if (!state.demo.active || state.mode !== 'demo' || state.demo.epoch !== epoch) return;
      state.demo.stable = true;
      if (!hasCurrentEvent('demo', state.demo.runId, epoch)) {
        state.lastAddedEpoch = epoch;
        addTabEvent({
          mode: 'demo',
          epoch,
          shapeId: item.id,
          name: item.name,
          fullName: item.full_name,
          frets: item.frets,
          barre: item.barre,
          confidence: 0.97,
        });
      }
      renderChordPanel({
        state: 'holding',
        chord: item,
        confidence: 0.97,
        epoch,
        fullName: item.full_name,
        hint: hasCurrentEvent('demo', state.demo.runId, epoch)
          ? 'Acorde firme. Já está na tablatura.'
          : 'Segure um novo acorde para gravar.',
        senseState: 'holding',
        senseText: 'Demonstração sintética',
      });

      const holdTimer = setTimeout(() => {
        if (!state.demo.active || state.mode !== 'demo' || state.demo.epoch !== epoch) return;
        if (index + 1 < state.demo.progression.length) {
          runDemoSlot(index + 1);
        } else {
          completeDemo();
        }
      }, state.demo.holdMs);
      state.demo.timers.push(holdTimer);
    }, STABILIZE_DELAY);
    state.demo.timers.push(stabilizeTimer);
  }

  function completeDemo() {
    state.demo.completed = true;
    state.demo.stable = true;
    dom.hudDemoStep.textContent = 'fim';
    if (state.demo.current) {
      renderChordPanel(demoDonePanel(state.demo.current, state.demo.epoch));
    }
    renderFingerReadoutMessage('Demonstração concluída. Saia da demonstração para usar a câmera.');
    announce('Demonstração sintética concluída.');
  }

  async function startDemo() {
    const previousMode = state.mode;
    stopDemo();
    stopLiveLoop();
    stopStreamTracks();
    state.live.paused = true;
    state.activeStable = null;
    setMode('demo');
    showTransientLoading('Preparando a demonstração…');
    dom.stageLoading.hidden = false;
    try {
      const [demoPayload, overlay] = await Promise.all([
        fetchJSON(`/api/demo?tuning=${encodeURIComponent(state.tuningId)}`),
        getDemoOverlay(),
      ]);
      if (state.mode !== 'demo') return; // outra ação tomou o lugar
      state.demoOverlayPromise = Promise.resolve(overlay);
      state.demoOverlay = overlay;
      state.demo.runId += 1;
      state.demo.active = true;
      state.demo.completed = false;
      state.demo.progression = Array.isArray(demoPayload.progression) ? demoPayload.progression : [];
      state.demo.holdMs = Number(demoPayload.hold_ms) || 2500;
      state.demo.epochCounter = 0;
      state.demo.epoch = 0;
      state.demo.index = 0;
      state.demo.stable = false;
      state.demo.current = null;
      state.demo.markerTips = [];
      state.demo.timers = [];
      state.events = [];
      state.lastAddedEpoch = null;
      state.lastHoldKey = null;
      state.animateTabId = null;
      state.lastDiagramKey = null;
      state.sessionMode = 'demo';
      hideTransientLoading();
      setMode('demo');
      drawStaticDemoScene(overlay);
      renderTab();
      updateSessionChrome();
      announce('Demonstração sintética iniciada. Progressão: Dó, Sol, Lá menor, Fá, Ré menor, Sol, Dó.');
      if (state.demo.progression.length) runDemoSlot(0);
      else completeDemo();
    } catch (error) {
      hideTransientLoading();
      if (state.mode === 'demo') {
        setMode('idle');
        renderChordPanel(defaultIdlePanel());
        renderFingerReadoutMessage('Os dedos reconhecidos no braço aparecem aqui.');
        setMode('idle');
        if (previousMode === 'idle' || previousMode === 'error') updateSessionChrome();
      }
      toast(`Não foi possível iniciar a demonstração: ${error.message || 'erro inesperado'}.`);
    }
  }

  function exitDemo() {
    if (state.mode !== 'demo') return;
    stopDemo();
    clearOverlay();
    dom.hudDemoStep.textContent = '1 / 7';
    state.lastAddedEpoch = null;
    state.lastHoldKey = null;
    state.activeStable = null;
    if (!state.events.length) state.sessionMode = null;
    else state.sessionMode = 'demo';
    setMode('idle');
    renderChordPanel(defaultIdlePanel(state.events.length ? 'A demonstração terminou. Sua tablatura continua disponível para exportar.' : undefined));
    renderFingerReadoutMessage('Os dedos reconhecidos no braço aparecem aqui.');
    renderTab();
    updateSessionChrome();
  }

  // --------------------------------------------------------- calibration UI

  function clonePoint(point) {
    return [Number(point[0]), Number(point[1])];
  }

  function cornersFromCalibration(cal) {
    return [clonePoint(cal.nut_high), clonePoint(cal.twelfth_high), clonePoint(cal.nut_low), clonePoint(cal.twelfth_low)];
  }

  function aspectFromVideo() {
    return dom.video.videoWidth && dom.video.videoHeight ? dom.video.videoWidth / dom.video.videoHeight : 16 / 9;
  }

  function lerpPoint(a, b, t) {
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  function defaultCalibrationHint() {
    return state.calibrationStage === 'review' ? CALIBRATION_REVIEW_HINT : CALIBRATION_CORNERS_HINT;
  }

  function resetCalibHint(message) {
    if (message) {
      dom.calibHint.dataset.error = 'true';
      dom.calibHint.textContent = message;
    } else {
      dom.calibHint.dataset.error = 'false';
      dom.calibHint.innerHTML = defaultCalibrationHint();
    }
  }

  function setReviewButtonsEnabled(enabled) {
    dom.btnBackCorners.disabled = !enabled;
    dom.btnFlipNut.disabled = !enabled;
    dom.btnFlipStrings.disabled = !enabled;
    dom.btnApplyCalibration.disabled = !enabled;
  }

  function updateCalibrationStageUI() {
    const inCorners = state.calibrationStage !== 'review';
    dom.handles.forEach((handle) => {
      handle.hidden = !inCorners;
    });
    dom.btnCancelCalibration.hidden = !inCorners;
    dom.btnConfirmCalibration.hidden = !inCorners;
    dom.btnBackCorners.hidden = inCorners;
    dom.btnFlipNut.hidden = inCorners;
    dom.btnFlipStrings.hidden = inCorners;
    dom.btnApplyCalibration.hidden = inCorners;
    setReviewButtonsEnabled(true);
    resetCalibHint();
  }

  function positionHandles() {
    const corners = state.calibrationCorners || (state.calibration ? cornersFromCalibration(state.calibration) : null);
    if (!corners) return;
    dom.handles.forEach((handle) => {
      const index = Number(handle.dataset.corner);
      const point = corners[index];
      if (!point) return;
      handle.style.left = `${clamp(point[0], 0, 1) * 100}%`;
      handle.style.top = `${clamp(point[1], 0, 1) * 100}%`;
    });
  }

  function sortCornersCyclic(corners) {
    if (!Array.isArray(corners) || corners.length !== 4) throw new Error('São necessários quatro cantos.');
    const aspect = aspectFromVideo();
    const points = corners.map((point) => {
      const x = Number(point[0]);
      const y = Number(point[1]);
      if (!Number.isFinite(x) || !Number.isFinite(y)) throw new Error('Há um canto inválido. Recomece a calibração.');
      return { x, y };
    });
    const cx = points.reduce((sum, point) => sum + point.x, 0) / 4;
    const cy = points.reduce((sum, point) => sum + point.y, 0) / 4;
    const sorted = points
      .slice()
      .sort((a, b) => Math.atan2(a.y - cy, (a.x - cx) * aspect) - Math.atan2(b.y - cy, (b.x - cx) * aspect));
    const px = sorted.map((point) => [point.x * aspect, point.y]);
    const signs = [];
    let area2 = 0;
    for (let i = 0; i < 4; i += 1) {
      const a = px[i];
      const b = px[(i + 1) % 4];
      const c = px[(i + 2) % 4];
      const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
      if (Math.abs(cross) < 0.0004) {
        throw new Error('Os cantos estão alinhados ou repetidos. Arraste cada ponto para um canto diferente do braço.');
      }
      signs.push(cross);
      area2 += a[0] * b[1] - b[0] * a[1];
    }
    if (!(signs.every((value) => value > 0) || signs.every((value) => value < 0))) {
      throw new Error('Um dos pontos ficou dentro do triângulo dos outros. Arraste os quatro para os cantos do braço.');
    }
    if (Math.abs(area2) / 2 < 0.018) {
      throw new Error('Os pontos estão muito próximos. Enquadre melhor o braço e distribua os quatro cantos.');
    }
    return sorted.map((point) => [round4(point.x), round4(point.y)]);
  }

  function captureVideoSample() {
    const vw = dom.video.videoWidth;
    const vh = dom.video.videoHeight;
    if (!vw || !vh || dom.video.readyState < 2) return null;
    try {
      const width = Math.min(480, vw);
      const height = Math.max(2, Math.round((width * vh) / vw));
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      ctx.drawImage(dom.video, 0, 0, width, height);
      return { width, height, data: ctx.getImageData(0, 0, width, height).data };
    } catch (error) {
      return null;
    }
  }

  function sampleLuminance(frame, nx, ny) {
    const x = clamp(nx, 0, 1) * (frame.width - 1);
    const y = clamp(ny, 0, 1) * (frame.height - 1);
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = Math.min(frame.width - 1, x0 + 1);
    const y1 = Math.min(frame.height - 1, y0 + 1);
    const fx = x - x0;
    const fy = y - y0;
    const at = (px, py) => {
      const index = (py * frame.width + px) * 4;
      return 0.299 * frame.data[index] + 0.587 * frame.data[index + 1] + 0.114 * frame.data[index + 2];
    };
    const top = at(x0, y0) * (1 - fx) + at(x1, y0) * fx;
    const bottom = at(x0, y1) * (1 - fx) + at(x1, y1) * fx;
    return top * (1 - fy) + bottom * fy;
  }

  // Mede o quanto as linhas de traste batem com o padrão de uma guitarra
  // (trastes ficando mais juntos em direção à 12ª casa) para o candidato dado.
  function fretPatternScore(frame, candidate) {
    const samples = 141;
    const uSamples = [0.12, 0.22, 0.32, 0.42, 0.52, 0.62, 0.72, 0.82, 0.9];
    const profile = [];
    for (let i = 0; i < samples; i += 1) {
      const t = i / (samples - 1);
      const left = lerpPoint(candidate.nut_low, candidate.twelfth_low, t);
      const right = lerpPoint(candidate.nut_high, candidate.twelfth_high, t);
      let sum = 0;
      for (const u of uSamples) {
        const point = lerpPoint(left, right, u);
        sum += sampleLuminance(frame, point[0], point[1]);
      }
      profile.push(sum / uSamples.length);
    }
    const gradient = new Array(samples).fill(0);
    let total = 0;
    let count = 0;
    for (let i = 1; i < samples - 1; i += 1) {
      gradient[i] = Math.abs(profile[i + 1] - profile[i - 1]);
      total += gradient[i];
      count += 1;
    }
    const baseline = total / Math.max(1, count);
    if (baseline < 0.5) return 0;
    const at = (t) => {
      const position = clamp(t, 0, 1) * (samples - 1);
      const lo = Math.floor(position);
      const hi = Math.min(samples - 1, lo + 1);
      const frac = position - lo;
      return gradient[lo] * (1 - frac) + gradient[hi] * frac;
    };
    let peaks = 0;
    for (let fret = 2; fret <= 11; fret += 1) {
      const t = 2 * (1 - Math.pow(2, -fret / 12));
      // média em uma janela pequena em volta da posição esperada do traste
      let sum = 0;
      for (let k = -2; k <= 2; k += 1) sum += at(t + k * 0.005);
      peaks += sum / 5;
    }
    const peakMean = peaks / 10;
    return (peakMean - baseline) / baseline;
  }

  function buildCalibrationFromReview(review) {
    const nutPoints = review.nutEnd === 'X' ? review.endX : review.endY;
    const twelfthPoints = review.nutEnd === 'X' ? review.endY : review.endX;
    const lowIndex = review.lowSide === 'A' ? 0 : 1;
    const highIndex = review.lowSide === 'A' ? 1 : 0;
    return {
      nut_low: clonePoint(nutPoints[lowIndex]),
      nut_high: clonePoint(nutPoints[highIndex]),
      twelfth_low: clonePoint(twelfthPoints[lowIndex]),
      twelfth_high: clonePoint(twelfthPoints[highIndex]),
    };
  }

  function autoOrientFromCorners(corners) {
    const p = sortCornersCyclic(corners);
    const aspect = aspectFromVideo();
    const pixel = (point) => [point[0] * aspect, point[1]];
    const distance = (a, b) => Math.hypot((a[0] - b[0]) * aspect, a[1] - b[1]);
    const e0 = distance(p[0], p[1]);
    const e1 = distance(p[1], p[2]);
    const e2 = distance(p[2], p[3]);
    const e3 = distance(p[3], p[0]);
    const endsAreE0E2 = e0 + e2 <= e1 + e3;
    let endX;
    let endY;
    if (endsAreE0E2) {
      endX = [clonePoint(p[0]), clonePoint(p[1])];
      endY = [clonePoint(p[3]), clonePoint(p[2])];
    } else {
      endX = [clonePoint(p[1]), clonePoint(p[2])];
      endY = [clonePoint(p[0]), clonePoint(p[3])];
    }

    const candidateX = { nut_low: endX[0], nut_high: endX[1], twelfth_low: endY[0], twelfth_high: endY[1] };
    const candidateY = { nut_low: endY[0], nut_high: endY[1], twelfth_low: endX[0], twelfth_high: endX[1] };
    const frame = captureVideoSample();
    let nutEnd = null;
    if (frame) {
      const scoreX = fretPatternScore(frame, candidateX);
      const scoreY = fretPatternScore(frame, candidateY);
      const margin = Math.max(0.05, 0.06 * Math.max(Math.abs(scoreX), Math.abs(scoreY)));
      if (scoreX - scoreY > margin) nutEnd = 'X';
      else if (scoreY - scoreX > margin) nutEnd = 'Y';
    }
    if (!nutEnd) {
      const centerX = pixel([(endX[0][0] + endX[1][0]) / 2, (endX[0][1] + endX[1][1]) / 2]);
      const centerY = pixel([(endY[0][0] + endY[1][0]) / 2, (endY[0][1] + endY[1][1]) / 2]);
      if (Math.abs(centerX[0] - centerY[0]) > 0.08) nutEnd = centerX[0] < centerY[0] ? 'X' : 'Y';
      else nutEnd = centerX[1] < centerY[1] ? 'X' : 'Y';
    }

    const nutPoints = nutEnd === 'X' ? endX : endY;
    const twelfthPoints = nutEnd === 'X' ? endY : endX;
    const nutCenter = pixel([(nutPoints[0][0] + nutPoints[1][0]) / 2, (nutPoints[0][1] + nutPoints[1][1]) / 2]);
    const twelfthCenter = pixel([(twelfthPoints[0][0] + twelfthPoints[1][0]) / 2, (twelfthPoints[0][1] + twelfthPoints[1][1]) / 2]);
    const dir = [twelfthCenter[0] - nutCenter[0], twelfthCenter[1] - nutCenter[1]];
    const perpendicular = [-dir[1], dir[0]];
    const sideAMid = pixel([(endX[0][0] + endY[0][0]) / 2, (endX[0][1] + endY[0][1]) / 2]);
    const sideBMid = pixel([(endX[1][0] + endY[1][0]) / 2, (endX[1][1] + endY[1][1]) / 2]);
    const projection = (sideBMid[0] - sideAMid[0]) * perpendicular[0] + (sideBMid[1] - sideAMid[1]) * perpendicular[1];
    const lowSide = projection > 0 ? 'B' : 'A';
    const review = { endX, endY, nutEnd, lowSide };
    review.calibration = buildCalibrationFromReview(review);
    return review;
  }

  function drawCornerOverlay() {
    const canvas = dom.overlay;
    const ctx = overlayContext();
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    if (!state.calibrationCorners || state.calibrationStage === 'review') return;
    let sorted;
    try {
      sorted = sortCornersCyclic(state.calibrationCorners);
    } catch (error) {
      return;
    }
    const scale = Math.max(width, height) / 1280;
    ctx.save();
    ctx.beginPath();
    sorted.forEach((point, index) => {
      const x = point[0] * width;
      const y = point[1] * height;
      if (index === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    });
    ctx.closePath();
    ctx.fillStyle = 'rgba(247, 183, 51, 0.08)';
    ctx.fill();
    ctx.setLineDash([10 * scale, 8 * scale]);
    ctx.lineWidth = 2.4 * scale;
    ctx.strokeStyle = 'rgba(252, 246, 233, 0.85)';
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 4 * scale;
    ctx.stroke();
    ctx.restore();
  }

  function drawOverlayBadge(ctx, text, x, y, background, foreground) {
    const canvas = dom.overlay;
    const fontSize = Math.max(16, Math.round(Math.max(canvas.width, canvas.height) / 56));
    ctx.save();
    ctx.font = `600 ${fontSize}px "DM Mono", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const textWidth = ctx.measureText(text).width;
    const padX = Math.round(fontSize * 0.55);
    const padY = Math.round(fontSize * 0.34);
    const boxWidth = textWidth + padX * 2;
    const boxHeight = fontSize + padY * 2;
    const bx = clamp(x, boxWidth / 2 + 10, canvas.width - boxWidth / 2 - 10);
    const by = clamp(y, boxHeight / 2 + 10, canvas.height - boxHeight / 2 - 10);
    ctx.shadowColor = 'rgba(0, 0, 0, 0.5)';
    ctx.shadowBlur = 10;
    ctx.shadowOffsetY = 3;
    ctx.fillStyle = background;
    ctx.beginPath();
    const radius = Math.round(boxHeight * 0.26);
    if (typeof ctx.roundRect === 'function') {
      ctx.roundRect(bx - boxWidth / 2, by - boxHeight / 2, boxWidth, boxHeight, radius);
    } else {
      ctx.rect(bx - boxWidth / 2, by - boxHeight / 2, boxWidth, boxHeight);
    }
    ctx.fill();
    ctx.shadowColor = 'transparent';
    ctx.lineWidth = 2;
    ctx.strokeStyle = COLORS.ink;
    ctx.stroke();
    ctx.fillStyle = foreground;
    ctx.fillText(text, bx, by + 1);
    ctx.restore();
  }

  function drawReviewOverlay() {
    const canvas = dom.overlay;
    const ctx = overlayContext();
    const width = canvas.width;
    const height = canvas.height;
    ctx.clearRect(0, 0, width, height);
    const overlay = state.calibrationPreviewOverlay;
    if (!overlay || !state.calibration) return;
    drawGrid(ctx, width, height, overlay, {
      alpha: 1,
      labels: true,
      scale: Math.max(0.95, Math.max(width, height) / 1280),
    });
    const cal = state.calibration;
    const toPx = (point) => [point[0] * width, point[1] * height];
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    const nutMid = toPx(mid(cal.nut_low, cal.nut_high));
    const twelfthMid = toPx(mid(cal.twelfth_low, cal.twelfth_high));
    const lowMid = toPx(mid(cal.nut_low, cal.twelfth_low));
    const highMid = toPx(mid(cal.nut_high, cal.twelfth_high));
    const center = [(nutMid[0] + twelfthMid[0]) / 2, (nutMid[1] + twelfthMid[1]) / 2];
    const unit = (dx, dy) => {
      const length = Math.hypot(dx, dy) || 1;
      return [dx / length, dy / length];
    };
    const along = unit(twelfthMid[0] - nutMid[0], twelfthMid[1] - nutMid[1]);
    const lowOut = unit(lowMid[0] - center[0], lowMid[1] - center[1]);
    const highOut = unit(highMid[0] - center[0], highMid[1] - center[1]);
    const offset = Math.max(46, Math.min(width, height) * 0.1);
    drawOverlayBadge(ctx, 'PESTANA', nutMid[0] + along[0] * offset, nutMid[1] + along[1] * offset, COLORS.yellow, COLORS.ink);
    drawOverlayBadge(ctx, '12ª CASA', twelfthMid[0] - along[0] * offset, twelfthMid[1] - along[1] * offset, COLORS.yellow, COLORS.ink);
    drawOverlayBadge(ctx, '6ª CORDA', lowMid[0] + lowOut[0] * offset, lowMid[1] + lowOut[1] * offset, COLORS.pink, COLORS.ink);
    drawOverlayBadge(ctx, '1ª CORDA', highMid[0] + highOut[0] * offset, highMid[1] + highOut[1] * offset, COLORS.pink, COLORS.ink);
  }

  function setCalibrationCorner(index, x, y) {
    if (!state.calibrationCorners || state.calibrationStage !== 'corners') return;
    state.calibrationCorners[index] = [round4(clamp(x, 0.015, 0.985)), round4(clamp(y, 0.015, 0.985))];
    resetCalibHint();
    positionHandles();
    drawCornerOverlay();
  }

  function initCalibrationHandles() {
    dom.handles.forEach((handle) => {
      const index = Number(handle.dataset.corner);
      handle.addEventListener('pointerdown', (event) => {
        if (state.mode !== 'calibrating' || state.calibrationStage !== 'corners' || !state.calibrationCorners) return;
        event.preventDefault();
        handle.setPointerCapture(event.pointerId);
        state.calibrationDrag = { index, handle, pointerId: event.pointerId };
        handle.classList.add('is-dragging');
        handle.focus({ preventScroll: true });
      });
      handle.addEventListener('pointermove', (event) => {
        const drag = state.calibrationDrag;
        if (!drag || drag.handle !== handle || drag.pointerId !== event.pointerId) return;
        const rect = dom.calibrationLayer.getBoundingClientRect();
        if (!rect.width || !rect.height) return;
        const x = (event.clientX - rect.left) / rect.width;
        const y = (event.clientY - rect.top) / rect.height;
        setCalibrationCorner(index, x, y);
      });
      const endDrag = (event) => {
        const drag = state.calibrationDrag;
        if (!drag || drag.handle !== handle || drag.pointerId !== event.pointerId) return;
        handle.classList.remove('is-dragging');
        state.calibrationDrag = null;
        try {
          handle.releasePointerCapture(event.pointerId);
        } catch (error) {
          /* já liberado */
        }
      };
      handle.addEventListener('pointerup', endDrag);
      handle.addEventListener('pointercancel', endDrag);
      handle.addEventListener('lostpointercapture', () => {
        handle.classList.remove('is-dragging');
        if (state.calibrationDrag && state.calibrationDrag.handle === handle) state.calibrationDrag = null;
      });
      handle.addEventListener('keydown', (event) => {
        if (state.mode !== 'calibrating' || state.calibrationStage !== 'corners' || !state.calibrationCorners) return;
        const step = event.shiftKey ? 0.02 : 0.005;
        let dx = 0;
        let dy = 0;
        if (event.key === 'ArrowLeft') dx = -step;
        else if (event.key === 'ArrowRight') dx = step;
        else if (event.key === 'ArrowUp') dy = -step;
        else if (event.key === 'ArrowDown') dy = step;
        else return;
        event.preventDefault();
        const [x, y] = state.calibrationCorners[index];
        setCalibrationCorner(index, x + dx, y + dy);
      });
    });
  }

  function showCalibError(message) {
    resetCalibHint(message || 'Não foi possível usar estes pontos. Ajuste os quatro cantos e tente de novo.');
    dom.stage.classList.remove('is-shaking');
    void dom.stage.offsetWidth;
    dom.stage.classList.add('is-shaking');
    setTimeout(() => dom.stage.classList.remove('is-shaking'), 340);
    dom.btnConfirmCalibration.disabled = false;
    dom.btnCancelCalibration.disabled = false;
    setReviewButtonsEnabled(true);
  }

  function setCalibratingReadout() {
    if (state.calibrationStage === 'review') {
      renderFingerReadoutMessage('Confira os rótulos na prévia: pestana, 12ª casa, 6ª e 1ª corda. Use “Inverter” se algo estiver trocado.');
    } else {
      renderFingerReadoutMessage('Arraste os quatro cantos A–D em qualquer ordem. Depois toque em “Reconhecer braço”.');
    }
  }

  function enterCalibrating(fromLive) {
    state.calibratingFromLive = !!fromLive;
    state.calibrationNeedsReconfigure = false;
    if (fromLive && state.calibration) state.previousLiveCalibration = cloneCal(state.calibration);
    else if (!fromLive) state.previousLiveCalibration = null;
    if (!state.calibration) state.calibration = cloneCal(DEFAULT_CALIBRATION);
    state.calibrationCorners = cornersFromCalibration(state.calibration);
    state.calibrationStage = 'corners';
    state.calibrationReview = null;
    state.calibrationPreviewOverlay = null;
    state.calibrationPreviewSeq += 1;
    state.live.paused = true;
    state.live.inFlight = false;
    state.calibrationDrag = null;
    positionHandles();
    setMode('calibrating');
    updateCalibrationStageUI();
    dom.btnConfirmCalibration.disabled = false;
    dom.btnCancelCalibration.disabled = false;
    drawCornerOverlay();
    setCalibratingReadout();
    renderChordPanel(calibratingPanel());
    dom.btnConfirmCalibration.focus({ preventScroll: true });
  }

  async function refreshOrientationPreview() {
    const seq = ++state.calibrationPreviewSeq;
    const calibration = cloneCal(state.calibration);
    setReviewButtonsEnabled(false);
    clearOverlay();
    try {
      const payload = await fetchJSON('/api/calibration/overlay', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ calibration, max_fret: 12 }),
      });
      if (seq !== state.calibrationPreviewSeq || state.mode !== 'calibrating' || state.calibrationStage !== 'review') return false;
      state.calibrationPreviewOverlay = payload.overlay;
      drawReviewOverlay();
      return true;
    } catch (error) {
      if (seq !== state.calibrationPreviewSeq) return false;
      throw error;
    } finally {
      if (seq === state.calibrationPreviewSeq && state.mode === 'calibrating' && state.calibrationStage === 'review') {
        setReviewButtonsEnabled(true);
      }
    }
  }

  async function prepareCalibrationReview() {
    if (state.mode !== 'calibrating' || state.calibrationStage !== 'corners') return;
    let review;
    try {
      review = autoOrientFromCorners(state.calibrationCorners);
    } catch (error) {
      showCalibError(error.message || 'Não foi possível reconhecer o braço com esses quatro pontos.');
      return;
    }
    state.calibrationReview = review;
    state.calibration = review.calibration;
    state.calibrationStage = 'review';
    state.calibrationPreviewOverlay = null;
    dom.btnConfirmCalibration.disabled = true;
    dom.btnCancelCalibration.disabled = true;
    updateCalibrationStageUI();
    setCalibratingReadout();
    renderChordPanel(calibratingPanel());
    try {
      await refreshOrientationPreview();
    } catch (error) {
      if (state.mode === 'calibrating' && state.calibrationStage === 'review') {
        showCalibError('Não foi possível desenhar a prévia de orientação. Use “Voltar aos cantos” e tente novamente.');
      }
    }
  }

  async function flipCalibrationReview(kind) {
    if (state.mode !== 'calibrating' || state.calibrationStage !== 'review' || !state.calibrationReview) return;
    if (kind === 'nut') {
      state.calibrationReview.nutEnd = state.calibrationReview.nutEnd === 'X' ? 'Y' : 'X';
    } else {
      state.calibrationReview.lowSide = state.calibrationReview.lowSide === 'A' ? 'B' : 'A';
    }
    state.calibration = buildCalibrationFromReview(state.calibrationReview);
    resetCalibHint();
    try {
      await refreshOrientationPreview();
    } catch (error) {
      if (state.mode === 'calibrating' && state.calibrationStage === 'review') {
        showCalibError('Não foi possível atualizar a prévia. Tente novamente.');
      }
    }
  }

  function backToCorners() {
    if (state.mode !== 'calibrating' || state.calibrationStage !== 'review') return;
    state.calibrationPreviewSeq += 1;
    state.calibrationStage = 'corners';
    state.calibrationReview = null;
    state.calibrationPreviewOverlay = null;
    updateCalibrationStageUI();
    dom.btnConfirmCalibration.disabled = false;
    dom.btnCancelCalibration.disabled = false;
    positionHandles();
    drawCornerOverlay();
    setCalibratingReadout();
    renderChordPanel(calibratingPanel());
    dom.btnConfirmCalibration.focus({ preventScroll: true });
  }

  async function applyCalibration() {
    if (state.mode !== 'calibrating' || state.calibrationStage !== 'review') return;
    setReviewButtonsEnabled(false);
    showTransientLoading('Aplicando a calibração…', 'Conferindo a orientação com o servidor local.');
    try {
      const overlay = await configureSocket(cloneCal(state.calibration), state.tuningId);
      hideTransientLoading();
      if (state.mode !== 'calibrating') return;
      state.overlay = overlay;
      state.live.runId += 1;
      state.lastAddedEpoch = null;
      state.lastHoldKey = null;
      state.activeStable = null;
      state.lastDiagramKey = null;
      state.calibrationNeedsReconfigure = false;
      state.previousLiveCalibration = null;
      state.calibratingFromLive = false;
      state.calibrationReview = null;
      state.calibrationPreviewOverlay = null;
      state.calibrationPreviewSeq += 1;
      state.calibrationCorners = cornersFromCalibration(state.calibration);
      saveCalibration(state.calibration);
      state.sessionMode = 'camera';
      state.live.paused = false;
      setMode('live');
      updateSessionChrome();
      renderChordPanel(initialLivePanel());
      renderFingerReadoutMessage('Braço calibrado. Toque um acorde e segure por um instante.');
      startLiveLoop();
      announce('Braço calibrado e orientação confirmada. Leitura ao vivo iniciada.');
      toast('Braço calibrado. Pode tocar.');
    } catch (error) {
      hideTransientLoading();
      showCalibError(error && error.message ? error.message : 'Não foi possível aplicar a calibração.');
    }
  }

  function handleConfirmCalibrationClick() {
    if (state.mode !== 'calibrating') return;
    if (state.calibrationStage === 'review') {
      applyCalibration();
      return;
    }
    prepareCalibrationReview();
  }

  async function cancelCalibration() {
    if (state.mode !== 'calibrating' || state.calibrationStage !== 'corners') return;
    if (state.transientLoading) {
      hideTransientLoading();
      dom.btnConfirmCalibration.disabled = false;
      dom.btnCancelCalibration.disabled = false;
      return;
    }
    state.calibrationPreviewSeq += 1;
    state.calibrationReview = null;
    state.calibrationPreviewOverlay = null;
    if (state.calibratingFromLive && state.previousLiveCalibration) {
      state.calibration = cloneCal(state.previousLiveCalibration);
      state.calibrationCorners = cornersFromCalibration(state.calibration);
      state.previousLiveCalibration = null;
      state.calibratingFromLive = false;
      let reconfigured = false;
      if (state.calibrationNeedsReconfigure) {
        showTransientLoading('Retomando a leitura…', 'Reconectando à calibração anterior.');
        try {
          const overlay = await configureSocket(cloneCal(state.calibration), state.tuningId);
          state.overlay = overlay;
          state.live.runId += 1;
          state.lastAddedEpoch = null;
          state.lastHoldKey = null;
          state.activeStable = null;
          reconfigured = true;
        } catch (error) {
          hideTransientLoading();
          resetCalibHint(error.message || 'Não foi possível retomar a leitura.');
          return;
        }
        hideTransientLoading();
      }
      state.calibrationNeedsReconfigure = false;
      state.live.paused = false;
      state.live.inFlight = false;
      if (reconfigured) {
        state.activeStable = null;
        state.lastHoldKey = null;
      }
      setMode('live');
      clearOverlay();
      positionHandles();
      renderChordPanel(initialLivePanel());
      renderFingerReadoutMessage('Leitura retomada com a calibração anterior.');
      startLiveLoop();
      return;
    }
    // Calibração inicial cancelada: desliga a câmera.
    state.calibratingFromLive = false;
    state.previousLiveCalibration = null;
    state.calibrationNeedsReconfigure = false;
    stopStreamTracks();
    state.live.paused = true;
    if (!state.events.length) state.sessionMode = null;
    setMode('idle');
    clearOverlay();
    renderChordPanel(defaultIdlePanel());
    renderFingerReadoutMessage('Os dedos reconhecidos no braço aparecem aqui.');
    updateSessionChrome();
  }

  // ------------------------------------------------------------------ camera

  function stopStreamTracks(stream) {
    const target = stream || state.stream;
    if (target && typeof target.getTracks === 'function') {
      target.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch (error) {
          /* ignora */
        }
      });
    }
    if (!stream || stream === state.stream) {
      state.stream = null;
      try {
        dom.video.pause();
      } catch (error) {
        /* ignora */
      }
      dom.video.srcObject = null;
    }
  }

  function waitForVideoReady(video) {
    return new Promise((resolve, reject) => {
      if (video.videoWidth > 0 && video.readyState >= 1) {
        resolve();
        return;
      }
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error('Tempo esgotado aguardando o vídeo da câmera.'));
      }, 6000);
      const onReady = () => {
        if (video.videoWidth > 0) {
          cleanup();
          resolve();
        }
      };
      const onError = () => {
        cleanup();
        reject(new Error('O navegador não conseguiu iniciar o vídeo da câmera.'));
      };
      const cleanup = () => {
        clearTimeout(timer);
        video.removeEventListener('loadedmetadata', onReady);
        video.removeEventListener('loadeddata', onReady);
        video.removeEventListener('canplay', onReady);
        video.removeEventListener('error', onError);
      };
      video.addEventListener('loadedmetadata', onReady);
      video.addEventListener('loadeddata', onReady);
      video.addEventListener('canplay', onReady);
      video.addEventListener('error', onError);
    });
  }

  function updateVideoGeometry() {
    const video = dom.video;
    const vw = video.videoWidth || 1280;
    const vh = video.videoHeight || 720;
    dom.stage.style.aspectRatio = `${vw} / ${vh}`;
    const scale = Math.min(1, 1280 / Math.max(vw, vh));
    const cw = Math.max(2, Math.round(vw * scale));
    const ch = Math.max(2, Math.round(vh * scale));
    setOverlaySize(cw, ch);
    updateMiniCamGeometry(vw, vh);
  }

  function cameraErrorMessage(error) {
    const name = error && error.name ? error.name : '';
    if (name === 'TimeoutError') {
      return 'O navegador não respondeu ao pedido de câmera. Se houver um aviso de permissão na barra de endereço, escolha “Permitir” e tente novamente.';
    }
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
      return 'A permissão da câmera foi negada. Libere o acesso nas configurações do navegador (ícone ao lado do endereço) e tente novamente.';
    }
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
      return 'Nenhuma câmera foi encontrada neste computador. Conecte uma webcam e tente novamente — ou explore a demonstração.';
    }
    if (name === 'NotReadableError' || name === 'TrackStartError') {
      return 'A câmera está em uso por outro aplicativo. Feche-o e tente novamente.';
    }
    if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
      return 'A câmera não aceitou a configuração pedida. Tente novamente.';
    }
    return 'Confira se o navegador tem permissão para usar a câmera e se ela não está ocupada por outro app.';
  }

  function cameraErrorTitle(error) {
    const name = error && error.name ? error.name : '';
    if (name === 'TimeoutError') return 'Pedido de câmera sem resposta';
    if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') return 'Permissão da câmera negada';
    if (name === 'NotFoundError' || name === 'DevicesNotFoundError') return 'Nenhuma câmera encontrada';
    if (name === 'NotReadableError' || name === 'TrackStartError') return 'A câmera está ocupada';
    return 'Não foi possível abrir a câmera';
  }

  function showCameraError(title, message) {
    stopLiveLoop();
    stopStreamTracks();
    state.live.paused = true;
    state.live.inFlight = false;
    state.calibratingFromLive = false;
    state.previousLiveCalibration = null;
    state.live.lastResult = null;
    state.activeStable = null;
    state.lastHoldKey = null;
    dom.errorTitle.textContent = title;
    dom.errorMessage.textContent = message;
    setMode('error');
    clearOverlay();
    renderFingerReadoutMessage('Sem sinal da câmera.');
    renderChordPanel({
      state: 'idle',
      chord: null,
      confidence: 0,
      fullName: 'Câmera indisponível',
      hint: 'Use a demonstração ou tente abrir a câmera novamente.',
      senseState: 'error',
      senseText: 'Sem câmera',
    });
  }

  async function refreshCameraList() {
    if (!navigator.mediaDevices || typeof navigator.mediaDevices.enumerateDevices !== 'function') {
      dom.cameraSelectWrap.hidden = true;
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter((device) => device.kind === 'videoinput');
      state.cameras = cameras;
      if (cameras.length > 1) {
        dom.cameraSelectWrap.hidden = false;
        dom.cameraSelect.replaceChildren(
          ...cameras.map((camera, index) => {
            const option = document.createElement('option');
            option.value = camera.deviceId;
            option.textContent = camera.label || `Câmera ${index + 1}`;
            return option;
          })
        );
        const selected = cameras.some((camera) => camera.deviceId === state.currentCameraId)
          ? state.currentCameraId
          : cameras[0].deviceId;
        dom.cameraSelect.value = selected;
      } else {
        dom.cameraSelectWrap.hidden = true;
      }
    } catch (error) {
      dom.cameraSelectWrap.hidden = true;
    }
  }

  function requestUserMedia(constraints, timeoutMs = 30000) {
    return new Promise((resolve, reject) => {
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        const error = new Error('Tempo esgotado aguardando a permissão da câmera.');
        error.name = 'TimeoutError';
        reject(error);
      }, timeoutMs);
      navigator.mediaDevices.getUserMedia(constraints).then(
        (stream) => {
          clearTimeout(timer);
          if (settled) {
            stream.getTracks().forEach((track) => {
              try {
                track.stop();
              } catch (error) {
                /* ignora */
              }
            });
            return;
          }
          settled = true;
          resolve(stream);
        },
        (error) => {
          clearTimeout(timer);
          if (settled) return;
          settled = true;
          reject(error);
        }
      );
    });
  }

  async function getCameraStream() {
    const base = { width: { ideal: 1280 }, height: { ideal: 720 } };
    const attempts = [];
    if (state.currentCameraId) {
      attempts.push({ video: { ...base, deviceId: { exact: state.currentCameraId } }, audio: false });
    }
    attempts.push({ video: base, audio: false });
    attempts.push({ video: true, audio: false });
    let lastError = null;
    for (const constraints of attempts) {
      try {
        return await requestUserMedia(constraints);
      } catch (error) {
        lastError = error;
        const name = error && error.name ? error.name : '';
        if (!(name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError' || name === 'TypeError')) {
          throw error;
        }
      }
    }
    throw lastError || new Error('Não foi possível abrir a câmera.');
  }

  async function startCamera() {
    if (state.mode === 'requesting') return;
    const wasDemo = state.mode === 'demo' || state.sessionMode === 'demo';
    if (state.mode === 'demo') stopDemo();
    stopLiveLoop();
    stopStreamTracks();
    state.live.paused = true;
    state.live.inFlight = false;
    state.activeStable = null;
    if (wasDemo) {
      // A sessão de demonstração é substituída por uma sessão de câmera.
      state.events = [];
      state.lastAddedEpoch = null;
      state.lastHoldKey = null;
      state.animateTabId = null;
      state.sessionMode = 'camera';
      renderTab();
      updateSessionChrome();
    }
    setMode('requesting');
    setLoadingCopy('Permita o uso da câmera', LOADING_PERMISSION_SUB);
    dom.btnSkipCamera.hidden = false;
    renderChordPanel({
      state: 'idle',
      chord: null,
      confidence: 0,
      fullName: 'Aguardando permissão',
      hint: 'Permita o uso da câmera no aviso do navegador. A imagem não sai deste computador.',
      senseState: 'idle',
      senseText: 'Solicitando câmera…',
    });
    renderFingerReadoutMessage('Os dedos reconhecidos aparecem aqui quando a câmera abrir.');

    if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
      showCameraError(
        'Câmera indisponível neste contexto',
        'Este navegador não permite usar a câmera nesta página. Abra o AcordeCam em http://localhost:8765 ou em uma conexão segura.'
      );
      return;
    }

    try {
      state.health = await fetchJSON('/api/health');
    } catch (error) {
      if (state.mode === 'requesting') {
        showCameraError('Servidor local fora do ar', 'Não foi possível falar com o processamento local do AcordeCam. Verifique se o terminal ainda está rodando e tente novamente.');
      }
      return;
    }
    if (state.mode !== 'requesting') return;
    if (!state.health.model_ready) {
      showCameraError(
        'Modelo de mãos indisponível',
        'O servidor local não carregou o leitor de mãos do MediaPipe. Reinstale as dependências ou verifique o arquivo hand_landmarker.task e reinicie o AcordeCam.'
      );
      return;
    }

    let stream;
    try {
      stream = await getCameraStream();
    } catch (error) {
      if (state.mode === 'requesting') showCameraError(cameraErrorTitle(error), cameraErrorMessage(error));
      return;
    }
    if (state.mode !== 'requesting') {
      stopStreamTracks(stream);
      return;
    }

    state.stream = stream;
    dom.video.srcObject = stream;
    dom.video.hidden = false;
    dom.btnSkipCamera.hidden = true;
    setLoadingCopy('Câmera liberada', 'Preparando a prévia e o rastreamento dos dedos…');
    try {
      await waitForVideoReady(dom.video);
      await dom.video.play();
    } catch (error) {
      if (state.mode !== 'requesting') {
        stopStreamTracks(stream);
        return;
      }
      showCameraError('Não foi possível iniciar a câmera', 'O navegador abriu a câmera, mas o vídeo não começou a rodar. Feche outros apps que usam a câmera e tente novamente.');
      return;
    }
    if (state.mode !== 'requesting') {
      stopStreamTracks(stream);
      if (state.stream === stream) state.stream = null;
      return;
    }

    try {
      const track = stream.getVideoTracks()[0];
      const settings = track && typeof track.getSettings === 'function' ? track.getSettings() : {};
      if (settings.deviceId) state.currentCameraId = settings.deviceId;
    } catch (error) {
      /* ignora */
    }
    updateVideoGeometry();
    await refreshCameraList();

    try {
      await connectSocket();
    } catch (error) {
      if (state.mode === 'requesting') {
        showCameraError('Servidor local fora do ar', 'A câmera abriu, mas não conseguimos conectar ao processamento local. Verifique se o terminal ainda está rodando e tente novamente.');
      }
      return;
    }
    if (state.mode !== 'requesting') {
      stopStreamTracks();
      return;
    }

    const saved = loadSavedCalibration();
    if (saved) {
      state.calibration = cloneCal(saved);
      state.calibrationCorners = cornersFromCalibration(state.calibration);
      positionHandles();
      const ok = await tryEnterLive();
      if (ok) return;
      if (state.mode !== 'requesting') {
        stopStreamTracks();
        return;
      }
    }
    state.calibration = cloneCal(DEFAULT_CALIBRATION);
    state.calibrationCorners = cornersFromCalibration(state.calibration);
    state.previousLiveCalibration = null;
    enterCalibrating(false);
  }

  function stopCamera() {
    if (state.mode !== 'live') return;
    stopLiveLoop();
    stopStreamTracks();
    state.live.paused = true;
    state.live.inFlight = false;
    state.activeStable = null;
    state.lastHoldKey = null;
    state.lastAddedEpoch = null;
    state.calibrationDrag = null;
    if (!state.events.length && state.sessionMode === 'camera') state.sessionMode = null;
    setMode('idle');
    clearOverlay();
    renderChordPanel(defaultIdlePanel(state.events.length ? 'Câmera desligada. Sua tablatura continua aqui para exportar.' : undefined));
    renderFingerReadoutMessage('Os dedos reconhecidos no braço aparecem aqui.');
    updateSessionChrome();
  }

  async function switchCamera(deviceId) {
    if (!deviceId || deviceId === state.currentCameraId) return;
    const wasLive = state.mode === 'live';
    state.currentCameraId = deviceId;
    if (state.mode === 'demo') return;
    stopLiveLoop();
    stopStreamTracks();
    state.live.paused = true;
    state.live.inFlight = false;
    if (!wasLive) {
      startCamera();
      return;
    }
    // Troca de câmera durante a leitura: reabre e calibra de novo se necessário.
    try {
      setMode('requesting');
      setLoadingCopy('Trocando de câmera…', 'Reabrindo a prévia e o rastreamento dos dedos.');
      const stream = await getCameraStream();
      state.stream = stream;
      dom.video.srcObject = stream;
      await waitForVideoReady(dom.video);
      await dom.video.play();
      const track = stream.getVideoTracks()[0];
      const settings = track && typeof track.getSettings === 'function' ? track.getSettings() : {};
      if (settings.deviceId) state.currentCameraId = settings.deviceId;
      updateVideoGeometry();
      await refreshCameraList();
      const saved = loadSavedCalibration();
      if (saved) {
        state.calibration = cloneCal(saved);
        state.calibrationCorners = cornersFromCalibration(state.calibration);
        positionHandles();
        if (await tryEnterLive()) return;
      }
      state.calibration = cloneCal(DEFAULT_CALIBRATION);
      state.calibrationCorners = cornersFromCalibration(state.calibration);
      state.lastAddedEpoch = null;
      enterCalibrating(false);
    } catch (error) {
      showCameraError(cameraErrorTitle(error), cameraErrorMessage(error));
    }
  }

  // ------------------------------------------------------ websocket / frames

  function settleConfigure(ok, value) {
    const pending = state.pendingConfigure;
    if (!pending) return;
    state.pendingConfigure = null;
    clearTimeout(pending.timer);
    if (ok) pending.resolve(value);
    else pending.reject(value instanceof Error ? value : new Error(String(value || 'Falha ao configurar.')));
  }

  function handleSocketMessage(message) {
    if (!message || typeof message !== 'object') return;
    if (message.type === 'configured') {
      settleConfigure(true, message.overlay);
      return;
    }
    if (message.type === 'error') {
      if (state.pendingConfigure) {
        settleConfigure(false, new Error(message.message || 'Configuração recusada pelo servidor.'));
      } else if (state.mode === 'live' || state.mode === 'calibrating') {
        handleLiveFailure(message.message || 'O servidor local relatou um erro.');
      } else {
        toast(message.message || 'Erro no servidor local.');
      }
      return;
    }
    if (message.type === 'frame') {
      onFrameResult(message);
    }
  }

  function connectSocket() {
    if (state.ws && state.ws.readyState === WebSocket.OPEN && state.wsReady) return Promise.resolve();
    if (state.wsConnectPromise) return state.wsConnectPromise;
    state.wsConnectPromise = new Promise((resolve, reject) => {
      let settled = false;
      let socket;
      const protocol = window.location.protocol === 'https:' ? 'wss' : 'ws';
      try {
        socket = new WebSocket(`${protocol}://${window.location.host}/ws/stream`);
      } catch (error) {
        state.wsConnectPromise = null;
        reject(new Error('Não foi possível abrir a conexão com o servidor local.'));
        return;
      }
      state.ws = socket;
      state.wsReady = false;
      const fail = (error) => {
        if (settled) return;
        settled = true;
        state.wsConnectPromise = null;
        clearTimeout(timer);
        try {
          socket.close();
        } catch (closeError) {
          /* ignora */
        }
        if (state.ws === socket) {
          state.ws = null;
          state.wsReady = false;
        }
        reject(error);
      };
      const timer = setTimeout(() => fail(new Error('Tempo esgotado ao conectar ao servidor local.')), 7000);
      socket.onmessage = (event) => {
        let message;
        try {
          message = JSON.parse(event.data);
        } catch (error) {
          return;
        }
        if (message.type === 'hello') {
          state.wsReady = true;
          state.health = {
            ...state.health,
            model_ready: !!message.model_ready,
            model_error: message.error || null,
          };
          clearTimeout(timer);
          if (!settled) {
            settled = true;
            state.wsConnectPromise = null;
            resolve();
          }
          return;
        }
        handleSocketMessage(message);
      };
      socket.onerror = () => {
        if (!settled) fail(new Error('Não foi possível conectar ao servidor local.'));
      };
      socket.onclose = () => {
        clearTimeout(timer);
        if (state.ws === socket) {
          state.ws = null;
          state.wsReady = false;
          state.wsConnectPromise = null;
        }
        if (!settled) {
          settled = true;
          state.wsConnectPromise = null;
          reject(new Error('A conexão com o servidor local foi encerrada.'));
        }
        if (state.pendingConfigure) settleConfigure(false, new Error('A conexão com o servidor local foi encerrada.'));
        if (state.mode === 'live') handleLiveFailure('A conexão com o servidor local caiu. Verifique se o terminal ainda está rodando.');
      };
    });
    return state.wsConnectPromise;
  }

  async function configureSocket(calibration, tuningId) {
    await connectSocket();
    return new Promise((resolve, reject) => {
      const ws = state.ws;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        reject(new Error('Sem conexão com o servidor local.'));
        return;
      }
      if (state.pendingConfigure) {
        const previous = state.pendingConfigure;
        state.pendingConfigure = null;
        clearTimeout(previous.timer);
        previous.reject(new Error('Nova configuração substituiu a anterior.'));
      }
      const timer = setTimeout(() => {
        if (state.pendingConfigure && state.pendingConfigure.timer === timer) {
          state.pendingConfigure = null;
          reject(new Error('O servidor local não respondeu à configuração.'));
        }
      }, 9000);
      state.pendingConfigure = { resolve, reject, timer };
      ws.send(JSON.stringify({ type: 'configure', calibration, tuning: tuningId }));
    });
  }

  async function tryEnterLive() {
    if (!state.calibration) return false;
    showTransientLoading('Conferindo os pontos…', 'Validando a calibração do braço.');
    try {
      const overlay = await configureSocket(cloneCal(state.calibration), state.tuningId);
      if (state.mode !== 'requesting' && state.mode !== 'calibrating') return false;
      hideTransientLoading();
      state.overlay = overlay;
      state.live.runId += 1;
      state.lastAddedEpoch = null;
      state.lastHoldKey = null;
      state.lastDiagramKey = null;
      state.activeStable = null;
      state.live.inFlight = false;
      state.live.lastResult = null;
      saveCalibration(state.calibration);
      state.sessionMode = 'camera';
      state.live.paused = false;
      setMode('live');
      updateSessionChrome();
      renderChordPanel(initialLivePanel());
      renderFingerReadoutMessage('Braço calibrado. Toque um acorde e segure por um instante.');
      startLiveLoop();
      return true;
    } catch (error) {
      if (state.mode === 'requesting' || state.mode === 'calibrating') hideTransientLoading();
      return false;
    }
  }

  function handleLiveFailure(message) {
    if (state.mode !== 'live' && state.mode !== 'calibrating' && state.mode !== 'requesting') return;
    hideTransientLoading();
    showCameraError('Leitura interrompida', message || 'O servidor local parou de responder. Tente novamente.');
  }

  function startLiveLoop() {
    stopLiveLoop();
    if (state.mode !== 'live') return;
    state.live.paused = false;
    state.live.inFlight = false;
    state.live.lastResult = null;
    resetMiniCamUI();
    state.live.intervalId = setInterval(tickLive, TARGET_FRAME_MS);
    tickLive();
  }

  function stopLiveLoop() {
    if (state.live.intervalId) {
      clearInterval(state.live.intervalId);
      state.live.intervalId = null;
    }
    if (state.live.timeoutTimer) {
      clearTimeout(state.live.timeoutTimer);
      state.live.timeoutTimer = null;
    }
    state.live.inFlight = false;
  }

  function tickLive() {
    if (state.mode !== 'live' || state.live.paused || state.live.inFlight) return;
    if (!state.ws || state.ws.readyState !== WebSocket.OPEN || !state.wsReady) return;
    if (!state.calibration || !dom.video.videoWidth) return;
    sendLiveFrame();
  }

  function sendLiveFrame() {
    const video = dom.video;
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    if (!vw || !vh) return;
    const targetW = Math.min(960, vw);
    const targetH = Math.max(2, Math.round((targetW * vh) / vw / 2) * 2);
    let canvas = state.live.captureCanvas;
    if (!canvas) {
      canvas = document.createElement('canvas');
      state.live.captureCanvas = canvas;
      state.live.captureCtx = canvas.getContext('2d');
    }
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = state.live.captureCtx;
    try {
      ctx.drawImage(video, 0, 0, targetW, targetH);
    } catch (error) {
      return;
    }
    state.live.inFlight = true;
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          state.live.inFlight = false;
          return;
        }
        if (state.mode !== 'live' || state.live.paused || !state.ws || state.ws.readyState !== WebSocket.OPEN) {
          state.live.inFlight = false;
          return;
        }
        try {
          state.ws.send(blob);
        } catch (error) {
          state.live.inFlight = false;
          return;
        }
        clearTimeout(state.live.timeoutTimer);
        state.live.timeoutTimer = setTimeout(() => {
          if (state.mode === 'live' && state.live.inFlight) {
            state.live.inFlight = false;
            handleLiveFailure('O servidor local não respondeu aos últimos quadros. Tente novamente.');
          }
        }, MAX_FRAME_WAIT_MS);
      },
      'image/jpeg',
      0.72
    );
  }

  function onFrameResult(result) {
    state.live.inFlight = false;
    if (state.live.timeoutTimer) {
      clearTimeout(state.live.timeoutTimer);
      state.live.timeoutTimer = null;
    }
    if (state.mode !== 'live' || state.live.paused) return;
    state.live.lastResult = result;
    dom.hudLatency.textContent = `${Math.max(1, Math.round(Number(result.latency_ms) || 0))} ms`;
    drawLiveOverlay(result);
    updateMiniCamUI(result);

    if (result.stable) {
      state.activeStable = result.stable;
      if (result.stable.epoch !== state.lastAddedEpoch) {
        state.lastAddedEpoch = result.stable.epoch;
        addTabEvent({
          mode: 'camera',
          epoch: result.stable.epoch,
          shapeId: result.stable.id,
          name: result.stable.name,
          fullName: result.stable.full_name,
          frets: result.stable.frets,
          barre: result.stable.barre,
          confidence: result.stable.confidence,
        });
      }
    } else {
      state.activeStable = null;
    }

    renderChordPanel(panelFromFrame(result));
    renderFingerReadoutFromFrame(result);
  }

  // ------------------------------------------------------------ tuning swap

  async function onTuningChange() {
    const nextId = dom.tuningSelect.value;
    if (nextId === state.tuningId) return;
    const previousId = state.tuningId;
    const hadEvents = state.events.length > 0;

    if (state.mode === 'requesting') {
      dom.tuningSelect.value = previousId;
      return;
    }

    state.tuningId = nextId;
    saveTuningPreference(nextId);
    applyTuningChrome();

    if (state.mode === 'live') {
      state.live.paused = true;
      state.live.inFlight = false;
      try {
        const overlay = await configureSocket(cloneCal(state.calibration), nextId);
        state.overlay = overlay;
        state.live.runId += 1;
        state.events = [];
        state.lastAddedEpoch = null;
        state.lastHoldKey = null;
        state.lastDiagramKey = null;
        state.activeStable = null;
        state.animateTabId = null;
        state.sessionMode = 'camera';
        state.live.lastResult = null;
        resetMiniCamUI();
        dom.tabSheet.scrollTop = 0;
        renderTab();
        updateSessionChrome();
        state.live.paused = false;
        renderChordPanel(initialLivePanel());
        renderFingerReadoutMessage('Afinação alterada. Toque um acorde para começar de novo.');
        toast('Afinação alterada. A sessão foi limpa.');
        announce(`Afinação alterada para ${getTuning(nextId) ? getTuning(nextId).label : nextId}.`);
      } catch (error) {
        state.tuningId = previousId;
        saveTuningPreference(previousId);
        applyTuningChrome();
        state.live.paused = false;
        toast(`Não foi possível trocar a afinação: ${error.message || 'erro inesperado'}.`);
      }
      return;
    }

    if (state.mode === 'demo') {
      if (hadEvents) toast('Afinação alterada. Demonstração reiniciada.');
      await startDemo();
      return;
    }

    if (state.mode === 'calibrating') {
      if (state.calibratingFromLive) state.calibrationNeedsReconfigure = true;
      if (hadEvents) {
        state.events = [];
        state.animateTabId = null;
        state.lastAddedEpoch = null;
        state.sessionMode = 'camera';
        renderTab();
        updateSessionChrome();
        toast('Afinação alterada. A sessão anterior foi limpa.');
      } else {
        updateSessionChrome();
      }
      renderChordPanel(calibratingPanel());
      return;
    }

    // idle ou error
    if (hadEvents) {
      state.events = [];
      state.lastAddedEpoch = null;
      state.animateTabId = null;
      state.sessionMode = null;
      renderTab();
      updateSessionChrome();
      toast('Afinação alterada. A sessão anterior foi limpa.');
    } else {
      updateSessionChrome();
    }
    renderTab();
  }

  // ------------------------------------------------------------------ dialog

  function initHelpDialog() {
    if (!dom.helpDialog || typeof dom.helpDialog.showModal !== 'function') return;
    dom.helpOpen.addEventListener('click', () => {
      if (!dom.helpDialog.open) dom.helpDialog.showModal();
    });
    const close = () => {
      if (dom.helpDialog.open) dom.helpDialog.close();
    };
    dom.helpClose.addEventListener('click', close);
    dom.helpDone.addEventListener('click', close);
    dom.helpDialog.addEventListener('click', (event) => {
      if (event.target === dom.helpDialog) close();
    });
  }

  // ------------------------------------------------------------------ events

  function bindEvents() {
    dom.btnStartCamera.addEventListener('click', () => startCamera());
    dom.btnStartDemo.addEventListener('click', () => startDemo());
    dom.btnSkipCamera.addEventListener('click', () => {
      if (state.mode === 'requesting') startDemo();
    });
    dom.miniCamToggle.addEventListener('click', () => toggleMiniCam());
    dom.btnRetryCamera.addEventListener('click', () => startCamera());
    dom.btnErrorDemo.addEventListener('click', () => startDemo());
    dom.btnStopCamera.addEventListener('click', () => stopCamera());
    dom.btnExitDemo.addEventListener('click', () => exitDemo());
    dom.btnRecalibrate.addEventListener('click', () => {
      if (state.mode !== 'live') return;
      stopLiveLoop();
      state.live.paused = true;
      enterCalibrating(true);
    });
    dom.btnConfirmCalibration.addEventListener('click', () => handleConfirmCalibrationClick());
    dom.btnCancelCalibration.addEventListener('click', () => cancelCalibration());
    dom.btnBackCorners.addEventListener('click', () => backToCorners());
    dom.btnFlipNut.addEventListener('click', () => flipCalibrationReview('nut'));
    dom.btnFlipStrings.addEventListener('click', () => flipCalibrationReview('strings'));
    dom.btnApplyCalibration.addEventListener('click', () => applyCalibration());
    dom.btnUndo.addEventListener('click', () => undoLastEvent());
    dom.btnClear.addEventListener('click', () => clearSessionByUser());
    dom.btnCopy.addEventListener('click', () => copyAscii());
    dom.btnDownload.addEventListener('click', () => downloadAscii());
    dom.tuningSelect.addEventListener('change', () => onTuningChange());
    dom.cameraSelect.addEventListener('change', () => switchCamera(dom.cameraSelect.value));
    dom.tabSheet.addEventListener('scroll', updateScrollHint, { passive: true });

    window.addEventListener('resize', () => {
      clearTimeout(state.resizeTimer);
      state.resizeTimer = setTimeout(() => {
        if (state.events.length) renderTab({ preserveScroll: true });
        if (state.mode === 'demo' && state.demoOverlay) {
          drawStaticDemoScene(state.demoOverlay);
          scheduleDemoOverlayFrames(60);
        }
        updateScrollHint();
      }, 140);
    });

    document.addEventListener('visibilitychange', () => {
      if (document.hidden && state.mode === 'live') {
        // Não mantém quadros em segundo plano; o servidor libera o acorde após ~1 s.
        state.live.paused = true;
      } else if (!document.hidden && state.mode === 'live' && !state.calibrationDrag) {
        state.live.paused = false;
        state.live.inFlight = false;
        state.live.lastResult = null;
        state.activeStable = null;
        startLiveLoop();
      }
    });
  }

  // -------------------------------------------------------------------- init

  async function init() {
    cacheDom();
    initCalibrationHandles();
    initHelpDialog();
    bindEvents();
    state.tuningId = loadTuningPreference();
    applyTuningChrome();
    setMode('idle');
    renderChordDiagram(null);
    renderChordPanel(defaultIdlePanel());
    renderFingerReadoutMessage('Os dedos reconhecidos no braço aparecem aqui.');
    renderTab();
    updateSessionChrome();

    const [healthResult, tuningsResult] = await Promise.allSettled([
      fetchJSON('/api/health'),
      fetchJSON('/api/tunings'),
    ]);
    if (healthResult.status === 'fulfilled') {
      state.health = healthResult.value;
    } else {
      state.health = { model_ready: false, model_error: 'Servidor local não respondeu.' };
    }
    if (tuningsResult.status === 'fulfilled' && Array.isArray(tuningsResult.value.tunings) && tuningsResult.value.tunings.length) {
      state.tunings = tuningsResult.value.tunings;
    }
    const available = tuningList();
    if (!available.some((tuning) => tuning.id === state.tuningId)) state.tuningId = 'standard';
    applyTuningChrome();
    updateSessionChrome();
    refreshCameraList();

    if (navigator.mediaDevices && typeof navigator.mediaDevices.addEventListener === 'function') {
      navigator.mediaDevices.addEventListener('devicechange', () => {
        refreshCameraList();
      });
    }

    // Pede o uso da câmera assim que a página abre; o navegador mostra o aviso de permissão.
    setTimeout(() => {
      if (state.mode !== 'idle') return;
      if (!state.health || !state.health.model_ready) {
        showCameraError(
          'Leitura de mãos indisponível',
          'O servidor local não carregou o leitor de mãos do MediaPipe. Reinstale as dependências ou verifique o arquivo hand_landmarker.task e reinicie o AcordeCam.'
        );
        return;
      }
      startCamera();
    }, 240);

    if (document.fonts && document.fonts.ready && typeof document.fonts.ready.then === 'function') {
      document.fonts.ready.then(() => {
        if (state.mode === 'demo' && state.demoOverlay && state.demo.active) {
          drawStaticDemoScene(state.demoOverlay);
          scheduleDemoOverlayFrames(60);
        }
      });
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init, { once: true });
  } else {
    init();
  }
})();
