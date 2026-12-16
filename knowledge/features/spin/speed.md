# Feature: Spin Speed

| Field | Value |
|-------|-------|
| Feature ID | `spin.speed` |
| Status | active (MVP) |
| Unit | rpm |
| Rule | `knowledge/rules/spin/speed.md` |

## Definition

肩部左右 X 差在理想固定机位近似 `A cos(θ)`。连续两次同向过零相差 360°。单向旋转是前提；单看肩宽投影，反复转身和连续旋转可能混淆。

## Inputs

Shoulder landmarks over history + FPS / timestamps.

## Formula

1. `signal = leftShoulder.x - rightShoulder.x`
2. Pos→neg to next pos→neg = **one full turn**. `rpm = 60000 / periodMs`.
3. Filter outside 30–800 rpm. For live acquisition see [live measurements](live.md).

## Validation

30 fps 下每 15 帧一圈 = 120 rpm，每 20 帧一圈 = 90 rpm。没有足够周期时不可用。

## References

- `knowledge/physics/angular_velocity.md`
