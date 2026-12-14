using UnityEngine;
#if ENABLE_INPUT_SYSTEM
using UnityEngine.InputSystem;
#endif

namespace Apex
{
    /// <summary>
    /// 鍵盤 + 手把輸入（同時支援新版 Input System 與舊版 Input Manager）。
    /// 鍵盤：W/↑ 油門、S/↓ 煞車、A/D/←/→ 轉向、E/Q 升降檔、空白鍵 DRS、
    ///       C 換視角、R 回到賽道、Esc 暫停。
    /// 手把：RT 油門、LT 煞車、左搖桿轉向、RB/LB 升降檔、X(□) DRS、Y(△) 換視角、Back 回到賽道、Start 暫停。
    /// </summary>
    public static class GameInput
    {
        public struct Axes
        {
            public float steer, throttle, brake;
            public bool analog;   // 是否來自類比裝置（手把）
        }

        static float Curve(float x, float dead = 0.08f, float exp = 1.5f)
        {
            float a = Mathf.Abs(x);
            if (a < dead) return 0f;
            a = (a - dead) / (1f - dead);
            return Mathf.Sign(x) * Mathf.Pow(a, exp);
        }

#if ENABLE_INPUT_SYSTEM
        public static Axes Read()
        {
            var r = new Axes();
            var kb = Keyboard.current;
            var gp = Gamepad.current;
            if (kb != null)
            {
                if (kb.wKey.isPressed || kb.upArrowKey.isPressed) r.throttle = 1f;
                if (kb.sKey.isPressed || kb.downArrowKey.isPressed) r.brake = 1f;
                if (kb.aKey.isPressed || kb.leftArrowKey.isPressed) r.steer -= 1f;
                if (kb.dKey.isPressed || kb.rightArrowKey.isPressed) r.steer += 1f;
            }
            if (gp != null)
            {
                float s = Curve(gp.leftStick.x.ReadValue());
                float t = gp.rightTrigger.ReadValue();
                float b = gp.leftTrigger.ReadValue();
                if (Mathf.Abs(s) > 0.01f || t > 0.02f || b > 0.02f)
                {
                    r.analog = true;
                    if (Mathf.Abs(s) > Mathf.Abs(r.steer)) r.steer = s;
                    r.throttle = Mathf.Max(r.throttle, t);
                    r.brake = Mathf.Max(r.brake, b);
                }
            }
            return r;
        }

        static bool Pressed(Key a, Key b = Key.None)
        {
            var kb = Keyboard.current;
            if (kb == null) return false;
            return kb[a].wasPressedThisFrame || (b != Key.None && kb[b].wasPressedThisFrame);
        }

        static bool Held(Key a)
        {
            var kb = Keyboard.current;
            return kb != null && kb[a].isPressed;
        }

        static Gamepad Pad => Gamepad.current;

        public static bool ShiftUp => Pressed(Key.E, Key.RightShift) || (Pad != null && Pad.rightShoulder.wasPressedThisFrame);
        public static bool ShiftDown => Pressed(Key.Q, Key.RightCtrl) || (Pad != null && Pad.leftShoulder.wasPressedThisFrame);
        public static bool Drs => Held(Key.Space) || (Pad != null && Pad.buttonWest.isPressed);
        public static bool CameraNext => Pressed(Key.C) || (Pad != null && Pad.buttonNorth.wasPressedThisFrame);
        public static bool ResetCar => Pressed(Key.R) || (Pad != null && Pad.selectButton.wasPressedThisFrame);
        public static bool Pause => Pressed(Key.Escape, Key.P) || (Pad != null && Pad.startButton.wasPressedThisFrame);
        public static bool Confirm => Pressed(Key.Enter, Key.NumpadEnter) || (Pad != null && Pad.buttonSouth.wasPressedThisFrame);
        public static bool LookBack => Held(Key.B) || (Pad != null && Pad.rightStickButton.isPressed);
#else
        public static Axes Read()
        {
            var r = new Axes();
            if (Input.GetKey(KeyCode.W) || Input.GetKey(KeyCode.UpArrow)) r.throttle = 1f;
            if (Input.GetKey(KeyCode.S) || Input.GetKey(KeyCode.DownArrow)) r.brake = 1f;
            if (Input.GetKey(KeyCode.A) || Input.GetKey(KeyCode.LeftArrow)) r.steer -= 1f;
            if (Input.GetKey(KeyCode.D) || Input.GetKey(KeyCode.RightArrow)) r.steer += 1f;
            return r;
        }

        public static bool ShiftUp => Input.GetKeyDown(KeyCode.E) || Input.GetKeyDown(KeyCode.RightShift);
        public static bool ShiftDown => Input.GetKeyDown(KeyCode.Q) || Input.GetKeyDown(KeyCode.RightControl);
        public static bool Drs => Input.GetKey(KeyCode.Space);
        public static bool CameraNext => Input.GetKeyDown(KeyCode.C);
        public static bool ResetCar => Input.GetKeyDown(KeyCode.R);
        public static bool Pause => Input.GetKeyDown(KeyCode.Escape) || Input.GetKeyDown(KeyCode.P);
        public static bool Confirm => Input.GetKeyDown(KeyCode.Return) || Input.GetKeyDown(KeyCode.KeypadEnter);
        public static bool LookBack => Input.GetKey(KeyCode.B);
#endif
    }
}
