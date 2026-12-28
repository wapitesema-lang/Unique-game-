import { getBallAudioGain, getBallAudioUrl } from './ballAudioMap';

export type VoiceMode = 'caller' | 'muted';

export function normalizeVoiceMode(raw: unknown): VoiceMode {
  return raw === 'muted' ? 'muted' : 'caller';
}

interface CachedAudioAsset {
  buffer: AudioBuffer | null;
  trimStartSec: number;
  gainMultiplier: number;
  audioUrl: string;
  htmlAudio: HTMLAudioElement | null;
}

interface ActiveVoice {
  source: AudioBufferSourceNode;
  gain: GainNode;
}

let sharedAudioCtx: AudioContext | null = null;
let graphInputNode: AudioNode | null = null;
let compressorNode: DynamicsCompressorNode | null = null;
let masterGainNode: GainNode | null = null;
let limiterNode: DynamicsCompressorNode | null = null;
const activeVoices = new Set<ActiveVoice>();
let activeHtmlAudio: HTMLAudioElement | null = null;
let lastSyncTriggered: { ballNumber: number; at: number } | null = null;

const assetCache = new Map<number, CachedAudioAsset>();
const rawBytesCache = new Map<number, ArrayBuffer>();
const inflightCache = new Map<number, Promise<CachedAudioAsset | null>>();

function getAudioGraph(): {
  ctx: AudioContext;
  destination: AudioNode;
} | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  if (!sharedAudioCtx) {
    sharedAudioCtx = new AudioCtx({ latencyHint: 'interactive' });

    // Gentle sub-rumble filter protects speakers while preserving calm vocal warmth
    const highPass = sharedAudioCtx.createBiquadFilter();
    highPass.type = 'highpass';
    highPass.frequency.value = 55;
    highPass.Q.value = 0.6;

    // Gentle +2.3 dB loudness lift so voices carry clearly while staying calm and clean
    masterGainNode = sharedAudioCtx.createGain();
    masterGainNode.gain.value = 1.3;

    // Transparent safety peak guard only (prevents clipping on occasional peaks)
    limiterNode = sharedAudioCtx.createDynamicsCompressor();
    limiterNode.threshold.value = -0.8;
    limiterNode.knee.value = 5;
    limiterNode.ratio.value = 12;
    limiterNode.attack.value = 0.002;
    limiterNode.release.value = 0.08;

    compressorNode = null;

    highPass.connect(masterGainNode);
    masterGainNode.connect(limiterNode);
    limiterNode.connect(sharedAudioCtx.destination);

    graphInputNode = highPass;
  }

  return {
    ctx: sharedAudioCtx,
    destination: graphInputNode ?? masterGainNode ?? sharedAudioCtx.destination,
  };
}

/**
 * Computes an active-speech RMS makeup gain so all 75 recordings play at a
 * consistent, loud, clear level regardless of original recording volume.
 */
function computeNormalizedGain(
  buffer: AudioBuffer,
  trimStartSec: number,
  maxGain = 2.4
): number {
  try {
    const sampleRate = buffer.sampleRate || 44100;
    const channelCount = Math.max(1, buffer.numberOfChannels);
    const channels = Array.from({ length: channelCount }, (_, idx) => buffer.getChannelData(idx));
    const startSample = Math.max(0, Math.min(buffer.length - 1, Math.floor(trimStartSec * sampleRate)));
    // Step by 4 samples for fast analysis on mobile devices
    const step = 4;
    let sumSqActive = 0;
    let activeCount = 0;
    let peak = 0;
    const activeThreshold = 0.015;

    for (let i = startSample; i < buffer.length; i += step) {
      let framePeak = 0;
      let frameEnergy = 0;
      for (let ch = 0; ch < channelCount; ch++) {
        const s = channels[ch][i];
        const a = Math.abs(s);
        if (a > framePeak) framePeak = a;
        frameEnergy += s * s;
      }
      if (framePeak > peak) peak = framePeak;
      if (framePeak >= activeThreshold) {
        sumSqActive += frameEnergy / channelCount;
        activeCount++;
      }
    }

    if (activeCount < 16 || peak < 0.005) return 1.0;

    const activeRms = Math.sqrt(sumSqActive / activeCount);
    const targetRms = 0.22;
    const rmsGain = targetRms / Math.max(activeRms, 0.01);
    const peakCeiling = 1.35 / Math.max(peak, 0.05);
    const rawGain = Math.min(rmsGain, peakCeiling);
    return Math.max(0.72, Math.min(maxGain, rawGain));
  } catch {
    return 1.0;
  }
}

