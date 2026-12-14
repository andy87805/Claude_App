using UnityEngine;

namespace Apex
{
    /// <summary>玩家駕駛：把鍵盤/手把輸入平滑化後交給 CarController。</summary>
    public class PlayerDriver : MonoBehaviour, IDriver
    {
        public float steerRate = 2.6f;       // 鍵盤轉向的打方向速度（每秒）
        public float steerReturnRate = 4.5f;
        public float pedalRate = 7f;

        float steer, throttle, brake;
        bool pendingUp, pendingDown;
        CarController car;

        void Awake()
        {
            car = GetComponent<CarController>();
            car.driver = this;
            car.isPlayer = true;
        }

        void Update()
        {
            if (Time.timeScale == 0f) return;
            if (GameInput.ShiftUp) pendingUp = true;
            if (GameInput.ShiftDown) pendingDown = true;
        }

        public CarInput GetInput(CarController c, float dt)
        {
            var a = GameInput.Read();
            if (a.analog)
            {
                steer = a.steer;
                throttle = a.throttle;
                brake = a.brake;
            }
            else
            {
                // 鍵盤：數位按鍵轉成平滑的類比值；高速時打方向更慢
                float speedFactor = Mathf.Lerp(1f, 0.55f, Mathf.InverseLerp(20f, 80f, c.ForwardSpeed));
                float target = a.steer;
                bool returning = Mathf.Abs(target) < 0.01f || Mathf.Sign(target) != Mathf.Sign(steer);
                float rate = returning ? steerReturnRate : steerRate * speedFactor;
                steer = Mathf.MoveTowards(steer, target, rate * dt);
                throttle = Mathf.MoveTowards(throttle, a.throttle, pedalRate * dt);
                brake = Mathf.MoveTowards(brake, a.brake, pedalRate * 1.5f * dt);
            }
            var input = new CarInput
            {
                steer = steer,
                throttle = throttle,
                brake = brake,
                shiftUp = pendingUp,
                shiftDown = pendingDown,
                drs = GameInput.Drs,
            };
            pendingUp = pendingDown = false;
            return input;
        }
    }
}
