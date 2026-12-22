export class VoiceCoachSynthesizer {
  constructor() {
    this.enabled = true;
    this.synth = window.speechSynthesis || null;
    this.voice = null;
    this.isSpeaking = false;

    this._initVoice();
  }

  _initVoice() {
    if (!this.synth) return;

    const pickVoice = () => {
      const voices = this.synth.getVoices();
      // Look for natural English voice
      this.voice = voices.find(v => v.lang.startsWith('en') && (v.name.includes('Natural') || v.name.includes('Google') || v.name.includes('Samantha')))
        || voices.find(v => v.lang.startsWith('en'))
        || voices[0];
    };

    pickVoice();
    if (this.synth.onvoiceschanged !== undefined) {
      this.synth.onvoiceschanged = pickVoice;
    }
  }

  speak(text) {
    if (!this.enabled || !this.synth || !text) return;

    // Cancel previous utterance to avoid lagging queue
    this.synth.cancel();

    const utter = new SpeechSynthesisUtterance(text);
    if (this.voice) utter.voice = this.voice;
    utter.rate = 1.15; // slightly faster punchy coaching delivery
    utter.pitch = 1.0;
    utter.volume = 1.0;

    utter.onstart = () => {
      this.isSpeaking = true;
      const anim = document.getElementById('voice-anim');
      if (anim) anim.style.opacity = '1';
    };

    utter.onend = () => {
      this.isSpeaking = false;
      const anim = document.getElementById('voice-anim');
      if (anim) anim.style.opacity = '0.3';
    };

    utter.onerror = () => {
      this.isSpeaking = false;
    };

    this.synth.speak(utter);
  }

  toggle() {
    this.enabled = !this.enabled;
    if (!this.enabled && this.synth) {
      this.synth.cancel();
    }
    return this.enabled;
  }
}
