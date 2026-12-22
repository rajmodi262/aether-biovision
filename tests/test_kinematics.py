import numpy as np
import pytest
from engine.kinematics import vector_angle_3d, BiomechanicalKinematicsEngine


def test_vector_angle_3d_orthogonal():
    v1 = np.array([1.0, 0.0, 0.0])
    v2 = np.array([0.0, 1.0, 0.0])
    ang = vector_angle_3d(v1, v2)
    assert abs(ang - 90.0) < 1e-4


def test_vector_angle_3d_collinear():
    v1 = np.array([0.0, 1.0, 0.0])
    v2 = np.array([0.0, 2.0, 0.0])
    ang = vector_angle_3d(v1, v2)
    assert abs(ang - 0.0) < 1e-4

    v3 = np.array([0.0, -1.0, 0.0])
    ang_opp = vector_angle_3d(v1, v3)
    assert abs(ang_opp - 180.0) < 1e-4


def test_kinematics_engine_joint_angles():
    engine = BiomechanicalKinematicsEngine()
    # Mock 90 degree knee flexion
    joints = {
        "left_hip": np.array([0.0, 1.0, 0.0]),
        "left_knee": np.array([0.0, 0.5, 0.0]),
        "left_ankle": np.array([0.0, 0.5, -0.5]),  # 90 deg bend backwards
        "right_hip": np.array([0.2, 1.0, 0.0]),
        "right_knee": np.array([0.2, 0.5, 0.0]),
        "right_ankle": np.array([0.2, 0.0, 0.0]),  # straight 180 deg
    }
    angles = engine.compute_joint_angles(joints)
    assert abs(angles["left_knee_angle"] - 90.0) < 1e-3
    assert abs(angles["right_knee_angle"] - 180.0) < 1e-3


def test_valgus_calculation():
    engine = BiomechanicalKinematicsEngine()
    # Normal knee alignment
    joints_normal = {
        "left_hip": np.array([-0.15, 1.0, 0.0]),
        "left_knee": np.array([-0.15, 0.5, 0.0]),
        "left_ankle": np.array([-0.15, 0.0, 0.0]),
    }
    res_normal = engine.compute_dynamic_knee_valgus(joints_normal)
    assert res_normal["left_valgus_deg"] < 1.0

    # Inward collapse (valgus)
    joints_valgus = {
        "left_hip": np.array([-0.15, 1.0, 0.0]),
        "left_knee": np.array([-0.05, 0.5, 0.0]),  # shifted 10 cm inwards (+X)
        "left_ankle": np.array([-0.15, 0.0, 0.0]),
    }
    res_valgus = engine.compute_dynamic_knee_valgus(joints_valgus)
    assert res_valgus["left_valgus_deg"] > 10.0


def test_kinetics_and_power():
    engine = BiomechanicalKinematicsEngine()
    joints = {
        "spine1": np.array([0.0, 1.1, -0.05]),
        "left_ankle": np.array([-0.14, 0.12, 0.0]),
        "right_ankle": np.array([0.14, 0.12, 0.0]),
        "left_foot": np.array([-0.14, 0.02, 0.12]),
        "right_foot": np.array([0.14, 0.02, 0.12]),
    }
    barbell_telemetry = {
        "barbell_pos_3d": [0.0, 0.8, 0.05],
        "midfoot_pos_3d": [0.0, 0.07, 0.06],
        "bar_velocity_y": 0.5, # 0.5 m/s concentric drive
        "bar_acceleration_y": 1.2 # 1.2 m/s^2 acceleration
    }
    kinetics = engine.compute_kinetics_and_power(joints, barbell_telemetry, system_mass_kg=100.0)

    # GRF = 100 * (9.81 + 1.2) = 1101 N
    assert kinetics["grf_newtons"] == pytest.approx(1101.0, 1.0)
    # Power = 1101 * 0.5 = 550.5 W
    assert kinetics["instant_power_watts"] == pytest.approx(550.5, 1.0)
    # Moment Arm = |0.05 - (-0.05)| = 0.1m = 10cm
    assert kinetics["lumbar_moment_arm_cm"] == pytest.approx(10.0, 0.5)
    # Lumbar torque = 1101 * 0.1 = 110.1 N.m
    assert kinetics["lumbar_torque_nm"] == pytest.approx(110.1, 2.0)
    # CoP balance has forefoot, midfoot, heel
    cop = kinetics["cop_balance"]
    assert "forefoot_pct" in cop and "midfoot_pct" in cop and "heel_pct" in cop
    assert cop["forefoot_pct"] + cop["midfoot_pct"] + cop["heel_pct"] == pytest.approx(100.0, 0.5)

