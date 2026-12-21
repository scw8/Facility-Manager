// 소리: 파일 없이 Web Audio로 합성한다. 배경음악은 없고 환경음과 효과음만 있다.
//
// 게임 코드는 소리를 직접 부르지 않는다. 매 프레임 updateAudio(state, world, dt)가
// 상태가 바뀐 것(맵 이동, 태그 개수, 순찰 이벤트, 경고 메시지 등)을 보고 알맞은 소리를 낸다.
// 브라우저는 사용자가 처음 키를 누르거나 화면을 누른 뒤에만 소리를 허락한다.

const MUTE_KEY = 'facility-manager-muted';
const MASTER_VOLUME = 1.0; // 예전 0.55. 압축기가 큰 소리를 눌러 줘서 깨지지 않는다
const ALERT_COLOR = '#ff8a6a';

let ac = null;
let master = null;
let noiseBuffer = null;
let ambient = null;
let muted = readMuted();

function readMuted() {
  try {
    return localStorage.getItem(MUTE_KEY) === '1';
  } catch {
    return false;
  }
}

export const isMuted = () => muted;

export function toggleMute() {
  muted = !muted;
  try {
    localStorage.setItem(MUTE_KEY, muted ? '1' : '0');
  } catch {
    // 저장 못 해도 이번 판에는 적용된다
  }
  if (master) master.gain.setTargetAtTime(muted ? 0 : MASTER_VOLUME, ac.currentTime, 0.05);
  return muted;
}

