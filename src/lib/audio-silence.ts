// Browser-only silence check for recorded audio takes.

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };

/** True when channel 0 RMS is below `threshold`. Returns false if decoding fails. */
export async function isSilent(blob: Blob, threshold = 0.01): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  const Ctor = window.AudioContext || (window as WebkitWindow).webkitAudioContext;
  if (!Ctor) return false;

  const ctx = new Ctor();
  try {
    const buf = await blob.arrayBuffer();
    const audio = await ctx.decodeAudioData(buf);
    const data = audio.getChannelData(0);
    if (data.length === 0) return true;

    let sum = 0;
    for (let i = 0; i < data.length; i++) sum += data[i] * data[i];
    const rms = Math.sqrt(sum / data.length);
    return rms < threshold;
  } catch {
    return false;
  } finally {
    await ctx.close().catch(() => {});
  }
}
