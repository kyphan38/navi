// Copy of src/lib/speech-numbers.ts (from noda). test/prep-fns.test.ts checks they match.
// Pure: words per minute and filler words of a spoken answer, counted in code, not by AI.

export type SpeechNumbers = { words: number; wpm: number; fillers: number };

/** Words per minute of speech, rounded; 0 when there is no time. */
export function wordsPerMinute(transcript: string, seconds: number): number {
  const words = transcript.split(/\s+/).filter((w) => w && !/^\[unclear\]$/i.test(w)).length;
  return seconds > 0 ? Math.round((words / seconds) * 60) : 0;
}

const FILLER = /^(uh+|um+|uhm+|erm*|ah+|hmm+|mm+)$/i;

/** "uh", "um" and friends in a transcript. */
export function countFillers(transcript: string): number {
  return transcript
    .split(/\s+/)
    .map((w) => w.replace(/[^a-z]/gi, ''))
    .filter((w) => FILLER.test(w)).length;
}

/** Word count, words per minute, and filler count for a transcript. */
export function speechNumbers(transcript: string, seconds: number): SpeechNumbers {
  const words = transcript.split(/\s+/).filter((w) => w && !/^\[unclear\]$/i.test(w)).length;
  return { words, wpm: wordsPerMinute(transcript, seconds), fillers: countFillers(transcript) };
}