/**
 * Scans across all audio channels in 5ms windows to skip any dead-air padding at
 * the start of the recording without clipping the opening consonant/vowel.
 */
function findAudioStartOffset(buffer: AudioBuffer): number {
  try {
    const sampleRate = buffer.sampleRate || 44100;
    const channelCount = Math.max(1, buffer.numberOfChannels);
    const channels = Array.from({ length: channelCount }, (_, idx) => buffer.getChannelData(idx));
    const maxScanSamples = Math.min(buffer.length, Math.floor(sampleRate * 1.8));
    const windowSize = Math.max(64, Math.floor(sampleRate * 0.005));
    const peakThreshold = 0.012;
    const preRollSec = 0.018;

    for (let start = 0; start + windowSize <= maxScanSamples; start += windowSize) {
      let blockPeak = 0;
      for (let ch = 0; ch < channelCount; ch++) {
        const data = channels[ch];
        for (let i = start; i < start + windowSize; i++) {
          const v = Math.abs(data[i]);
          if (v > blockPeak) blockPeak = v;
        }
      }

      if (blockPeak >= peakThreshold) {
        const detectedSec = start / sampleRate;
        const offsetSec = Math.max(0, detectedSec - preRollSec);
        return offsetSec < Math.max(0, buffer.duration - 0.15) ? offsetSec : 0;
      }
    }
  } catch {
    // Fallback to beginning of buffer
  }
  return 0;
}

export function unlockCallerAudio(): void {
  const graph = getAudioGraph();
  if (!graph) return;
  if (graph.ctx.state === 'suspended') {
    graph.ctx.resume().catch(() => {
      // Ignore resume errors until user gesture
    });
  }
}

export function stopCallerAudio(): void {
  const ctx = sharedAudioCtx;
  const now = ctx ? ctx.currentTime : 0;

  for (const voice of activeVoices) {
    try {
      if (ctx) {
        voice.gain.gain.cancelScheduledValues(now);
        voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
        voice.gain.gain.linearRampToValueAtTime(0.0001, now + 0.022);
        voice.source.stop(now + 0.025);
      } else {
        voice.source.stop();
        voice.source.disconnect();
        voice.gain.disconnect();
      }
    } catch {
      // Voice already ended
    }
  }
  activeVoices.clear();

  if (activeHtmlAudio) {
    try {
      activeHtmlAudio.pause();
      activeHtmlAudio.currentTime = 0;
    } catch {
      // Ignore audio pause errors
    }
    activeHtmlAudio = null;
  }
}

function createPreloadedHtmlAudio(audioUrl: string): HTMLAudioElement | null {
  if (typeof Audio === 'undefined') return null;
  try {
    const audio = new Audio(audioUrl);
    audio.preload = 'auto';
    audio.load();
    return audio;
  } catch {
    return null;
  }
}

async function decodeFromBytes(
  bytes: ArrayBuffer,
  normalize = false,
  maxGain = 1.15
): Promise<{ buffer: AudioBuffer | null; trimStartSec: number; gainMultiplier: number }> {
  const graph = getAudioGraph();
  if (!graph) return { buffer: null, trimStartSec: 0, gainMultiplier: 1.0 };

  try {
    // Copy the ArrayBuffer before decodeAudioData because decodeAudioData detaches its input
    const buffer = await graph.ctx.decodeAudioData(bytes.slice(0));
    const trimStartSec = findAudioStartOffset(buffer);
    // Pre-mastered caller clips are already matched to -15.0 LUFS; leave gain at unity (1.0)
    const gainMultiplier = normalize ? computeNormalizedGain(buffer, trimStartSec, maxGain) : 1.0;
    return { buffer, trimStartSec, gainMultiplier };
  } catch {
    return { buffer: null, trimStartSec: 0, gainMultiplier: 1.0 };
  }
}

