import { PoseLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';

export class ClientPoseDetector {
  constructor(onLandmarksDetected, onFramingStatus) {
    this.onLandmarks = onLandmarksDetected;
    this.onFraming = onFramingStatus;
    this.landmarker = null;
    this.isReady = false;
    this.isLoading = false;

    // MediaPipe index mapping
    this.INDEX_MAP = {
      0: "nose",
      11: "left_shoulder",
      12: "right_shoulder",
      13: "left_elbow",
      14: "right_elbow",
      15: "left_wrist",
      16: "right_wrist",
      23: "left_hip",
      24: "right_hip",
      25: "left_knee",
      26: "right_knee",
      27: "left_ankle",
      28: "right_ankle",
      31: "left_foot",
      32: "right_foot"
    };

    this.init();
  }

  async init() {
    if (this.isReady || this.isLoading) return;
    this.isLoading = true;

    try {
      const vision = await FilesetResolver.forVisionTasks(
        "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
      );

      this.landmarker = await PoseLandmarker.createFromOptions(vision, {
        baseOptions: {
          modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
          delegate: "GPU"
        },
        runningMode: "VIDEO",
        numPoses: 1,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5
      });

      this.isReady = true;
      this.isLoading = false;
      console.log("ClientPoseDetector initialized with GPU acceleration.");
    } catch (e) {
      console.warn("Client-side MediaPipe GPU init warning, falling back to CPU delegate:", e);
      try {
        const vision = await FilesetResolver.forVisionTasks(
          "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@latest/wasm"
        );
        this.landmarker = await PoseLandmarker.createFromOptions(vision, {
          baseOptions: {
            modelAssetPath: "https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_lite/float16/1/pose_landmarker_lite.task",
            delegate: "CPU"
          },
          runningMode: "VIDEO",
          numPoses: 1
        });
        this.isReady = true;
        this.isLoading = false;
        console.log("ClientPoseDetector initialized with CPU delegate.");
      } catch (err2) {
        console.error("Failed to initialize client PoseLandmarker:", err2);
        this.isLoading = false;
      }
    }
  }

  detect(videoElement, timestamp) {
    if (!this.isReady || !this.landmarker || videoElement.readyState < 2) return;

    try {
      const result = this.landmarker.detectForVideo(videoElement, timestamp);
      if (result && result.landmarks && result.landmarks.length > 0) {
        const landmarks2D = result.landmarks[0];
        const landmarks3D = (result.worldLandmarks && result.worldLandmarks.length > 0)
          ? result.worldLandmarks[0]
          : landmarks2D;

        // 1. Evaluate framing quality
        const framing = this._evaluateFraming(landmarks2D);
        if (this.onFraming) this.onFraming(framing);

        // 2. Build named 3D coordinates dictionary
        const jointsDict = {};
        const joints2D = {};
        for (const [idx, name] of Object.entries(this.INDEX_MAP)) {
          const pt3 = landmarks3D[idx];
          if (pt3) {
            // Coordinate orientation: Invert Y for standard 3D space, metric scaling
            jointsDict[name] = [
              pt3.x - 0.5,
              (1.0 - pt3.y) * 1.8,
              -pt3.z
            ];
          }
          const pt2 = landmarks2D[idx];
          if (pt2) {
            joints2D[name] = [pt2.x, pt2.y];
          }
        }

        // Synthesize kinematic spinal chain
        if (jointsDict.left_hip && jointsDict.right_hip) {
          jointsDict.pelvis = [
            (jointsDict.left_hip[0] + jointsDict.right_hip[0]) * 0.5,
            (jointsDict.left_hip[1] + jointsDict.right_hip[1]) * 0.5,
            (jointsDict.left_hip[2] + jointsDict.right_hip[2]) * 0.5,
          ];
          if (joints2D.left_hip && joints2D.right_hip) {
            joints2D.pelvis = [
              (joints2D.left_hip[0] + joints2D.right_hip[0]) * 0.5,
              (joints2D.left_hip[1] + joints2D.right_hip[1]) * 0.5,
            ];
          }
        }
        if (jointsDict.left_shoulder && jointsDict.right_shoulder) {
          jointsDict.neck = [
            (jointsDict.left_shoulder[0] + jointsDict.right_shoulder[0]) * 0.5,
            (jointsDict.left_shoulder[1] + jointsDict.right_shoulder[1]) * 0.5,
            (jointsDict.left_shoulder[2] + jointsDict.right_shoulder[2]) * 0.5,
          ];
          if (joints2D.left_shoulder && joints2D.right_shoulder) {
            joints2D.neck = [
              (joints2D.left_shoulder[0] + joints2D.right_shoulder[0]) * 0.5,
              (joints2D.left_shoulder[1] + joints2D.right_shoulder[1]) * 0.5,
            ];
          }
        }
        if (jointsDict.pelvis && jointsDict.neck) {
          jointsDict.spine1 = [
            (jointsDict.pelvis[0] + jointsDict.neck[0]) * 0.5,
            (jointsDict.pelvis[1] + jointsDict.neck[1]) * 0.5,
            (jointsDict.pelvis[2] + jointsDict.neck[2]) * 0.5,
          ];
          if (joints2D.pelvis && joints2D.neck) {
            joints2D.spine1 = [
              (joints2D.pelvis[0] + joints2D.neck[0]) * 0.5,
              (joints2D.pelvis[1] + joints2D.neck[1]) * 0.5,
            ];
          }
        }
        if (jointsDict.nose) {
          jointsDict.head = [...jointsDict.nose];
          if (joints2D.nose) joints2D.head = [...joints2D.nose];
        }

        if (this.onLandmarks) {
          this.onLandmarks(jointsDict, timestamp, joints2D);
        }
      } else {
        if (this.onFraming) {
          this.onFraming({ status: "NO_PERSON", message: "NO LIFTER DETECTED - STEP INTO FRAME" });
        }
      }
    } catch (e) {
      console.warn("Pose detection error:", e);
    }
  }

  _evaluateFraming(landmarks) {
    // Indices:
    // 0: nose, 11/12: shoulders, 23/24: hips, 25/26: knees, 27/28: ankles
    const nose = landmarks[0];
    const leftAnkle = landmarks[27];
    const rightAnkle = landmarks[28];
    const leftShoulder = landmarks[11];
    const rightShoulder = landmarks[12];

    if (!nose || !leftAnkle || !rightAnkle) {
      return { status: "PARTIAL", message: "STEP BACK: FULL BODY NOT VISIBLE" };
    }

    // Check if ankles are cut off at the bottom
    if (leftAnkle.y > 0.94 || rightAnkle.y > 0.94) {
      return { status: "FEET_OCCLUDED", message: "STEP BACK: FEET ARE CUT OFF AT BOTTOM" };
    }

    // Check if head is cut off at the top
    if (nose.y < 0.05) {
      return { status: "HEAD_OCCLUDED", message: "TILT CAMERA UP: HEAD CUT OFF" };
    }

    // Check if shoulders are cut off at sides
    if (leftShoulder.x < 0.05 || rightShoulder.x > 0.95) {
      return { status: "OFF_CENTER", message: "CENTER BODY IN FRAME" };
    }

    // Check body scale (if body is too small)
    const bodyHeight = Math.max(leftAnkle.y, rightAnkle.y) - nose.y;
    if (bodyHeight < 0.40) {
      return { status: "TOO_FAR", message: "STEP SLIGHTLY CLOSER" };
    }

    return { status: "OPTIMAL", message: "PERFECT SETUP // FULL KINEMATIC CHAIN LOCKED" };
  }
}
