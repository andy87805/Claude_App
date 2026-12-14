using UnityEngine;
using UnityEngine.Rendering;
using UnityEngine.Rendering.Universal;

namespace Apex
{
    /// <summary>執行中切換畫質（瀏覽器效能差異很大，所以提供 低/中/高）。</summary>
    public static class UrpQuality
    {
        public static void Apply(int level)
        {
            var urp = GraphicsSettings.currentRenderPipeline as UniversalRenderPipelineAsset;
            if (urp)
            {
                switch (level)
                {
                    case 0:
                        urp.renderScale = 0.7f; urp.shadowDistance = 120f; urp.msaaSampleCount = 1; urp.shadowCascadeCount = 2;
                        urp.mainLightShadowmapResolution = 1024;
                        break;
                    case 1:
                        urp.renderScale = 0.85f; urp.shadowDistance = 200f; urp.msaaSampleCount = 2; urp.shadowCascadeCount = 3;
                        urp.mainLightShadowmapResolution = 2048;
                        break;
                    default:
                        urp.renderScale = 1f; urp.shadowDistance = 320f; urp.msaaSampleCount = 4; urp.shadowCascadeCount = 4;
                        urp.mainLightShadowmapResolution = 4096;
                        break;
                }
            }
            var cam = Camera.main;
            if (cam)
            {
                var data = cam.GetUniversalAdditionalCameraData();
                data.renderPostProcessing = true;
                data.antialiasing = level >= 2 ? AntialiasingMode.SubpixelMorphologicalAntiAliasing : AntialiasingMode.None;
                cam.farClipPlane = level == 0 ? 2500f : 6000f;
            }
            QualitySettings.lodBias = level == 0 ? 0.6f : level == 1 ? 1f : 1.5f;
        }
    }
}
