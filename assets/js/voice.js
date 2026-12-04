/**
 * SAATH — Bilingual Voice Assistant (English & Hindi)
 * Uses Web Speech API (speechSynthesis) with safe fallback when unsupported.
 */

export function isSpeechSupported() {
  return (
    typeof window !== "undefined" &&
    "speechSynthesis" in window &&
    typeof window.SpeechSynthesisUtterance === "function"
  );
}

/**
 * Stops any ongoing voice utterance.
 */
export function stopSpeaking() {
  if (isSpeechSupported()) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Speaks text in the selected language ('en' or 'hi').
 * Picks the best matching Indian/regional voice when available.
 */
export function speakText(text, lang = "en", { onStart, onEnd, onError } = {}) {
  if (!isSpeechSupported()) {
    if (onError) onError(new Error("Speech synthesis is not supported in this browser."));
    return false;
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new window.SpeechSynthesisUtterance(text);
    const targetPrefix = lang === "hi" ? "hi" : "en";
    utterance.lang = lang === "hi" ? "hi-IN" : "en-IN";
    utterance.rate = 0.92;
    utterance.pitch = 1.0;

    const voices = window.speechSynthesis.getVoices();
    if (voices && voices.length > 0) {
      const preferred =
        voices.find((v) => v.lang.toLowerCase() === utterance.lang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(targetPrefix));
      if (preferred) {
        utterance.voice = preferred;
      }
    }

    if (onStart) utterance.onstart = onStart;
    if (onEnd) utterance.onend = onEnd;
    if (onError) utterance.onerror = onError;

    window.speechSynthesis.speak(utterance);
    return true;
  } catch (err) {
    if (onError) onError(err);
    return false;
  }
}
