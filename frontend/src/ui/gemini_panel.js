export class GeminiCoachPanel {
  constructor(onSaveApiKey) {
    this.onSaveApiKey = onSaveApiKey;

    this.cueTextElem = document.getElementById('coach-audio-cue');
    this.rationaleElem = document.getElementById('coach-rationale-text');
    this.badgeElem = document.getElementById('coach-badge');

    this.modal = document.getElementById('gemini-modal');
    this.btnOpenModal = document.getElementById('btn-gemini-modal');
    this.btnCloseModal = document.getElementById('btn-close-modal');
    this.btnSaveKey = document.getElementById('btn-save-key');
    this.keyInput = document.getElementById('gemini-key-input');

    this._setupModalEvents();
  }

  _setupModalEvents() {
    if (this.btnOpenModal) {
      this.btnOpenModal.addEventListener('click', () => {
        this.modal.style.display = 'flex';
      });
    }

    if (this.btnCloseModal) {
      this.btnCloseModal.addEventListener('click', () => {
        this.modal.style.display = 'none';
      });
    }

    if (this.btnSaveKey) {
      this.btnSaveKey.addEventListener('click', () => {
        const key = this.keyInput.value.trim();
        if (key && this.onSaveApiKey) {
          this.onSaveApiKey(key);
        }
        this.modal.style.display = 'none';
      });
    }

    // Close on outside click
    window.addEventListener('click', (e) => {
      if (e.target === this.modal) {
        this.modal.style.display = 'none';
      }
    });
  }

  updateCoaching(coaching) {
    if (!coaching) return;

    if (coaching.audio_cue && this.cueTextElem) {
      this.cueTextElem.textContent = `"${coaching.audio_cue}"`;
    }

    if (coaching.biomechanical_rationale && this.rationaleElem) {
      this.rationaleElem.textContent = coaching.biomechanical_rationale;
    }

    if (this.badgeElem) {
      if (coaching.mode === 'GEMINI_ONLINE') {
        this.badgeElem.textContent = 'GEMINI 3.8 FLASH ONLINE';
        this.badgeElem.style.color = '#00ff9d';
        this.badgeElem.style.borderColor = 'rgba(0, 255, 157, 0.4)';
        this.badgeElem.style.background = 'rgba(0, 255, 157, 0.1)';
      } else {
        this.badgeElem.textContent = 'AUTONOMOUS EXPERT ENGINE';
        this.badgeElem.style.color = '#9d4edd';
        this.badgeElem.style.borderColor = 'rgba(157, 78, 221, 0.4)';
        this.badgeElem.style.background = 'rgba(157, 78, 221, 0.1)';
      }
    }
  }
}
