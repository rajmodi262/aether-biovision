export class BiomechApiClient {
  constructor(onMessageCallback, onStatusCallback) {
    this.onMessage = onMessageCallback;
    this.onStatus = onStatusCallback;
    this.ws = null;
    this.reconnectTimer = null;
    this.isConnected = false;

    this.connectWebSocket();
  }

  connectWebSocket() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = window.location.host;
    const wsUrl = `${protocol}//${host}/ws/stream`;

    try {
      this.ws = new WebSocket(wsUrl);

      this.ws.onopen = () => {
        this.isConnected = true;
        if (this.onStatus) this.onStatus('CONNECTED');
      };

      this.ws.onmessage = (event) => {
        try {
          const data = JSON.parse(event.data);
          if (this.onMessage) this.onMessage(data);
        } catch (e) {
          console.error('Failed to parse WebSocket message:', e);
        }
      };

      this.ws.onclose = () => {
        this.isConnected = false;
        if (this.onStatus) this.onStatus('DISCONNECTED');
        this._scheduleReconnect();
      };

      this.ws.onerror = (err) => {
        this.isConnected = false;
        if (this.onStatus) this.onStatus('ERROR');
      };
    } catch (e) {
      this._scheduleReconnect();
    }
  }

  _scheduleReconnect() {
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = setTimeout(() => {
      this.connectWebSocket();
    }, 2500);
  }

  send(data) {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(data));
    }
  }

  sendLandmarks(joints, timestamp) {
    this.send({
      type: 'FRAME_LANDMARKS',
      joints: joints,
      timestamp: timestamp
    });
  }

  sendRgbFrame(base64Image, timestamp) {
    this.send({
      type: 'FRAME_RGB',
      image: base64Image,
      timestamp: timestamp
    });
  }

  runBenchmark(liftId, speed = 1.0) {
    this.send({
      type: 'RUN_BENCHMARK',
      lift_id: liftId,
      speed: speed
    });
  }

  setLiftType(liftType) {
    this.send({
      type: 'SET_LIFT',
      lift_type: liftType
    });
  }

  setGeminiKey(apiKey) {
    this.send({
      type: 'SET_GEMINI_KEY',
      api_key: apiKey
    });
  }

  async fetchBenchmarkSimulation(liftId) {
    const res = await fetch(`/api/benchmark/${liftId}`);
    return await res.json();
  }
}
