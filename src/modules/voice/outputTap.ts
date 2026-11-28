/**
 * Voice output tap (avatar-v2 experiment).
 *
 * Lets an external renderer (e.g. a photorealistic streaming avatar) consume the
 * patient's synthesized speech exactly as the voice pipeline plays it, without a
 * second speech generation:
 * - The Gemini PCM player and the OpenAI WebRTC adapter publish their output
 *   MediaStream here.
 * - A renderer that plays the audio itself (in sync with its video) can mute the
 *   local playback; analysers, transcripts and emotions keep working.
 *
 * Nothing changes unless a consumer subscribes or mutes: by default the
 * stream is published and local playback stays on.
 */

type StreamListener = (stream: MediaStream | null) => void;
type MuteHandler = (muted: boolean) => void;

class VoiceOutputTap {
  private stream: MediaStream | null = null;
  private localMuted = false;
  private readonly listeners = new Set<StreamListener>();
  private readonly muteHandlers = new Set<MuteHandler>();

  /** Called by a voice adapter when its output stream starts (or with null when it ends). */
  publish(stream: MediaStream | null): void {
    if (this.stream === stream) return;
    this.stream = stream;
    for (const listener of this.listeners) listener(stream);
  }

  /** Clears the stream only if it is still the one this adapter published. */
  unpublish(stream: MediaStream | null): void {
    if (stream && this.stream === stream) this.publish(null);
  }

  get currentStream(): MediaStream | null {
    return this.stream;
  }

  /** Calls the listener now with the current stream and on every change. */
  subscribe(listener: StreamListener): () => void {
    this.listeners.add(listener);
    listener(this.stream);
    return () => {
      this.listeners.delete(listener);
    };
  }

  /** A voice adapter registers how to mute its local playback; applied immediately. */
  registerMuteHandler(handler: MuteHandler): () => void {
    this.muteHandlers.add(handler);
    handler(this.localMuted);
    return () => {
      this.muteHandlers.delete(handler);
    };
  }

  get isLocalMuted(): boolean {
    return this.localMuted;
  }

  /** Mutes or restores the speakers' local playback (not the microphone). */
  setLocalMuted(muted: boolean): void {
    this.localMuted = muted;
    for (const handler of this.muteHandlers) handler(muted);
  }
}

export const voiceOutputTap = new VoiceOutputTap();