function dataUriToArrayBuffer(dataUri: string): ArrayBuffer | null {
  try {
    const commaIdx = dataUri.indexOf(',');
    if (commaIdx === -1) return null;
    const base64 = dataUri.slice(commaIdx + 1);
    const binary = window.atob(base64);
    const len = binary.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes.buffer;
  } catch {
    return null;
  }
}

async function readAudioBytes(audioUrl: string): Promise<ArrayBuffer | null> {
  if (audioUrl.startsWith('data:')) {
    return dataUriToArrayBuffer(audioUrl);
  }
  const res = await fetch(audioUrl, { cache: 'force-cache' });
  if (!res.ok) return null;
  return res.arrayBuffer();
}

async function fetchAndDecodeBall(ballNumber: number): Promise<CachedAudioAsset | null> {
  const audioUrl = getBallAudioUrl(ballNumber);
  if (!audioUrl) return null;
  const targetGain = getBallAudioGain(ballNumber);

  const existing = assetCache.get(ballNumber);
  if (existing) {
    if (!existing.buffer) {
      const bytes = rawBytesCache.get(ballNumber);
      if (bytes) {
        const decoded = await decodeFromBytes(bytes);
        if (decoded.buffer) {
          existing.buffer = decoded.buffer;
          existing.trimStartSec = decoded.trimStartSec;
          existing.gainMultiplier = targetGain;
        }
      }
    }
    return existing;
  }

  const inflight = inflightCache.get(ballNumber);
  if (inflight) return inflight;

  const promise = (async (): Promise<CachedAudioAsset | null> => {
    try {
      let bytes = rawBytesCache.get(ballNumber);
      if (!bytes) {
        const loaded = await readAudioBytes(audioUrl);
        if (!loaded) return null;
        bytes = loaded;
        rawBytesCache.set(ballNumber, bytes);
      }

      const { buffer, trimStartSec } = await decodeFromBytes(bytes);
      const htmlAudio = buffer ? null : createPreloadedHtmlAudio(audioUrl);

      const asset: CachedAudioAsset = {
        buffer,
        trimStartSec,
        gainMultiplier: targetGain,
        audioUrl,
        htmlAudio,
      };
      assetCache.set(ballNumber, asset);
      return asset;
    } catch {
      const htmlAudio = createPreloadedHtmlAudio(audioUrl);
      if (!htmlAudio) return null;
      const fallbackAsset: CachedAudioAsset = {
        buffer: null,
        trimStartSec: 0,
        gainMultiplier: targetGain,
        audioUrl,
        htmlAudio,
      };
      assetCache.set(ballNumber, fallbackAsset);
      return fallbackAsset;
    } finally {
      inflightCache.delete(ballNumber);
    }
  })();

  inflightCache.set(ballNumber, promise);
  return promise;
}

export async function prepareBallCall(
  ballNumber: number,
  voiceMode: VoiceMode,
  timeoutMs = 3500
): Promise<void> {
  if (voiceMode === 'muted') return;
  const cached = assetCache.get(ballNumber);
  if (cached?.buffer || cached?.htmlAudio) return;

  await Promise.race([
    fetchAndDecodeBall(ballNumber),
    new Promise<void>((resolve) => window.setTimeout(resolve, timeoutMs)),
  ]);
}

