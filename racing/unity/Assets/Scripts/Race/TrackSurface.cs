using UnityEngine;

namespace Apex
{
    /// <summary>路面種類：抓地力、滾動阻力、路緣石震動。</summary>
    public class TrackSurface : MonoBehaviour
    {
        public enum Kind { Asphalt, Kerb, Apron, Grass, Gravel, Wall }
        public Kind kind;
        public float grip = 1f;
        public float rollingDrag;
        public float rumble;

        public void Configure(Kind k)
        {
            kind = k;
            switch (k)
            {
                case Kind.Asphalt: grip = 1f; rollingDrag = 0f; rumble = 0f; break;
                case Kind.Kerb: grip = 0.9f; rollingDrag = 0.005f; rumble = 0.18f; break;
                case Kind.Apron: grip = 0.93f; rollingDrag = 0.005f; rumble = 0f; break;
                case Kind.Grass: grip = 0.5f; rollingDrag = 0.06f; rumble = 0.06f; break;
                case Kind.Gravel: grip = 0.42f; rollingDrag = 0.32f; rumble = 0.12f; break;
                case Kind.Wall: grip = 0.6f; rollingDrag = 0f; rumble = 0f; break;
            }
        }
    }
}
