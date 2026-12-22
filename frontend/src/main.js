import { WebGLScene } from './webgl/scene.js';
import { ParametricMeshRenderer } from './webgl/mesh_renderer.js';
import { KinematicSkeletonRenderer } from './webgl/skeleton_renderer.js';
import { KinematicVectorOverlays } from './webgl/vector_overlays.js';
import { OlympicBarbellRenderer } from './webgl/barbell_renderer.js';
import { GhostRepRenderer } from './webgl/ghost_renderer.js';
import { TelemetryCharts } from './ui/telemetry_charts.js';
import { ViolationHUD } from './ui/violation_hud.js';
import { GeminiCoachPanel } from './ui/gemini_panel.js';
import { BiomechanicalAuditModal } from './ui/audit_modal.js';
import { VoiceCoachSynthesizer } from './services/speech.js';
import { CyberAudioSynthesizer } from './services/audio_synth.js';
import { BiomechApiClient } from './services/api.js';
import { ClientPoseDetector } from './services/pose_detector.js';
import { VideoClipRecorder } from './services/video_recorder.js';

class BioVisionApp {
  constructor() {
    this.currentSource = 'BENCHMARK'; // 'BENCHMARK', 'WEBCAM', 'VIDEO'
    this.currentScenario = 'valgus_squat';
    this.isPlaying = false;
    this.benchmarkData = null;
    this.currentFrameIdx = 0;
    this.playbackTimer = null;
    this.prevRepState = 'SETUP';
    this.lastViolationSoundTime = 0;

    // Live Cam & Sensor State
    this.isMirrored = true;
    this.activeDeviceId = null;
    this.cameraStream = null;
    this.poseDetector = null;
    this.videoRecorder = null;
    this.stanceCalibration = null;
    this.isCountingDown = false;
    this.webcamAnimId = null;
    this.lastLiveLandmarks = null;
    this.lastLiveLandmarks2D = null;

    this._initWebGL();
    this._initOpticalCanvas();
    this._initUI();
    this._initApi();
    this._setupEventListeners();

    // Start 60 FPS WebGL render loop
    this._startRenderLoop();

    // Preload initial benchmark scenario
    this.loadBenchmarkScenario(this.currentScenario);
  }

  _initWebGL() {
    const container = document.getElementById('webgl-mount');
    this.scene = new WebGLScene(container);
    this.meshRenderer = new ParametricMeshRenderer(this.scene.scene);
    this.skeletonRenderer = new KinematicSkeletonRenderer(this.scene.scene);
    this.barbellRenderer = new OlympicBarbellRenderer(this.scene.scene);
    this.ghostRenderer = new GhostRepRenderer(this.scene.scene);
    this.vectorOverlays = new KinematicVectorOverlays(this.scene.scene);
  }

  _initOpticalCanvas() {
    this.opticalCanvas = document.getElementById('optical-canvas');
    this.opticalCtx = this.opticalCanvas.getContext('2d');
    this.inputVideo = document.getElementById('input-video');

    if (this.isMirrored) {
      this.opticalCanvas.classList.add('mirrored');
      this.inputVideo.classList.add('mirrored');
    }

    const resizeCanvas = () => {
      const rect = this.opticalCanvas.parentElement.getBoundingClientRect();
      this.opticalCanvas.width = rect.width || 640;
      this.opticalCanvas.height = rect.height || 480;
    };
    window.addEventListener('resize', resizeCanvas);
    resizeCanvas();
  }

