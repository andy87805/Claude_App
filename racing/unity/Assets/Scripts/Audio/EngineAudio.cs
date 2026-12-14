using UnityEngine;

namespace Apex
{
    /// <summary>
    /// 引擎聲：依轉速在 3 個取樣之間交叉淡化並調整音高，油門開/關各一組（加載/滑行聲音不同）。
    /// 另有換檔「啪」聲、胎噪尖叫、風切聲。AI 車用 3D 音效（含都卜勒效應）。
    /// 音檔由 racing/tools/gen_engine_audio.py 合成。
    /// </summary>
    public class EngineAudio : MonoBehaviour
    {
        public AudioClip[] onLoad = new AudioClip[3];
        public AudioClip[] offLoad = new AudioClip[3];
        public float[] clipRpm = { 4500f, 8000f, 11500f };
        public AudioClip tyreSqueal, wind, shift;
        public bool isPlayer;
        public float volume = 1f;

        CarController car;
        AudioSource[] on, off;
        AudioSource squeal, windSrc, shiftSrc;
        float loadBlend, lastShiftTime;

        void Start()
        {
            car = GetComponent<CarController>();
            volume = GameSettings.Load().volume;
            on = new AudioSource[3];
            off = new AudioSource[3];
            for (int i = 0; i < 3; i++)
            {
                if (isPlayer || i > 0)
                {
                    on[i] = MakeSource(onLoad[i], true);
                    off[i] = isPlayer ? MakeSource(offLoad[i], true) : null;
                }
            }
            squeal = MakeSource(tyreSqueal, true);
            if (isPlayer) windSrc = MakeSource(wind, true);
            shiftSrc = MakeSource(shift, false);
        }

        AudioSource MakeSource(AudioClip clip, bool loop)
        {
            if (!clip) return null;
            var s = gameObject.AddComponent<AudioSource>();
            s.clip = clip;
            s.loop = loop;
            s.playOnAwake = false;
            s.volume = 0f;
            s.spatialBlend = isPlayer ? 0.15f : 1f;
            s.dopplerLevel = isPlayer ? 0f : 1f;
            s.rolloffMode = AudioRolloffMode.Logarithmic;
            s.minDistance = 12f;
            s.maxDistance = 600f;
            s.priority = isPlayer ? 0 : 128;
            if (loop)
            {
                s.time = Random.Range(0f, clip.length * 0.9f);
                s.Play();
            }
            return s;
        }

        void Update()
        {
            if (!car || car.Powertrain == null) return;
            float rpm = car.Powertrain.rpm;
            float throttle = car.Throttle;
            loadBlend = Mathf.MoveTowards(loadBlend, throttle > 0.15f && !car.Powertrain.Shifting ? 1f : 0f, Time.deltaTime * 8f);
            float master = volume * (Time.timeScale > 0f ? 1f : 0f);

            for (int i = 0; i < 3; i++)
            {
                float w = Weight(rpm, i);
                float pitch = Mathf.Clamp(rpm / clipRpm[i], 0.4f, 2.2f);
                if (on[i])
                {
                    on[i].pitch = pitch;
                    on[i].volume = w * master * (off[i] ? Mathf.Lerp(0.15f, 0.9f, loadBlend) : 0.9f);
                }
                if (off[i])
                {
                    off[i].pitch = pitch;
                    off[i].volume = w * master * Mathf.Lerp(0.55f, 0.05f, loadBlend);
                }
            }

            // 胎噪：用四輪最大的合成滑移
            float slip = 0f;
            foreach (var w in car.wheels)
                if (w.grounded && (!w.surface || w.surface.kind <= TrackSurface.Kind.Apron))
                    slip = Mathf.Max(slip, w.tire.combinedSlip);
            float sp = car.SpeedKmh;
            if (squeal)
            {
                float sq = Mathf.InverseLerp(0.95f, 1.8f, slip) * Mathf.InverseLerp(10f, 40f, sp);
                squeal.volume = Mathf.MoveTowards(squeal.volume, sq * 0.55f * master, Time.deltaTime * 4f);
                squeal.pitch = 0.9f + Mathf.Clamp01(slip - 1f) * 0.25f;
            }
            if (windSrc)
            {
                windSrc.volume = Mathf.InverseLerp(60f, 330f, sp) * 0.45f * master;
                windSrc.pitch = 0.8f + sp / 600f;
            }
            if (shiftSrc && car.Powertrain.lastShiftTime > lastShiftTime)
            {
                lastShiftTime = car.Powertrain.lastShiftTime;
                if (car.Powertrain.lastShiftDirection > 0 || isPlayer)
                    shiftSrc.PlayOneShot(shift, master * (car.Powertrain.lastShiftDirection > 0 ? 0.6f : 0.35f));
            }
        }

        float Weight(float rpm, int i)
        {
            // 三角形交叉淡化
            float c = clipRpm[i];
            float lo = i > 0 ? clipRpm[i - 1] : 0f;
            float hi = i < 2 ? clipRpm[i + 1] : 99999f;
            if (rpm <= c) return i == 0 ? 1f : Mathf.InverseLerp(lo, c, rpm);
            return i == 2 ? 1f : 1f - Mathf.InverseLerp(c, hi, rpm);
        }
    }
}