function playAssetBufferSync(asset: CachedAudioAsset): boolean {
  const graph = getAudioGraph();
  if (!graph || !asset.buffer) return false;

  try {
    if (graph.ctx.state === 'suspended') {
      void graph.ctx.resume();
    }

    const source = graph.ctx.createBufferSource();
    const gain = graph.ctx.createGain();
    source.buffer = asset.buffer;

    const now = graph.ctx.currentTime;
    const targetGain = asset.gainMultiplier > 0 ? asset.gainMultiplier : 1;
    // Gentle 8ms fade-in prevents any zero-crossing click when starting trimmed audio
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.linearRampToValueAtTime(targetGain, now + 0.008);

    source.connect(gain);
    gain.connect(graph.destination);

    const voice: ActiveVoice = { source, gain };
    activeVoices.add(voice);

    source.onended = () => {
      activeVoices.delete(voice);
      try {
        source.disconnect();
        gain.disconnect();
      } catch {
        // Already disconnected
      }
    };

    source.start(now, asset.trimStartSec);
    return true;
  } catch {
    return false;
  }
}

function playHtmlAssetSync(asset: CachedAudioAsset): boolean {
  try {
    const audio = asset.htmlAudio ?? new Audio(asset.audioUrl);
    audio.volume = Math.max(0.1, Math.min(1, (asset.gainMultiplier > 0 ? asset.gainMultiplier : 1) * 1.3));
    audio.currentTime = asset.trimStartSec;
    activeHtmlAudio = audio;
    const playPromise = audio.play();
    if (playPromise && typeof playPromise.catch === 'function') {
      playPromise.catch(() => {
        // Ignore browser autoplay rejection if ungestured
      });
    }
    return true;
  } catch {
    return false;
  }
}

export function playPreparedBallSync(ballNumber: number, voiceMode: VoiceMode): boolean {
  if (voiceMode === 'muted') return false;
  const asset = assetCache.get(ballNumber);
  if (!asset) return false;

  stopCallerAudio();
  unlockCallerAudio();

  if (playAssetBufferSync(asset) || playHtmlAssetSync(asset)) {
    lastSyncTriggered = { ballNumber, at: performance.now() };
    return true;
  }
  return false;
}

export function prefetchUpcomingCalls(ballNumbers: number[], voiceMode: VoiceMode): void {
  if (voiceMode === 'muted' || ballNumbers.length === 0) return;

  const queue = ballNumbers
    .slice(0, 12)
    .filter((n) => {
      const existing = assetCache.get(n);
      return !existing || (!existing.buffer && !existing.htmlAudio);
    });
  if (queue.length === 0) return;

  let cursor = 0;
  const workerCount = Math.min(3, queue.length);

  const runWorker = async () => {
    while (cursor < queue.length) {
      const nextBall = queue[cursor++];
      await fetchAndDecodeBall(nextBall);
    }
  };

  for (let i = 0; i < workerCount; i++) {
    void runWorker();
  }
}

export function warmAllBallCalls(ballQueue: number[], voiceMode: VoiceMode): void {
  if (voiceMode === 'muted') return;
  void loadWinnerAsset();
  if (ballQueue.length === 0) return;

  const pending = ballQueue.filter((n) => {
    const existing = assetCache.get(n);
    return !existing || (!existing.buffer && !existing.htmlAudio);
  });
  if (pending.length === 0) return;

  let cursor = 0;
  const workerCount = Math.min(3, pending.length);

  const runWorker = async () => {
    while (cursor < pending.length) {
      const nextBall = pending[cursor++];
      await fetchAndDecodeBall(nextBall);
    }
  };

  for (let i = 0; i < workerCount; i++) {
    void runWorker();
  }
}

export async function playBallCall(
  ballNumber: number,
  voiceMode: VoiceMode,
  isCancelled: () => boolean
): Promise<void> {
  if (voiceMode === 'muted' || isCancelled()) return;

  if (
    lastSyncTriggered &&
    lastSyncTriggered.ballNumber === ballNumber &&
    performance.now() - lastSyncTriggered.at < 1500
  ) {
    return;
  }

  stopCallerAudio();
  unlockCallerAudio();

  const cached = assetCache.get(ballNumber);
  if (cached?.buffer && playAssetBufferSync(cached)) {
    return;
  }

  const asset = await fetchAndDecodeBall(ballNumber);
  if (isCancelled() || !asset) return;

  if (playAssetBufferSync(asset)) {
    return;
  }

  if (isCancelled()) return;
  playHtmlAssetSync(asset);
}