  _initUI() {
    this.voiceCoach = new VoiceCoachSynthesizer();
    this.audioSynth = new CyberAudioSynthesizer();
    this.charts = new TelemetryCharts();
    this.auditModal = new BiomechanicalAuditModal();

    this.violationHUD = new ViolationHUD((cueText) => {
      this.voiceCoach.speak(cueText);
    });

    this.geminiPanel = new GeminiCoachPanel((apiKey) => {
      this.api.setGeminiKey(apiKey);
    });

    // Telemetry Elements
    this.fpsDisplay = document.getElementById('fps-display');
    this.latencyDisplay = document.getElementById('latency-display');
    this.statusIndicator = document.getElementById('system-status-indicator');
    this.telemetryVerts = document.getElementById('telemetry-verts');

    // Advanced Kinetic Elements
    this.valPowerWatts = document.getElementById('val-power-watts');
    this.valLumbarTorque = document.getElementById('val-lumbar-torque');
    this.valStickingStatus = document.getElementById('val-sticking-status');
    this.valFatigueLoss = document.getElementById('val-fatigue-loss');

    // CoP Elements
    this.copHeelBar = document.getElementById('cop-heel-bar');
    this.copMidfootBar = document.getElementById('cop-midfoot-bar');
    this.copForefootBar = document.getElementById('cop-forefoot-bar');
    this.copHeelVal = document.getElementById('cop-heel-val');
    this.copMidfootVal = document.getElementById('cop-midfoot-val');
    this.copForefootVal = document.getElementById('cop-forefoot-val');
    this.copBiasText = document.getElementById('cop-bias-text');

    // Live Cam Controls & Badges
    this.liveCamBar = document.getElementById('live-cam-bar');
    this.camDeviceSelect = document.getElementById('cam-device-select');
    this.camResolutionSelect = document.getElementById('cam-resolution-select');
    this.btnMirrorCam = document.getElementById('btn-mirror-cam');
    this.btnCalibrateStance = document.getElementById('btn-calibrate-stance');
    this.btnCountdownLift = document.getElementById('btn-countdown-lift');
    this.btnRecordClip = document.getElementById('btn-record-clip');
    this.recordBtnText = document.getElementById('record-btn-text');
    this.camFramingStatus = document.getElementById('cam-framing-status');
    this.framingStatusText = document.getElementById('framing-status-text');
    this.recTimeBadge = document.getElementById('rec-time-badge');
    this.recTimerVal = document.getElementById('rec-timer-val');
    this.countdownOverlay = document.getElementById('countdown-overlay');
    this.countdownNumber = document.getElementById('countdown-number');

    // Video Recorder Service
    this.videoRecorder = new VideoClipRecorder(
      this.opticalCanvas,
      (isRec) => this._handleRecordingState(isRec),
      (secs) => this._handleRecordingTime(secs)
    );

    // Client-side Pose Detector (WebAssembly/GPU)
    this.poseDetector = new ClientPoseDetector(
      (jointsDict, timestamp, joints2D) => this._handleLiveLandmarks(jointsDict, timestamp, joints2D),
      (framing) => this._updateFramingStatus(framing)
    );
  }

  _initApi() {
    this.api = new BiomechApiClient(
      (data) => this._handleServerMessage(data),
      (status) => this._handleConnectionStatus(status)
    );
  }

  _handleConnectionStatus(status) {
    if (!this.statusIndicator) return;
    if (status === 'CONNECTED') {
      this.statusIndicator.className = 'status-pill status-live';
      this.statusIndicator.innerHTML = '<span class="dot-live"></span> PIPELINE ACTIVE';
    } else {
      this.statusIndicator.className = 'status-pill';
      this.statusIndicator.style.borderColor = 'rgba(255, 0, 85, 0.4)';
      this.statusIndicator.style.color = '#ff0055';
      this.statusIndicator.innerHTML = 'RECONNECTING...';
    }
  }

