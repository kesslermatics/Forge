/** Records the microphone for a dictated meal. */

/** Loudness is reported this often. */
const TICK_MS = 60;
/** Above this level somebody speaks; a quiet room with noise suppression stays far below. */
const SPEECH_LEVEL = 0.006;

export interface Take {
  /** Ends the recording. Null when nobody said anything. */
  stop: () => Promise<Blob | null>;
  /** Ends the recording and throws it away. */
  cancel: () => void;
}

/** Where the browser cannot record, the button is not even there. */
export const canRecord = () => typeof MediaRecorder !== 'undefined' && Boolean(navigator.mediaDevices?.getUserMedia);

export const openMicrophone = () => navigator.mediaDevices.getUserMedia({
  audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
});

/** Will the browser ask for the microphone first? Null when it does not say. */
export async function willAskForMicrophone(): Promise<boolean | null> {
  try { return (await navigator.permissions.query({ name: 'microphone' as PermissionName })).state === 'prompt'; } catch { return null; }
}

export const closeMicrophone = (stream: MediaStream) => stream.getTracks().forEach((track) => track.stop());

export function microphoneError(error: unknown): string {
  const name = error instanceof Error ? error.name : '';
  if (name === 'NotAllowedError') return 'Forge darf das Mikrofon nicht nutzen. Erlaube es in den Einstellungen deines Browsers.';
  if (name === 'NotFoundError') return 'Ich finde kein Mikrofon.';
  return 'Das Mikrofon ließ sich nicht starten. Vielleicht nutzt es gerade eine andere App.';
}

/** Loudness from 0 to 1 while recording. Without audio analysis the recording works all the same. */
function listen(stream: MediaStream, onLevel: (level: number) => void) {
  // Until sound was measured at all it is unknown whether somebody spoke, and then the recording counts.
  let measured = false;
  let spoke = false;
  let context: AudioContext | null = null;
  let timer = 0;
  try {
    context = new AudioContext();
    void context.resume().catch(() => {});
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Float32Array(analyser.fftSize);
    timer = window.setInterval(() => {
      analyser.getFloatTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += sample * sample;
      const level = Math.sqrt(sum / samples.length);
      measured ||= level > 0;
      spoke ||= level > SPEECH_LEVEL;
      onLevel(Math.min(1, Math.sqrt(level * 5)));
    }, TICK_MS);
  } catch { /* the bars stay flat */ }
  return {
    silent: () => measured && !spoke,
    end: () => { window.clearInterval(timer); void context?.close().catch(() => {}); },
  };
}

/** Records `stream` until the take ends, and closes it then. */
export function record(stream: MediaStream, onLevel: (level: number) => void): Take {
  const type = ['audio/webm;codecs=opus', 'audio/mp4', 'audio/webm', 'audio/ogg;codecs=opus'].find((candidate) => MediaRecorder.isTypeSupported(candidate));
  const recorder = new MediaRecorder(stream, { ...(type ? { mimeType: type } : {}), audioBitsPerSecond: 32000 });
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  recorder.start(1000);
  const ear = listen(stream, onLevel);
  const end = () => { ear.end(); closeMicrophone(stream); };
  return {
    stop: () => new Promise((resolve) => {
      const finish = () => {
        const silent = ear.silent();
        end();
        resolve(silent || !chunks.length ? null : new Blob(chunks, { type: recorder.mimeType || type || 'audio/webm' }));
      };
      if (recorder.state === 'inactive') { finish(); return; }
      recorder.onstop = finish;
      recorder.stop();
    }),
    cancel: () => {
      recorder.ondataavailable = null;
      recorder.onstop = null;
      if (recorder.state !== 'inactive') recorder.stop();
      end();
    },
  };
}
