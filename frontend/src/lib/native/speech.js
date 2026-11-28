import { SpeechRecognition } from '@capacitor-community/speech-recognition';
import { isNative } from './platform';

/**
 * Voice input abstraction.
 * - Android: native speech recognition plugin.
 * - Browser: Web Speech API where supported (Chrome/Edge), otherwise unsupported.
 * The recognised text is only ever placed in the editable prompt field; it is
 * never submitted automatically.
 */
function webRecognitionCtor() {
  if (typeof window === 'undefined') return null;
  return window.SpeechRecognition || window.webkitSpeechRecognition || null;
}

export async function speechSupport() {
  if (isNative()) {
    try {
      const { available } = await SpeechRecognition.available();
      return available ? { supported: true } : { supported: false, reason: 'Speech recognition is not available on this device.' };
    } catch {
      return { supported: false, reason: 'Speech recognition is not available on this device.' };
    }
  }
  return webRecognitionCtor()
    ? { supported: true }
    : { supported: false, reason: 'Voice input is not supported in this browser. Try Chrome, or type your request.' };
}

let webInstance = null;
let nativeListener = null;

/**
 * Start listening. Resolves with the final transcript ('' if nothing heard).
 * Rejects with Error(code) where code ∈ PERMISSION_DENIED | UNSUPPORTED | RECOGNITION_ERROR.
 */
export async function startListening({ onPartial, language = 'en-US' } = {}) {
  if (isNative()) {
    let perm = await SpeechRecognition.checkPermissions();
    if (perm.speechRecognition !== 'granted') perm = await SpeechRecognition.requestPermissions();
    if (perm.speechRecognition !== 'granted') throw new Error('PERMISSION_DENIED');

    let latest = '';
    nativeListener = await SpeechRecognition.addListener('partialResults', (data) => {
      latest = data.matches?.[0] ?? latest;
      onPartial?.(latest);
    });
    try {
      const result = await SpeechRecognition.start({ language, maxResults: 1, partialResults: true, popup: false });
      return result?.matches?.[0] ?? latest;
    } catch (err) {
      if (/cancel|no match|didn't understand/i.test(err?.message || '')) return latest;
      throw new Error('RECOGNITION_ERROR');
    } finally {
      await nativeListener?.remove();
      nativeListener = null;
    }
  }

  const Ctor = webRecognitionCtor();
  if (!Ctor) throw new Error('UNSUPPORTED');
  return new Promise((resolve, reject) => {
    const rec = new Ctor();
    webInstance = rec;
    rec.lang = language;
    rec.interimResults = true;
    rec.maxAlternatives = 1;
    let transcript = '';
    rec.onresult = (e) => {
      transcript = Array.from(e.results).map((r) => r[0].transcript).join(' ');
      onPartial?.(transcript);
    };
    rec.onerror = (e) => {
      if (e.error === 'not-allowed' || e.error === 'service-not-allowed') reject(new Error('PERMISSION_DENIED'));
      else if (e.error === 'no-speech' || e.error === 'aborted') resolve(transcript);
      else reject(new Error('RECOGNITION_ERROR'));
    };
    rec.onend = () => {
      webInstance = null;
      resolve(transcript);
    };
    rec.start();
  });
}

export async function stopListening() {
  if (isNative()) {
    try {
      await SpeechRecognition.stop();
    } catch {
      /* not listening */
    }
    return;
  }
  webInstance?.stop();
}
