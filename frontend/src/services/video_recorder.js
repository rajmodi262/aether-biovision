export class VideoClipRecorder {
  constructor(canvasElement, onStateChange, onTimeUpdate) {
    this.canvas = canvasElement;
    this.onStateChange = onStateChange;
    this.onTimeUpdate = onTimeUpdate;
    this.mediaRecorder = null;
    this.recordedChunks = [];
    this.isRecording = false;
    this.timer = null;
    this.seconds = 0;
  }

  start() {
    if (this.isRecording || !this.canvas) return;

    try {
      const stream = this.canvas.captureStream(30);
      const options = { mimeType: 'video/webm;codecs=vp9' };

      if (!MediaRecorder.isTypeSupported(options.mimeType)) {
        options.mimeType = 'video/webm';
      }

      this.recordedChunks = [];
      this.mediaRecorder = new MediaRecorder(stream, options);

      this.mediaRecorder.ondataavailable = (e) => {
        if (e.data && e.data.size > 0) {
          this.recordedChunks.push(e.data);
        }
      };

      this.mediaRecorder.onstop = () => {
        this._handleRecordingComplete();
      };

      this.mediaRecorder.start(100); // 100ms chunks
      this.isRecording = true;
      this.seconds = 0;

      if (this.onStateChange) this.onStateChange(true);

      this.timer = setInterval(() => {
        this.seconds++;
        if (this.onTimeUpdate) this.onTimeUpdate(this.seconds);
      }, 1000);
    } catch (e) {
      console.error("Failed to start MediaRecorder:", e);
    }
  }

  stop() {
    if (!this.isRecording || !this.mediaRecorder) return;
    this.mediaRecorder.stop();
    this.isRecording = false;
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
    if (this.onStateChange) this.onStateChange(false);
  }

  _handleRecordingComplete() {
    if (this.recordedChunks.length === 0) return;
    const blob = new Blob(this.recordedChunks, { type: 'video/webm' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `biovision_lift_${Date.now()}.webm`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }
}
