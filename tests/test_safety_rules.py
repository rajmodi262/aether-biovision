import pytest
from engine.safety_rules import BiomechanicalSafetyDetector


def test_valgus_violation_trigger():
    detector = BiomechanicalSafetyDetector(lift_type="Barbell_Squat")
    telemetry = {
        "valgus": {"max_valgus_deg": 14.5},
        "lumbar": {"lumbar_flexion_deg": 4.0},
        "barbell": {"bar_drift_horizontal_cm": 2.0},
        "rep": {"current_state": "CONCENTRIC", "inflection_knee_angle": 88.0},
        "joint_angles": {"left_knee_angle": 110.0, "right_knee_angle": 110.0}
    }
    result = detector.evaluate_frame(telemetry)
    assert result["has_violations"] is True
    codes = [v["code"] for v in result["violations"]]
    assert "DYNAMIC_KNEE_VALGUS" in codes
    assert result["form_quality_index"] < 100


def test_lumbar_flexion_trigger():
    detector = BiomechanicalSafetyDetector(lift_type="Barbell_Squat")
    telemetry = {
        "valgus": {"max_valgus_deg": 2.0},
        "lumbar": {"lumbar_flexion_deg": 19.5},  # > 15 deg threshold
        "barbell": {"bar_drift_horizontal_cm": 3.0},
        "rep": {"current_state": "CONCENTRIC"},
        "joint_angles": {"left_knee_angle": 130.0, "right_knee_angle": 130.0}
    }
    result = detector.evaluate_frame(telemetry)
    assert result["has_violations"] is True
    codes = [v["code"] for v in result["violations"]]
    assert "LUMBAR_SPINE_FLEXION" in codes


def test_nominal_state():
    detector = BiomechanicalSafetyDetector(lift_type="Barbell_Squat")
    telemetry = {
        "valgus": {"max_valgus_deg": 3.0},
        "lumbar": {"lumbar_flexion_deg": 4.0},
        "barbell": {"bar_drift_horizontal_cm": 2.0},
        "rep": {"current_state": "CONCENTRIC"},
        "joint_angles": {"left_knee_angle": 130.0, "right_knee_angle": 130.0}
    }
    result = detector.evaluate_frame(telemetry)
    assert result["has_violations"] is False
    assert result["form_quality_index"] == 100