  _handleServerMessage(data) {
    if (data.type === 'TELEMETRY_UPDATE') {
      const telemetry = data.telemetry;
      const safety = data.safety;
      const coaching = data.coaching;
      const mesh = data.mesh;
      const joints3D = data.joints_3d;
      const kinetics = telemetry ? telemetry.kinetics : null;
      const rep = telemetry ? telemetry.rep : null;

      // 1. Update 3D Parametric Mesh, Skeleton, Barbell & Ghost
      if (mesh) {
        this.meshRenderer.updateMesh(mesh);
        if (this.telemetryVerts && mesh.num_vertices) {
          this.telemetryVerts.textContent = `N = ${mesh.num_vertices.toLocaleString()}`;
        }
      }

      if (joints3D) {
        this.skeletonRenderer.updateSkeleton(joints3D);
        this.barbellRenderer.updateBarbell(joints3D, telemetry.barbell);
        this.ghostRenderer.updateGhost(joints3D);
        this.vectorOverlays.updateVectors(telemetry, joints3D);
        this._renderOptical2D(joints3D, telemetry, safety);
      }

      // 2. Update Charts
      if (telemetry) {
        const kneeAngle = telemetry.primary_knee_angle !== undefined ? telemetry.primary_knee_angle : 180.0;
        const barVel = (telemetry.barbell && telemetry.barbell.bar_velocity_y !== undefined)
          ? telemetry.barbell.bar_velocity_y : 0.0;
        this.charts.update(kneeAngle, barVel);
      }

      // 3. Update Advanced Kinetics & CoP Balance
      if (kinetics) {
        if (this.valPowerWatts) this.valPowerWatts.textContent = Math.round(kinetics.instant_power_watts || 0);
        if (this.valLumbarTorque) this.valLumbarTorque.textContent = (kinetics.lumbar_torque_nm || 0).toFixed(1);

        const cop = kinetics.cop_balance || {};
        if (this.copHeelBar) this.copHeelBar.style.width = `${cop.heel_pct || 33}%`;
        if (this.copMidfootBar) this.copMidfootBar.style.width = `${cop.midfoot_pct || 34}%`;
        if (this.copForefootBar) this.copForefootBar.style.width = `${cop.forefoot_pct || 33}%`;

        if (this.copHeelVal) this.copHeelVal.textContent = `${Math.round(cop.heel_pct || 33)}%`;
        if (this.copMidfootVal) this.copMidfootVal.textContent = `${Math.round(cop.midfoot_pct || 34)}%`;
        if (this.copForefootVal) this.copForefootVal.textContent = `${Math.round(cop.forefoot_pct || 33)}%`;

        if (this.copBiasText) {
          const bias = cop.balance_bias || 'OPTIMAL_MIDFOOT';
          this.copBiasText.textContent = bias.replace('_', ' ');
          this.copBiasText.style.color = bias === 'OPTIMAL_MIDFOOT' ? '#00ff9d' : '#ffb800';
        }
      }

      // 4. Sticking Point & Fatigue Updates
      if (rep) {
        if (this.valFatigueLoss) {
          this.valFatigueLoss.textContent = `${(rep.fatigue_loss_pct || 0).toFixed(1)}%`;
        }

        if (this.valStickingStatus) {
          if (rep.sticking_point_detected) {
            this.valStickingStatus.textContent = 'STICKING POINT';
            this.valStickingStatus.style.color = '#ffb800';
          } else {
            this.valStickingStatus.textContent = 'NOMINAL';
            this.valStickingStatus.style.color = '#00ff9d';
          }
        }

        // Sound FX triggers
        const now = Date.now();
        if (rep.sticking_point_event) {
          this.audioSynth.playStickingPointPing();
        }

        if (rep.current_state === 'LOCKOUT' && this.prevRepState !== 'LOCKOUT') {
          this.audioSynth.playLockoutSuccess();
          // Record rep in audit modal
          const lastRep = rep.completed_reps && rep.completed_reps.length > 0
            ? rep.completed_reps[rep.completed_reps.length - 1]
            : { rep_num: rep.rep_count };
          this.auditModal.recordRep(lastRep, telemetry, safety, kinetics);
        }
        this.prevRepState = rep.current_state;

        // Safety violation cyber sound
        if (safety && safety.has_violations && (now - this.lastViolationSoundTime > 3000)) {
          this.audioSynth.playViolationAlert();
          this.lastViolationSoundTime = now;
        }
      }

      // 5. Update HUD Gauges and Violation Banners
      this.violationHUD.update(telemetry, safety, coaching);

      // 6. Update Gemini AI Coaching Panel
      this.geminiPanel.updateCoaching(coaching);

      // 7. Update FPS & Latency stats
      if (this.fpsDisplay && data.fps !== undefined) {
        this.fpsDisplay.textContent = `${data.fps.toFixed(1)} FPS`;
      }
      if (this.latencyDisplay && data.latency_ms !== undefined) {
        this.latencyDisplay.textContent = `${data.latency_ms.toFixed(1)} ms`;
      }
    }
  }

