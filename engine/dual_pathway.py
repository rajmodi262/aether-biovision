"""
Dual-Pathway Edge Vision Architecture & Pipeline Coordinator
Separates:
Pathway A: Edge 2D Tracking & Spatial Filtering (One-Euro Filter Bank + MediaPipe Pose) -> 60-120 FPS
Pathway B: Monocular 3D Parametric Mesh Recovery (SMPL-X Kinematics + Biomechanical Engine) -> 30-60 FPS
"""

import time
import logging
import numpy as np
from typing import Dict, Any, Optional, Tuple

from .filters import KeypointsFilterBank
from .parametric_mesh import ParametricBodyModel
from .kinematics import BiomechanicalKinematicsEngine
from .safety_rules import BiomechanicalSafetyDetector
from .gemini_coach import GeminiBiomechanicalCoach

logger = logging.getLogger("DualPathway")

# MediaPipe landmark name index lookup
MEDIAPIPE_INDEX = {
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
}


class DualPathwayCoordinator:
    """
    Coordinates Pathway A (Spatial 2D filtering) and Pathway B (Parametric 3D Mesh Recovery).
    """

    def __init__(self, lift_type: str = "Barbell_Squat"):
        self.lift_type = lift_type

        # Pathway A: 2D/3D Filter bank (33 landmarks x 3 coordinates)
        self.filter_bank = KeypointsFilterBank(num_keypoints=33, dims=3, min_cutoff=1.2, beta=0.04)

        # Pathway B: 3D Parametric Mesh and Kinematics Engine
        self.mesh_model = ParametricBodyModel()
        self.kinematics_engine = BiomechanicalKinematicsEngine()
        self.safety_detector = BiomechanicalSafetyDetector(lift_type=lift_type)
        self.gemini_coach = GeminiBiomechanicalCoach()

        # Optional MediaPipe Pose detector
        self.mp_pose = None
        self._init_mediapipe()

        # Frame counter & performance telemetry
        self.frame_count = 0
        self.last_fps_time = time.time()
        self.current_fps = 0.0

    def _init_mediapipe(self):
        try:
            import mediapipe as mp
            # Try loading pose solution
            if hasattr(mp, 'solutions') and hasattr(mp.solutions, 'pose'):
                self.mp_pose = mp.solutions.pose.Pose(
                    static_image_mode=False,
                    model_complexity=1,
                    smooth_landmarks=True,
                    min_detection_confidence=0.5,
                    min_tracking_confidence=0.5
                )
                logger.info("MediaPipe Pose initialized successfully.")
            else:
                logger.info("MediaPipe modern tasks API present.")
        except Exception as e:
            logger.warning(f"MediaPipe initialization warning: {e}. Landmark fallback active.")

    def set_lift_type(self, lift_type: str):
        self.lift_type = lift_type
        self.safety_detector.set_lift_type(lift_type)

    def process_raw_landmarks(
        self,
        landmarks_dict: Dict[str, np.ndarray],
        timestamp: float
    ) -> Dict[str, Any]:
        """
        Processes named 3D landmarks through the full dual-pathway engine:
        1. Spatial filtering
        2. Parametric mesh fitting & LBS skinning
        3. 3D Kinematic calculus (angles, velocities, valgus, lumbar flexion, bar path)
        4. Safety violation detection & Form Quality Index
        5. Vertex stress heatmap generation
        6. AI coaching feedback
        """
        t_start = time.perf_counter()

        # Update FPS
        self.frame_count += 1
        now = time.time()
        if now - self.last_fps_time >= 1.0:
            self.current_fps = round(self.frame_count / (now - self.last_fps_time), 1)
            self.frame_count = 0
            self.last_fps_time = now

        # Pathway B.1: Parametric 3D Mesh Recovery & Forward Kinematics
        mesh_data = self.mesh_model.fit_from_landmarks(landmarks_dict)
        joints_3d = mesh_data["joints"]
        vertices_3d = mesh_data["vertices"]

        # Convert joints back to dictionary for kinematic calculus
        named_joints = {}
        for i, name in enumerate(self.mesh_model.JOINT_NAMES if hasattr(self.mesh_model, 'JOINT_NAMES') else [
            "pelvis", "left_hip", "right_hip", "spine1", "left_knee", "right_knee", "spine2",
            "left_ankle", "right_ankle", "spine3", "left_foot", "right_foot", "neck",
            "left_collar", "right_collar", "head", "left_shoulder", "right_shoulder",
            "left_elbow", "right_elbow", "left_wrist", "right_wrist", "left_hand", "right_hand"
        ]):
            if i < len(joints_3d):
                named_joints[name] = joints_3d[i]

        # Pathway B.2: 3D Vector Kinematics Calculus
        telemetry = self.kinematics_engine.process_frame(named_joints, timestamp)

        # Pathway B.3: Safety Violation Detection & Form Quality
        safety_eval = self.safety_detector.evaluate_frame(telemetry)

        # Pathway B.4: Dynamic Per-Vertex Stress Heatmap
        vertex_stress = self.mesh_model.calculate_vertex_stress_heatmap(safety_eval["joint_stress"])

        # Pathway B.5: Gemini Multimodal Coaching Cue
        coaching = self.gemini_coach.generate_coaching_directive(
            lift_type=self.lift_type,
            telemetry=telemetry,
            safety_eval=safety_eval
        )

        latency_ms = round((time.perf_counter() - t_start) * 1000.0, 1)

        return {
            "timestamp": timestamp,
            "fps": self.current_fps,
            "latency_ms": latency_ms,
            "telemetry": telemetry,
            "safety": safety_eval,
            "coaching": coaching,
            "mesh": {
                "num_vertices": len(vertices_3d),
                "vertices": vertices_3d.tolist(),
                "faces": mesh_data["faces"].tolist(),
                "vertex_stress": vertex_stress.tolist()
            },
            "joints_3d": {k: v.tolist() for k, v in named_joints.items()}
        }

    def process_rgb_image(self, image_np: np.ndarray, timestamp: float) -> Optional[Dict[str, Any]]:
        """
        Pathway A: Ingests an RGB image frame, detects landmarks via MediaPipe,
        filters jitter, and runs the Pathway B pipeline.
        """
        if self.mp_pose is None:
            return None

        # MediaPipe inference
        results = self.mp_pose.process(image_np)
        if not results.pose_landmarks:
            return None

        # Convert landmarks to array
        raw_pts = np.zeros((33, 3), dtype=np.float64)
        for i, lm in enumerate(results.pose_landmarks.landmark):
            # Scale coordinates into metric space approximation
            raw_pts[i] = [lm.x - 0.5, 1.0 - lm.y, -lm.z]

        # Apply One-Euro filter bank
        filtered_pts = self.filter_bank.filter(raw_pts, timestamp)

        # Build named joints dict
        named_landmarks = {}
        for idx, name in MEDIAPIPE_INDEX.items():
            if idx < len(filtered_pts):
                named_landmarks[name] = filtered_pts[idx]

        return self.process_raw_landmarks(named_landmarks, timestamp)