const WINNER_AUDIO_PATH = '/assets/aistudio/_______7f22c6ad.mp3';

function getWinnerAudioUrl(): string {
  if (typeof window !== 'undefined') {
    const offlineAudio = (window as unknown as { __SKY1_OFFLINE_AUDIO__?: Record<string, string> })
      .__SKY1_OFFLINE_AUDIO__;
    const embedded = offlineAudio?.winner;
    if (typeof embedded === 'string' && embedded.length > 0) {
      return embedded;
    }
  }
  return WINNER_AUDIO_PATH;
}

let cachedWinnerAsset: CachedAudioAsset | null = null;
let winnerRawBytes: ArrayBuffer | null = null;
let inflightWinnerPromise: Promise<CachedAudioAsset | null> | null = null;

async function loadWinnerAsset(): Promise<CachedAudioAsset | null> {
  const winnerUrl = getWinnerAudioUrl();
  if (cachedWinnerAsset) {
    if (!cachedWinnerAsset.buffer && winnerRawBytes) {
      const decoded = await decodeFromBytes(winnerRawBytes, false, 1.0);
      if (decoded.buffer) {
        cachedWinnerAsset.buffer = decoded.buffer;
        cachedWinnerAsset.trimStartSec = decoded.trimStartSec;
        cachedWinnerAsset.gainMultiplier = decoded.gainMultiplier;
      }
    }
    return cachedWinnerAsset;
  }

  if (inflightWinnerPromise) return inflightWinnerPromise;

  inflightWinnerPromise = (async (): Promise<CachedAudioAsset | null> => {
    try {
      if (!winnerRawBytes) {
        const loaded = await readAudioBytes(winnerUrl);
        if (!loaded) return null;
        winnerRawBytes = loaded;
      }
      const { buffer, trimStartSec, gainMultiplier } = await decodeFromBytes(winnerRawBytes, false, 1.0);
      cachedWinnerAsset = {
        buffer,
        trimStartSec,
        gainMultiplier,
        audioUrl: winnerUrl,
        htmlAudio: buffer ? null : createPreloadedHtmlAudio(winnerUrl),
      };
      return cachedWinnerAsset;
    } catch {
      const htmlAudio = createPreloadedHtmlAudio(winnerUrl);
      if (!htmlAudio) return null;
      cachedWinnerAsset = {
        buffer: null,
        trimStartSec: 0,
        gainMultiplier: 1.0,
        audioUrl: winnerUrl,
        htmlAudio,
      };
      return cachedWinnerAsset;
    } finally {
      inflightWinnerPromise = null;
    }
  })();

  return inflightWinnerPromise;
}

export async function playWinnerAnnouncement(voiceMode: VoiceMode): Promise<void> {
  if (voiceMode === 'muted') return;
  unlockCallerAudio();

  try {
    const asset = await loadWinnerAsset();
    if (asset) {
      stopCallerAudio();
      if (playAssetBufferSync(asset) || playHtmlAssetSync(asset)) {
        return;
      }
    }
  } catch {
    // Fallback to celebratory fanfare below
  }

  const graph = getAudioGraph();
  if (!graph) return;
  if (graph.ctx.state === 'suspended') {
    void graph.ctx.resume();
  }

  try {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    const baseTime = graph.ctx.currentTime + 0.01;
    notes.forEach((freq, idx) => {
      const osc = graph.ctx.createOscillator();
      const gain = graph.ctx.createGain();
      const t = baseTime + idx * 0.09;
      const dur = idx === notes.length - 1 ? 0.55 : 0.22;

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);

      gain.gain.setValueAtTime(0.0001, t);
      gain.gain.linearRampToValueAtTime(0.22, t + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.0008, t + dur);

      osc.connect(gain);
      gain.connect(graph.destination);
      osc.start(t);
      osc.stop(t + dur + 0.02);
    });
  } catch {
    // Ignore fanfare audio errors
  }
}

