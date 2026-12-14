using UnityEngine;

namespace Apex
{
    /// <summary>
    /// 掛在場景中的賽道根物件上。ApexSceneBuilder 會依照 FBX 內的 Marker_* 空物件
    /// 填入 Blender→Unity 的座標轉換，執行時用它把 track.json 轉成世界座標。
    /// </summary>
    public class TrackInfo : MonoBehaviour
    {
        public TextAsset trackJson;
        public Vector3 origin;
        public Vector3 axisX = Vector3.right;    // Blender +X（每公尺）
        public Vector3 axisY = Vector3.forward;  // Blender +Y
        public Vector3 axisZ = Vector3.up;       // Blender +Z

        public static TrackInfo Instance { get; private set; }
        public TrackData Data { get; private set; }

        public Vector3 ToWorld(Vector3 b) => origin + axisX * b.x + axisY * b.y + axisZ * b.z;
        public Vector3 ToWorldDir(Vector3 b) => axisX * b.x + axisY * b.y + axisZ * b.z;

        void Awake()
        {
            Instance = this;
            if (!trackJson) trackJson = Resources.Load<TextAsset>("track");
            Data = TrackData.Load(trackJson, ToWorld, ToWorldDir);
        }

        void OnDrawGizmosSelected()
        {
            if (Data == null) return;
            Gizmos.color = Color.yellow;
            for (int i = 0; i < Data.count; i += 2)
                Gizmos.DrawLine(Data.center[i], Data.center[Data.Wrap(i + 2)]);
            if (Data.line == null) return;
            Gizmos.color = Color.cyan;
            for (int i = 0; i < Data.count; i += 2)
                Gizmos.DrawLine(Data.line[i], Data.line[Data.Wrap(i + 2)]);
        }
    }
}