// 처음 키보드·터치 입력이 들어오면 오디오를 켠다
function unlock() {
  if (!ac) {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    ac = new Ctx();
    master = ac.createGain();
    master.gain.value = muted ? 0 : MASTER_VOLUME;
    // 여러 소리가 겹쳐도 찢어지지 않게 압축기를 거친다
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    const makeup = ac.createGain();
    makeup.gain.value = 1.6;
    master.connect(comp).connect(makeup).connect(ac.destination);
    noiseBuffer = ac.createBuffer(1, ac.sampleRate * 2, ac.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    ambient = createAmbient();
  }
  if (ac.state === 'suspended') ac.resume();
}
for (const type of ['keydown', 'pointerdown']) window.addEventListener(type, unlock, true);

// ----- 소리 재료 -----

function out(pan = 0) {
  if (!pan || !ac.createStereoPanner) return master;
  const p = ac.createStereoPanner();
  p.pan.value = pan;
  p.connect(master);
  return p;
}

// 음 하나: 짧게 올라갔다 사라진다. slide면 끝 음까지 미끄러진다
function tone({ freq, type = 'sine', dur = 0.15, vol = 0.2, attack = 0.005, slide, when = 0, pan = 0 }) {
  const t = ac.currentTime + when;
  const osc = ac.createOscillator();
  const gain = ac.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  if (slide) osc.frequency.exponentialRampToValueAtTime(slide, t + dur);
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(gain).connect(out(pan));
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

// 잡음 한 덩이: 필터로 색을 입힌다 (발소리, 쿵, 지지직, 속삭임)
function noise({ dur = 0.1, vol = 0.2, filter = 'lowpass', freq = 1000, q = 1, slide, attack = 0.004, when = 0, pan = 0 }) {
  const t = ac.currentTime + when;
  const src = ac.createBufferSource();
  src.buffer = noiseBuffer;
  const f = ac.createBiquadFilter();
  f.type = filter;
  f.frequency.setValueAtTime(freq, t);
  if (slide) f.frequency.exponentialRampToValueAtTime(slide, t + dur);
  f.Q.value = q;
  const gain = ac.createGain();
  gain.gain.setValueAtTime(0.0001, t);
  gain.gain.exponentialRampToValueAtTime(vol, t + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(gain).connect(out(pan));
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.02);
}

// ----- 효과음 -----

const SFX = {
  click: () => tone({ freq: 1100, type: 'square', dur: 0.03, vol: 0.05 }),
  select: () => tone({ freq: 700, type: 'square', dur: 0.025, vol: 0.035 }),
  tag: () => {
    tone({ freq: 1760, type: 'square', dur: 0.09, vol: 0.08 });
    tone({ freq: 2350, type: 'square', dur: 0.12, vol: 0.07, when: 0.1 });
  },
  tagBad: () => tone({ freq: 140, type: 'sawtooth', dur: 0.45, vol: 0.12 }),
  alert: () => {
    tone({ freq: 880, type: 'square', dur: 0.08, vol: 0.06 });
    tone({ freq: 880, type: 'square', dur: 0.08, vol: 0.06, when: 0.14 });
  },
  door: () => {
    noise({ dur: 0.25, vol: 0.25, freq: 400, slide: 120 });
    tone({ freq: 90, dur: 0.3, vol: 0.25, slide: 50 });
  },
  done: () => {
    tone({ freq: 660, type: 'triangle', dur: 0.12, vol: 0.1 });
    tone({ freq: 990, type: 'triangle', dur: 0.2, vol: 0.1, when: 0.1 });
  },
  step: (echo) => {
    noise({ dur: 0.07, vol: 0.09, freq: 700 + Math.random() * 300 });
    tone({ freq: 85, dur: 0.08, vol: 0.06 });
    if (echo) noise({ dur: 0.08, vol: 0.025, freq: 600, when: 0.14 });
  },
  ratchet: () => noise({ dur: 0.03, vol: 0.06, filter: 'bandpass', freq: 3000, q: 4 }),
  drill: () => tone({ freq: 380 + Math.random() * 40, type: 'sawtooth', dur: 0.14, vol: 0.03 }),
  drip: (vol) => tone({ freq: 1500, dur: 0.09, vol: 0.12 * vol, slide: 700 }),
  // 민원 전화: 따르르릉 (두 음을 빠르게 번갈아)
  phone: (vol) => {
    for (let i = 0; i < 14; i++) tone({ freq: i % 2 ? 1280 : 1020, type: 'square', dur: 0.035, vol: 0.05 * vol, when: i * 0.04 });
  },
  // 순찰
  powerDown: () => tone({ freq: 240, type: 'sawtooth', dur: 1.2, vol: 0.09, slide: 30 }),
  powerUp: () => tone({ freq: 60, type: 'sawtooth', dur: 0.5, vol: 0.06, slide: 120 }),
  stalker: () => {
    const pan = Math.random() < 0.5 ? -0.8 : 0.8;
    noise({ dur: 0.09, vol: 0.07, freq: 500, pan });
    tone({ freq: 70, dur: 0.1, vol: 0.05, pan });
  },
  whisper: () => {
    // 두 음절처럼 들리게 대역 잡음을 두 번 흔든다
    const pan = Math.random() * 1.6 - 0.8;
    noise({ dur: 0.35, vol: 0.12, filter: 'bandpass', freq: 900, q: 6, slide: 1400, attack: 0.08, pan });
    noise({ dur: 0.45, vol: 0.1, filter: 'bandpass', freq: 1300, q: 6, slide: 700, attack: 0.1, when: 0.38, pan });
  },
  ding: () => {
    tone({ freq: 1318, dur: 1.4, vol: 0.09 });
    tone({ freq: 1046, dur: 1.6, vol: 0.08, when: 0.35 });
    noise({ dur: 1.0, vol: 0.05, freq: 200, when: 0.6, attack: 0.3 });
  },
  radio: () => {
    for (let i = 0; i < 6; i++) noise({ dur: 0.07, vol: 0.08, filter: 'bandpass', freq: 1800 + Math.random() * 800, q: 2, when: i * 0.09 });
  },
  stinger: () => {
    for (const f of [110, 116.5, 155.6, 233]) tone({ freq: f, type: 'sawtooth', dur: 1.6, vol: 0.05, attack: 0.3 });
    noise({ dur: 1.4, vol: 0.06, freq: 3000, slide: 300, attack: 0.25 });
  },
  heartbeat: () => {
    tone({ freq: 55, dur: 0.16, vol: 0.22 });
    tone({ freq: 50, dur: 0.18, vol: 0.16, when: 0.22 });
  },
  // 귀신 깜짝 연출: 날카로운 비명 + 낮은 충격음
  scream: () => {
    for (const f of [880, 932, 1245]) tone({ freq: f, type: 'sawtooth', dur: 0.9, vol: 0.09, slide: f * 0.6, attack: 0.005 });
    noise({ dur: 0.8, vol: 0.3, freq: 4000, slide: 800, attack: 0.003 });
    tone({ freq: 60, dur: 0.6, vol: 0.35, slide: 30 });
  },
  // 기둥 쪽에서 숫자 세는 아이 목소리 (속삭임 세 번)
  count: () => {
    for (let i = 0; i < 3; i++) {
      noise({ dur: 0.28, vol: 0.09, filter: 'bandpass', freq: 1600 + i * 120, q: 8, attack: 0.05, when: i * 0.55, pan: 0.5 });
    }
  },
  // 바닥 종이가 바스락거리는 소리
  rustle: (vol) => {
    noise({ dur: 0.12, vol: 0.06 * vol, filter: 'highpass', freq: 3000, attack: 0.01 });
    noise({ dur: 0.1, vol: 0.05 * vol, filter: 'highpass', freq: 4200, attack: 0.01, when: 0.13 });
  },
  faint: () => {
    tone({ freq: 200, type: 'sawtooth', dur: 2.5, vol: 0.08, slide: 25, attack: 0.2 });
    noise({ dur: 2.5, vol: 0.08, freq: 800, slide: 60, attack: 0.4 });
  },
};

// 게임 쪽에서 바로 내는 효과음 (귀신 깜짝 연출 등)
export function playSfx(name) {
  if (ac?.state === 'running') SFX[name]?.();
}

// ----- 환경음: 형광등 웅웅, 환기 소음 -----

function createAmbient() {
  const hum = ac.createOscillator();
  hum.type = 'sawtooth';
  hum.frequency.value = 120;
  const humFilter = ac.createBiquadFilter();
  humFilter.type = 'lowpass';
  humFilter.frequency.value = 500;
  const humGain = ac.createGain();
  humGain.gain.value = 0;
  hum.connect(humFilter).connect(humGain).connect(master);
  hum.start();

  const air = ac.createBufferSource();
  air.buffer = noiseBuffer;
  air.loop = true;
  const airFilter = ac.createBiquadFilter();
  airFilter.type = 'lowpass';
  airFilter.frequency.value = 180;
  const airGain = ac.createGain();
  airGain.gain.value = 0;
  air.connect(airFilter).connect(airGain).connect(master);
  air.start();

  return { humGain, airGain, airFilter };
}

function setAmbient(hum, air, airFreq) {
  const t = ac.currentTime;
  ambient.humGain.gain.setTargetAtTime(hum, t, 0.4);
  ambient.airGain.gain.setTargetAtTime(air, t, 0.6);
  ambient.airFilter.frequency.setTargetAtTime(airFreq, t, 0.6);
}

// ----- 상태를 보고 소리 내기 -----

const last = {};
const timers = { step: 0, drip: 0, heart: 0, whisper: 0, stalker: 0, work: 0, phone: 0, rustle: 0 };

const isUnderground = (mapId) => /^b\d/.test(mapId);

export function updateAudio(state, world, dt) {
  if (!ac || ac.state !== 'running') return;
  const patrol = state.patrol;
  const patrolHere = patrol?.active && /^b[23]/.test(state.mapId);

  // 환경음: 지하는 환기 소음이 크고, 순찰 중엔 형광등이 거의 꺼져 웅웅거림 대신 낮은 울림
  if (state.screen && !['note', 'storage', 'inspect', 'diagnose', 'talk', 'call', 'map'].includes(state.screen)) setAmbient(0, 0.01, 150);
  else if (patrolHere && patrol.event?.type === 'guard' && patrol.event.phase !== 'steps') setAmbient(0, 0, 60); // 돌아보기 전의 정적
  else if (patrolHere) setAmbient(0.004, 0.09, 90);
  else if (isUnderground(state.mapId)) setAmbient(0.012, 0.05, 200);
  else if (state.mapId === 'home') setAmbient(0, 0.008, 300);
  else setAmbient(0.008, 0.015, 250);

  // 화면 전환·메뉴
  if (last.screen !== undefined && state.screen !== last.screen && state.screen) SFX.click();
  if (state.screen && last.menuIndex !== undefined && state.menuIndex !== last.menuIndex) SFX.select();
  last.screen = state.screen;
  last.menuIndex = state.menuIndex;

  // 자전거 벨 (탈 때)
  if (state.riding && last.riding === false) {
    tone({ freq: 2100, dur: 0.25, vol: 0.06 });
    tone({ freq: 2100, dur: 0.3, vol: 0.05, when: 0.18 });
  }
  last.riding = !!state.riding;

  // 맵 이동 (문 소리)
  if (last.mapId && state.mapId !== last.mapId) SFX.door();
  last.mapId = state.mapId;

  // 경고 메시지
  const msg = state.effects.message;
  if (msg !== last.message && state.effects.messageTimer > 0 && state.effects.messageColor === ALERT_COLOR) SFX.alert();
  last.message = msg;

  // 수리 완료
  const repairs = state.shift?.repairs ?? 0;
  if (last.repairs !== undefined && repairs > last.repairs) SFX.done();
  last.repairs = repairs;

  if (state.screen) return;

  // 발소리: 0.9칸마다. 지하에서는 울린다
  const walked = state.player.walked;
  if (last.walked !== undefined && walked - last.walked > 0) timers.step += walked - last.walked;
  last.walked = walked;
  if (state.riding) {
    // 자전거: 발소리 대신 체인 도는 소리
    if (timers.step >= 2.2) {
      timers.step = 0;
      SFX.ratchet();
      noise({ dur: 0.12, vol: 0.03, freq: 300 });
    }
  } else if (timers.step >= 0.9) {
    timers.step = 0;
    SFX.step(isUnderground(state.mapId));
  }

  // 작업 소리 (전동드릴이 있으면 윙)
  if (state.work) {
    timers.work -= dt;
    if (timers.work <= 0) {
      timers.work = 0.13;
      if (state.owned?.includes('drill')) SFX.drill();
      else SFX.ratchet();
    }
  }

  // 근처 누수 물방울
  const map = world.getMap(state.mapId);
  let nearest = Infinity;
  for (const obj of map.objects.values()) {
    if (obj.type === 'leak') nearest = Math.min(nearest, Math.hypot(obj.x + 0.5 - state.player.x, obj.y + 0.5 - state.player.y));
  }
  timers.drip -= dt;
  if (nearest < 10 && timers.drip <= 0) {
    timers.drip = 0.6 + Math.random() * 0.5;
    SFX.drip(1 - nearest / 10);
  }

  // 민원 전화벨: 사무실에서는 크게, 사무실 밖에서는 울리기 시작할 때만 (알림 메시지와 함께)
  if (state.complaint?.status === 'ringing' && state.mapId === 'office') {
    timers.phone -= dt;
    if (timers.phone <= 0) {
      timers.phone = 1.6;
      SFX.phone(1);
    }
  }

  // 순찰 태그
  const tagged = patrol?.tagged.length ?? 0;
  if (last.tagged !== undefined && tagged > last.tagged) SFX.tag();
  last.tagged = tagged;

  // 규칙 위반, 검은 형체, 기절
  const violations = patrol?.violations ?? 0;
  if (last.violations !== undefined && violations > last.violations) {
    SFX.tagBad();
    if (violations >= 3) SFX.faint();
  }
  last.violations = violations;
  // 등 뒤의 경비·기둥 뒤 아이는 조용히 나타난다 (돌아볼 때 비명)
  const figure = !!patrol?.figure && !patrol.figure.keep && !patrol.figure.peek;
  if (figure && !last.figure) SFX.stinger();
  last.figure = figure;

  // 순찰 이벤트 시작·진행
  const ev = patrol?.event;
  const evType = ev?.type ?? null;
  if (evType !== last.evType) {
    if (evType === 'blackout') SFX.powerDown();
    if (last.evType === 'blackout') SFX.powerUp();
    if (evType === 'elevator') SFX.ding();
    if (evType === 'call') timers.whisper = 0;
  }
  last.evType = evType;
  const radio = !!patrol?.radio;
  if (radio && !last.radio) SFX.radio();
  last.radio = radio;

  if (evType === 'call' && !ev.violated) {
    timers.whisper -= dt;
    if (timers.whisper <= 0) {
      timers.whisper = 1.6;
      SFX.whisper();
    }
  }
  // 경비 귀신: 등 뒤에서 따라오는 발소리
  if (evType === 'guard' && ev.phase === 'steps') {
    timers.stalker -= dt;
    if (timers.stalker <= 0) {
      timers.stalker = 0.5;
      noise({ dur: 0.08, vol: 0.1, freq: 600 });
      tone({ freq: 80, dur: 0.09, vol: 0.07 });
    }
  }
  if (evType === 'blackout') {
    timers.stalker -= dt;
    if (timers.stalker <= 0) {
      timers.stalker = 0.55;
      SFX.stalker();
    }
  }

  // 바닥에 떨어진 수첩 쪽지 근처: 바스락
  const drop = state.story?.drop;
  if (drop && drop.mapId === state.mapId) {
    const dist = Math.hypot(drop.x - state.player.x, drop.y - state.player.y);
    timers.rustle -= dt;
    if (dist < 5 && timers.rustle <= 0) {
      timers.rustle = 2.2 + Math.random();
      SFX.rustle(1 - dist / 6);
    }
  }

  // 심장 소리: 스트레스가 높거나 순찰 중 규칙을 어겼을 때
  const stress = state.stats.stress;
  if (stress >= 70 || (patrolHere && violations > 0)) {
    timers.heart -= dt;
    if (timers.heart <= 0) {
      timers.heart = 60 / (60 + Math.max(stress, 50) * 0.6);
      SFX.heartbeat();
    }
  }
}

// 개발용: 오디오가 켜졌는지
export const audioStatus = () => ac?.state ?? 'locked';
