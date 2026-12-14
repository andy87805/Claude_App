using UnityEngine;

namespace Apex
{
    /// <summary>輪胎特效：打滑/鎖死時冒煙並留下胎痕，開上草地/碎石揚起沙塵。</summary>
    public class TireEffects : MonoBehaviour
    {
        public Material smokeMaterial;
        public float slipThreshold = 1.25f;

        CarController car;
        ParticleSystem smoke;
        readonly Vector3[] lastPos = new Vector3[4];
        readonly Vector3[] lastRight = new Vector3[4];
        readonly bool[] marking = new bool[4];

        void Start()
        {
            car = GetComponent<CarController>();
            var go = new GameObject("TyreSmoke");
            go.transform.SetParent(null, false);
            smoke = go.AddComponent<ParticleSystem>();
            smoke.Stop(true, ParticleSystemStopBehavior.StopEmittingAndClear);
            var main = smoke.main;
            main.loop = false;
            main.playOnAwake = false;
            main.startLifetime = new ParticleSystem.MinMaxCurve(1.6f, 3.2f);
            main.startSpeed = new ParticleSystem.MinMaxCurve(0.5f, 2f);
            main.startSize = new ParticleSystem.MinMaxCurve(0.8f, 1.8f);
            main.startRotation = new ParticleSystem.MinMaxCurve(0f, Mathf.PI * 2f);
            main.simulationSpace = ParticleSystemSimulationSpace.World;
            main.maxParticles = 600;
            main.gravityModifier = -0.02f;
            var emission = smoke.emission;
            emission.rateOverTime = 0f;
            var sol = smoke.sizeOverLifetime;
            sol.enabled = true;
            sol.size = new ParticleSystem.MinMaxCurve(1f, AnimationCurve.Linear(0f, 0.6f, 1f, 3.5f));
            var col = smoke.colorOverLifetime;
            col.enabled = true;
            var grad = new Gradient();
            grad.SetKeys(new[] { new GradientColorKey(Color.white, 0f), new GradientColorKey(Color.white, 1f) },
                new[] { new GradientAlphaKey(0f, 0f), new GradientAlphaKey(0.55f, 0.08f), new GradientAlphaKey(0f, 1f) });
            col.color = grad;
            var limit = smoke.limitVelocityOverLifetime;
            limit.enabled = true;
            limit.dampen = 0.15f;
            limit.limit = 1f;
            var r = go.GetComponent<ParticleSystemRenderer>();
            r.sharedMaterial = smokeMaterial;
            r.renderMode = ParticleSystemRenderMode.Billboard;
            r.shadowCastingMode = UnityEngine.Rendering.ShadowCastingMode.Off;
            r.receiveShadows = false;
            smoke.Play();
        }

        void OnDestroy()
        {
            if (smoke) Destroy(smoke.gameObject);
        }

        void Update()
        {
            if (!car) return;
            for (int i = 0; i < 4; i++)
            {
                var w = car.wheels[i];
                bool onTarmac = w.surface && w.surface.kind <= TrackSurface.Kind.Apron;
                bool dirt = w.surface && (w.surface.kind == TrackSurface.Kind.Grass || w.surface.kind == TrackSurface.Kind.Gravel);
                float slip = w.grounded ? w.tire.combinedSlip : 0f;
                float speed = Mathf.Abs(w.vx) + Mathf.Abs(w.vy);
                bool skid = w.grounded && onTarmac && slip > slipThreshold && speed > 4f;

                if (skid || (dirt && speed > 6f))
                {
                    var ep = new ParticleSystem.EmitParams
                    {
                        position = w.contactPoint + Vector3.up * 0.25f,
                        velocity = (car.Body.linearVelocity * 0.2f) + Random.insideUnitSphere * 1.2f + Vector3.up * 0.6f,
                        startColor = dirt ? new Color(0.55f, 0.47f, 0.36f, 1f) : new Color(0.85f, 0.85f, 0.85f, 1f),
                    };
                    float rate = dirt ? speed * 0.06f : (slip - slipThreshold) * speed * 0.08f;
                    int n = Mathf.Clamp(Mathf.RoundToInt(rate * Time.deltaTime * 60f), 0, 4);
                    if (n == 0 && Random.value < rate * Time.deltaTime * 60f) n = 1;
                    if (n > 0) smoke.Emit(ep, n);
                }

                if (Skidmarks.Instance)
                {
                    Vector3 p = w.contactPoint;
                    if (skid)
                    {
                        if (marking[i] && (p - lastPos[i]).sqrMagnitude > 0.09f)
                        {
                            Skidmarks.Instance.AddSegment(lastPos[i], p, w.hit.normal, Mathf.InverseLerp(slipThreshold, 3f, slip),
                                lastRight[i], w.right);
                            lastPos[i] = p;
                            lastRight[i] = w.right;
                        }
                        else if (!marking[i]) { lastPos[i] = p; lastRight[i] = w.right; }
                        marking[i] = true;
                    }
                    else marking[i] = false;
                }
            }
        }
    }
}