  _renderOptical2D(joints3D, telemetry, safety) {
    const ctx = this.opticalCtx;
    const w = this.opticalCanvas.width;
    const h = this.opticalCanvas.height;

    ctx.clearRect(0, 0, w, h);

    if (this.currentSource === 'WEBCAM' || this.currentSource === 'VIDEO') {
      if (this.inputVideo && this.inputVideo.readyState >= 2) {
        ctx.drawImage(this.inputVideo, 0, 0, w, h);
      }
    } else {
      ctx.fillStyle = '#05080e';
      ctx.fillRect(0, 0, w, h);

      ctx.strokeStyle = 'rgba(0, 229, 255, 0.06)';
      ctx.lineWidth = 1;
      for (let x = 0; x < w; x += 40) {
        ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
      }
      for (let y = 0; y < h; y += 40) {
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
    }

    if (!joints3D) return;

    const scale = h * 0.45;
    const cx = w * 0.5;
    const cy = h * 0.85;

    const to2D = (jointName, p3d) => {
      if ((this.currentSource === 'WEBCAM' || this.currentSource === 'VIDEO') && this.lastLiveLandmarks2D && this.lastLiveLandmarks2D[jointName]) {
        const pt2 = this.lastLiveLandmarks2D[jointName];
        return { x: pt2[0] * w, y: pt2[1] * h };
      }
      return {
        x: cx + p3d[0] * scale,
        y: cy - p3d[1] * scale
      };
    };

    const bonePairs = [
      ["pelvis", "left_hip"], ["pelvis", "right_hip"],
      ["left_hip", "left_knee"], ["right_hip", "right_knee"],
      ["left_knee", "left_ankle"], ["right_knee", "right_ankle"],
      ["left_ankle", "left_foot"], ["right_ankle", "right_foot"],
      ["pelvis", "spine1"], ["spine1", "neck"], ["neck", "head"],
      ["neck", "left_shoulder"], ["neck", "right_shoulder"],
      ["left_shoulder", "left_elbow"], ["right_shoulder", "right_elbow"],
      ["left_elbow", "left_wrist"], ["right_elbow", "right_wrist"]
    ];

    const isCritical = safety && safety.has_critical;
    ctx.strokeStyle = isCritical ? 'rgba(255, 0, 85, 0.85)' : 'rgba(0, 229, 255, 0.85)';
    ctx.lineWidth = 3;

    for (const [jA, jB] of bonePairs) {
      if (joints3D[jA] && joints3D[jB]) {
        const pA = to2D(jA, joints3D[jA]);
        const pB = to2D(jB, joints3D[jB]);
        ctx.beginPath();
        ctx.moveTo(pA.x, pA.y);
        ctx.lineTo(pB.x, pB.y);
        ctx.stroke();
      }
    }

    for (const [name, pos] of Object.entries(joints3D)) {
      if (name.startsWith('_')) continue;
      const p = to2D(name, pos);
      ctx.fillStyle = (name.includes('knee') && telemetry && telemetry.valgus && telemetry.valgus.max_valgus_deg > 12)
        ? '#ff0055' : '#00ff9d';
      ctx.beginPath();
      ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
      ctx.fill();
    }

    if (telemetry && telemetry.barbell && telemetry.barbell.barbell_pos_3d) {
      const bp = to2D('barbell', telemetry.barbell.barbell_pos_3d);
      ctx.fillStyle = '#ffb800';
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, 6.5, 0, Math.PI * 2);
      ctx.fill();

      if (telemetry.barbell.bar_trail) {
        ctx.strokeStyle = 'rgba(255, 184, 0, 0.6)';
        ctx.lineWidth = 2;
        ctx.beginPath();
        for (let i = 0; i < telemetry.barbell.bar_trail.length; i++) {
          const pt = to2D('trail', telemetry.barbell.bar_trail[i]);
          if (i === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        }
        ctx.stroke();
      }
    }
  }

  async loadBenchmarkScenario(scenarioId) {
    this.currentScenario = scenarioId;
    this.stopPlayback();
    try {
      const data = await this.api.fetchBenchmarkSimulation(scenarioId);
      this.benchmarkData = data.frames || [];
      this.currentFrameIdx = 0;
      this._updateScrubber();
      if (this.benchmarkData.length > 0) {
        this._dispatchBenchmarkFrame(this.benchmarkData[0]);
      }
    } catch (e) {
      console.error('Failed to load benchmark:', e);
    }
  }

  startPlayback() {
    if (!this.benchmarkData || this.benchmarkData.length === 0) return;
    this.isPlaying = true;

    const btnPlay = document.getElementById('btn-play-pause');
    if (btnPlay) {
      btnPlay.innerHTML = `
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><rect x="6" y="4" width="4" height="16"/><rect x="14" y="4" width="4" height="16"/></svg>
        <span>PAUSE</span>
      `;
    }

    const intervalMs = 1000 / 30;
    this.playbackTimer = setInterval(() => {
      this.currentFrameIdx++;
      if (this.currentFrameIdx >= this.benchmarkData.length) {
        this.currentFrameIdx = 0;
      }
      this._updateScrubber();
      this._dispatchBenchmarkFrame(this.benchmarkData[this.currentFrameIdx]);
    }, intervalMs);
  }

  stopPlayback() {
    this.isPlaying = false;
    if (this.playbackTimer) {
      clearInterval(this.playbackTimer);
      this.playbackTimer = null;
    }
    const btnPlay = document.getElementById('btn-play-pause');
    if (btnPlay) {
      btnPlay.innerHTML = `
        <svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><polygon points="5,3 19,12 5,21"/></svg>
        <span>RUN LIFT</span>
      `;
    }
  }

  _dispatchBenchmarkFrame(frame) {
    if (!frame) return;
    this.api.sendLandmarks(frame.joints, frame.timestamp);
  }

  _updateScrubber() {
    const scrubber = document.getElementById('benchmark-scrubber');
    const scrubText = document.getElementById('scrub-time');
    if (!this.benchmarkData || this.benchmarkData.length === 0) return;

    const total = this.benchmarkData.length;
    const pct = Math.round((this.currentFrameIdx / (total - 1)) * 100);
    if (scrubber) scrubber.value = pct;

    const currentSec = (this.currentFrameIdx / 30).toFixed(2);
    const totalSec = ((total - 1) / 30).toFixed(2);
    if (scrubText) scrubText.textContent = `${currentSec}s / ${totalSec}s`;
  }

  _setupEventListeners() {
    // 1. Play / Pause Button
    const btnPlay = document.getElementById('btn-play-pause');
    if (btnPlay) {
      btnPlay.addEventListener('click', () => {
        this.audioSynth.playTelemetryClick();
        if (this.isPlaying) this.stopPlayback();
        else this.startPlayback();
      });
    }

    // 2. Scrubber Input
    const scrubber = document.getElementById('benchmark-scrubber');
    if (scrubber) {
      scrubber.addEventListener('input', (e) => {
        if (!this.benchmarkData || this.benchmarkData.length === 0) return;
        const pct = parseFloat(e.target.value) / 100;
        this.currentFrameIdx = Math.min(
          Math.floor(pct * (this.benchmarkData.length - 1)),
          this.benchmarkData.length - 1
        );
        this._updateScrubber();
        this._dispatchBenchmarkFrame(this.benchmarkData[this.currentFrameIdx]);
      });
    }

    // 3. Interactive Keyframe Bookmarks
    document.querySelectorAll('.keyframe-bookmarks .bookmark-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        this.audioSynth.playTelemetryClick();
        document.querySelectorAll('.keyframe-bookmarks .bookmark-btn').forEach(b => b.classList.remove('active'));
        const target = e.currentTarget;
        target.classList.add('active');
        const timeSec = parseFloat(target.dataset.time || '0.0');
        this.currentFrameIdx = Math.min(Math.floor(timeSec * 30), this.benchmarkData.length - 1);
        this._updateScrubber();
        this._dispatchBenchmarkFrame(this.benchmarkData[this.currentFrameIdx]);
      });
    });

    // 4. Benchmark Scenario Chips
    document.querySelectorAll('.scenario-chips .chip').forEach((chip) => {
      chip.addEventListener('click', (e) => {
        this.audioSynth.playTelemetryClick();
        document.querySelectorAll('.scenario-chips .chip').forEach(c => c.classList.remove('active'));
        const target = e.currentTarget;
        target.classList.add('active');
        const scId = target.dataset.scenario;
        this.loadBenchmarkScenario(scId);
      });
    });

    // 5. Source Buttons & Live Cam Toolbar
    const btnBench = document.getElementById('btn-source-benchmark');
    const btnCam = document.getElementById('btn-source-webcam');
    const inputUpload = document.getElementById('video-upload-input');
    const benchBar = document.getElementById('benchmark-bar');

    if (btnBench) {
      btnBench.addEventListener('click', () => {
        this.audioSynth.playTelemetryClick();
        btnBench.classList.add('active');
        btnCam.classList.remove('active');
        this.currentSource = 'BENCHMARK';
        if (benchBar) benchBar.style.display = 'flex';
        if (this.liveCamBar) this.liveCamBar.style.display = 'none';
        if (this.camFramingStatus) this.camFramingStatus.style.display = 'none';
        this._stopWebcam();
        this.loadBenchmarkScenario(this.currentScenario);
      });
    }

    if (btnCam) {
      btnCam.addEventListener('click', async () => {
        this.audioSynth.playTelemetryClick();
        btnCam.classList.add('active');
        btnBench.classList.remove('active');
        this.currentSource = 'WEBCAM';
        if (benchBar) benchBar.style.display = 'none';
        if (this.liveCamBar) this.liveCamBar.style.display = 'flex';
        if (this.camFramingStatus) this.camFramingStatus.style.display = 'flex';
        this.stopPlayback();
        await this._populateCameraDevices();
        await this._startWebcam();
      });
    }

    if (inputUpload) {
      inputUpload.addEventListener('change', (e) => {
        const file = e.target.files[0];
        if (file) {
          btnBench.classList.remove('active');
          btnCam.classList.remove('active');
          this.currentSource = 'VIDEO';
          if (benchBar) benchBar.style.display = 'none';
          if (this.liveCamBar) this.liveCamBar.style.display = 'none';
          if (this.camFramingStatus) this.camFramingStatus.style.display = 'none';
          this._stopWebcam();
          this.stopPlayback();
          this._loadVideoFile(file);
        }
      });
    }

    // Live Cam Controls: Mirror, Device Select, Resolution, Stance Calibration, Countdown, Recording
    if (this.btnMirrorCam) {
      this.btnMirrorCam.addEventListener('click', () => {
        this.audioSynth.playTelemetryClick();
        this.isMirrored = !this.isMirrored;
        if (this.isMirrored) {
          this.btnMirrorCam.classList.add('active');
          this.btnMirrorCam.textContent = 'MIRROR: ON';
          this.opticalCanvas.classList.add('mirrored');
          this.inputVideo.classList.add('mirrored');
        } else {
          this.btnMirrorCam.classList.remove('active');
          this.btnMirrorCam.textContent = 'MIRROR: OFF';
          this.opticalCanvas.classList.remove('mirrored');
          this.inputVideo.classList.remove('mirrored');
        }
      });
    }

    if (this.camDeviceSelect) {
      this.camDeviceSelect.addEventListener('change', async (e) => {
        this.audioSynth.playTelemetryClick();
        this.activeDeviceId = e.target.value;
        if (this.currentSource === 'WEBCAM') {
          await this._startWebcam();
        }
      });
    }

    if (this.camResolutionSelect) {
      this.camResolutionSelect.addEventListener('change', async () => {
        this.audioSynth.playTelemetryClick();
        if (this.currentSource === 'WEBCAM') {
          await this._startWebcam();
        }
      });
    }

    if (this.btnCalibrateStance) {
      this.btnCalibrateStance.addEventListener('click', () => {
        this._calibrateStance();
      });
    }

    if (this.btnCountdownLift) {
      this.btnCountdownLift.addEventListener('click', () => {
        this._runCountdownSequence();
      });
    }

    if (this.btnRecordClip) {
      this.btnRecordClip.addEventListener('click', () => {
        this.audioSynth.playTelemetryClick();
        if (this.videoRecorder.isRecording) {
          this.videoRecorder.stop();
          this.voiceCoach.speak("Recording saved.");
        } else {
          this.videoRecorder.start();
          this.voiceCoach.speak("Recording set.");
        }
      });
    }

    // 6. Sound & Voice Toggles
    const btnVoice = document.getElementById('btn-toggle-voice');
    if (btnVoice) {
      btnVoice.addEventListener('click', () => {
        const enabled = this.voiceCoach.toggle();
        if (enabled) btnVoice.classList.add('active');
        else btnVoice.classList.remove('active');
      });
    }

    const btnSound = document.getElementById('btn-toggle-sound');
    if (btnSound) {
      btnSound.addEventListener('click', () => {
        const enabled = this.audioSynth.toggle();
        if (enabled) btnSound.classList.add('active');
        else btnSound.classList.remove('active');
      });
    }

    // 7. Lift Mode Selector
    const liftSelect = document.getElementById('lift-select');
    if (liftSelect) {
      liftSelect.addEventListener('change', (e) => {
        this.audioSynth.playTelemetryClick();
        this.api.setLiftType(e.target.value);
      });
    }

    // 8. WebGL Layer Toggles
    const toggleMesh = document.getElementById('toggle-mesh');
    const toggleSkel = document.getElementById('toggle-skeleton');
    const toggleBarbell = document.getElementById('toggle-barbell');
    const toggleGhost = document.getElementById('toggle-ghost');
    const toggleVec = document.getElementById('toggle-vectors');
    const toggleMidfoot = document.getElementById('toggle-midfoot');
    const toggleWire = document.getElementById('toggle-wireframe');

    if (toggleMesh) {
      toggleMesh.addEventListener('click', () => {
        this.audioSynth.playTelemetryClick();
        toggleMesh.classList.toggle('active');
        this.meshRenderer.setVisible(toggleMesh.classList.contains('active'));
      });
    }

    if (toggleSkel) {
      toggleSkel.addEventListener('click', () => {
        this.audioSynth.playTelemetryClick();
        toggleSkel.classList.toggle('active');
        this.skeletonRenderer.setVisible(toggleSkel.classList.contains('active'));
      });
    }

    if (toggleBarbell) {
      toggleBarbell.addEventListener('click', () => {
        this.audioSynth.playTelemetryClick();
        toggleBarbell.classList.toggle('active');
        this.barbellRenderer.setVisible(toggleBarbell.classList.contains('active'));
      });
    }

    if (toggleGhost) {
      toggleGhost.addEventListener('click', () => {
        this.audioSynth.playTelemetryClick();
        toggleGhost.classList.toggle('active');
        this.ghostRenderer.setVisible(toggleGhost.classList.contains('active'));
      });
    }

    if (toggleVec) {
      toggleVec.addEventListener('click', () => {
        this.audioSynth.playTelemetryClick();
        toggleVec.classList.toggle('active');
        this.vectorOverlays.setVectorsVisible(toggleVec.classList.contains('active'));
      });
    }

    if (toggleMidfoot) {
      toggleMidfoot.addEventListener('click', () => {
        this.audioSynth.playTelemetryClick();
        toggleMidfoot.classList.toggle('active');
        this.vectorOverlays.setMidfootVisible(toggleMidfoot.classList.contains('active'));
      });
    }

    if (toggleWire) {
      toggleWire.addEventListener('click', () => {
        this.audioSynth.playTelemetryClick();
        toggleWire.classList.toggle('active');
        this.meshRenderer.setWireframeMode(toggleWire.classList.contains('active'));
      });
    }

    // 9. Camera Presets
    document.querySelectorAll('.camera-preset-dock .cam-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        this.audioSynth.playTelemetryClick();
        document.querySelectorAll('.camera-preset-dock .cam-btn').forEach(b => b.classList.remove('active'));
        const target = e.currentTarget;
        target.classList.add('active');
        this.scene.setCameraPreset(target.dataset.view);
      });
    });
  }

  // --- Live Cam Helper Methods ---

  _handleRecordingState(isRecording) {
    if (this.btnRecordClip) {
      if (isRecording) {
        this.btnRecordClip.classList.add('recording');
        if (this.recordBtnText) this.recordBtnText.textContent = 'STOP REC';
      } else {
        this.btnRecordClip.classList.remove('recording');
        if (this.recordBtnText) this.recordBtnText.textContent = 'RECORD CLIP';
      }
    }
    if (this.recTimeBadge) {
      this.recTimeBadge.style.display = isRecording ? 'flex' : 'none';
    }
    if (this.recTimerVal && isRecording) {
      this.recTimerVal.textContent = '00:00';
    }
  }

  _handleRecordingTime(seconds) {
    if (!this.recTimerVal) return;
    const m = String(Math.floor(seconds / 60)).padStart(2, '0');
    const s = String(seconds % 60).padStart(2, '0');
    this.recTimerVal.textContent = `${m}:${s}`;
  }

  _handleLiveLandmarks(jointsDict, timestamp, joints2D) {
    this.lastLiveLandmarks = jointsDict;
    this.lastLiveLandmarks2D = joints2D;

    // Send 3D landmarks to backend WebSocket for biomechanical calculus
    this.api.sendLandmarks(jointsDict, timestamp / 1000.0);

    // Immediate local 60 FPS visual feedback on optical canvas
    this._renderOptical2D(jointsDict, null, null);
  }

  _updateFramingStatus(framing) {
    if (this.currentSource !== 'WEBCAM') {
      if (this.camFramingStatus) this.camFramingStatus.style.display = 'none';
      return;
    }

    if (this.camFramingStatus) {
      this.camFramingStatus.style.display = 'flex';
      this.camFramingStatus.classList.remove('optimal', 'warning', 'critical');

      if (framing.status === 'OPTIMAL') {
        this.camFramingStatus.classList.add('optimal');
      } else if (framing.status === 'NO_PERSON' || framing.status === 'PARTIAL') {
        this.camFramingStatus.classList.add('critical');
      } else {
        this.camFramingStatus.classList.add('warning');
      }
    }

    if (this.framingStatusText) {
      this.framingStatusText.textContent = framing.message;
    }
  }

  _calibrateStance() {
    this.audioSynth.playTelemetryClick();
    if (!this.lastLiveLandmarks || !this.lastLiveLandmarks.left_ankle || !this.lastLiveLandmarks.right_ankle) {
      this.voiceCoach.speak("Lifter not detected in frame. Please position yourself first.");
      if (this.btnCalibrateStance) {
        const orig = this.btnCalibrateStance.textContent;
        this.btnCalibrateStance.textContent = 'NO LIFTER IN FRAME';
        setTimeout(() => { this.btnCalibrateStance.textContent = orig; }, 2000);
      }
      return;
    }

    const la = this.lastLiveLandmarks.left_ankle;
    const ra = this.lastLiveLandmarks.right_ankle;
    const lk = this.lastLiveLandmarks.left_knee;
    const rk = this.lastLiveLandmarks.right_knee;
    const lh = this.lastLiveLandmarks.left_hip;
    const rh = this.lastLiveLandmarks.right_hip;

    const ankleDist = Math.hypot(la[0] - ra[0], la[1] - ra[1], la[2] - ra[2]);
    const kneeDist = Math.hypot(lk[0] - rk[0], lk[1] - rk[1], lk[2] - rk[2]);
    const hipDist = Math.hypot(lh[0] - rh[0], lh[1] - rh[1], lh[2] - rh[2]);

    this.stanceCalibration = {
      ankleDistanceM: ankleDist,
      kneeDistanceM: kneeDist,
      hipDistanceM: hipDist,
      timestamp: Date.now()
    };

    this.audioSynth.playLockoutSuccess();
    this.voiceCoach.speak("Stance calibrated. Foot width locked.");

    if (this.btnCalibrateStance) {
      this.btnCalibrateStance.textContent = 'STANCE: LOCKED (✓)';
      this.btnCalibrateStance.classList.add('active');
      setTimeout(() => {
        this.btnCalibrateStance.textContent = 'CALIBRATE STANCE';
        this.btnCalibrateStance.classList.remove('active');
      }, 3000);
    }
  }

  async _runCountdownSequence() {
    if (this.isCountingDown) return;
    this.isCountingDown = true;

    if (this.countdownOverlay) {
      this.countdownOverlay.style.display = 'flex';
    }

    const steps = [
      { text: '3', soundFinal: false, speech: 'Three' },
      { text: '2', soundFinal: false, speech: 'Two' },
      { text: '1', soundFinal: false, speech: 'One' },
      { text: 'LIFT!', soundFinal: true, speech: 'Lift!' }
    ];

    for (let i = 0; i < steps.length; i++) {
      const step = steps[i];
      if (this.countdownNumber) {
        this.countdownNumber.textContent = step.text;
        this.countdownNumber.style.animation = 'none';
        void this.countdownNumber.offsetWidth; // trigger reflow
        this.countdownNumber.style.animation = 'countdown-pop 0.65s cubic-bezier(0.175, 0.885, 0.32, 1.275)';
      }
      this.audioSynth.playCountdownBeep(step.soundFinal);
      this.voiceCoach.speak(step.speech);

      await new Promise(resolve => setTimeout(resolve, step.soundFinal ? 900 : 1000));
    }

    if (this.countdownOverlay) {
      this.countdownOverlay.style.display = 'none';
    }
    this.isCountingDown = false;
  }

  async _populateCameraDevices() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return;
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoDevices = devices.filter(d => d.kind === 'videoinput');
      if (this.camDeviceSelect) {
        this.camDeviceSelect.innerHTML = '';
        if (videoDevices.length === 0) {
          const opt = document.createElement('option');
          opt.value = '';
          opt.textContent = 'DEFAULT CAMERA';
          this.camDeviceSelect.appendChild(opt);
        } else {
          videoDevices.forEach((dev, idx) => {
            const opt = document.createElement('option');
            opt.value = dev.deviceId;
            opt.textContent = dev.label || `OPTICAL CAM ${idx + 1}`;
            if (this.activeDeviceId === dev.deviceId) {
              opt.selected = true;
            }
            this.camDeviceSelect.appendChild(opt);
          });
        }
      }
    } catch (e) {
      console.warn("Could not enumerate camera devices:", e);
    }
  }

  async _startWebcam() {
    this._stopWebcam();

    try {
      let resW = 1280, resH = 720;
      if (this.camResolutionSelect) {
        const val = this.camResolutionSelect.value;
        if (val === '1080') { resW = 1920; resH = 1080; }
        else if (val === '480') { resW = 640; resH = 480; }
        else { resW = 1280; resH = 720; }
      }

      const constraints = {
        video: {
          deviceId: this.activeDeviceId ? { exact: this.activeDeviceId } : undefined,
          width: { ideal: resW },
          height: { ideal: resH },
          frameRate: { ideal: 60, min: 30 }
        },
        audio: false
      };

      const stream = await navigator.mediaDevices.getUserMedia(constraints);
      this.cameraStream = stream;
      this.inputVideo.srcObject = stream;
      await this.inputVideo.play();

      await this._populateCameraDevices();

      if (this.camFramingStatus) {
        this.camFramingStatus.style.display = 'flex';
      }

      const processFrame = () => {
        if (this.currentSource !== 'WEBCAM') return;
        if (this.inputVideo && this.inputVideo.readyState >= 2) {
          const timestamp = performance.now();
          if (this.poseDetector && this.poseDetector.isReady) {
            this.poseDetector.detect(this.inputVideo, timestamp);
          }
        }
        this.webcamAnimId = requestAnimationFrame(processFrame);
      };
      this.webcamAnimId = requestAnimationFrame(processFrame);
    } catch (e) {
      console.warn('Webcam permission or device error:', e);
      if (this.framingStatusText) {
        this.framingStatusText.textContent = 'OPTICAL SENSOR OFFLINE';
      }
    }
  }

  _stopWebcam() {
    if (this.cameraStream) {
      this.cameraStream.getTracks().forEach(t => t.stop());
      this.cameraStream = null;
    }
    if (this.webcamAnimId) {
      cancelAnimationFrame(this.webcamAnimId);
      this.webcamAnimId = null;
    }
    if (this.inputVideo) {
      this.inputVideo.srcObject = null;
    }
    if (this.videoRecorder && this.videoRecorder.isRecording) {
      this.videoRecorder.stop();
    }
  }

  _loadVideoFile(file) {
    const url = URL.createObjectURL(file);
    this.inputVideo.srcObject = null;
    this.inputVideo.src = url;
    this.inputVideo.loop = true;
    this.inputVideo.play();

    const processVideoFrame = () => {
      if (this.currentSource !== 'VIDEO') return;
      if (this.inputVideo.readyState >= 2) {
        const timestamp = performance.now();
        if (this.poseDetector && this.poseDetector.isReady) {
          this.poseDetector.detect(this.inputVideo, timestamp);
        }
      }
      this.webcamAnimId = requestAnimationFrame(processVideoFrame);
    };
    this.webcamAnimId = requestAnimationFrame(processVideoFrame);
  }

  _startRenderLoop() {
    const loop = () => {
      this.scene.render();
      requestAnimationFrame(loop);
    };
    requestAnimationFrame(loop);
  }
}

window.addEventListener('DOMContentLoaded', () => {
  window.bioVisionApp = new BioVisionApp();
});
